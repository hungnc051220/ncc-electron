import { VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS } from "@renderer/api/vnpaySpos.api";
import { getApiErrorCode, isRetryableApiError } from "@renderer/lib/apiError";
import type {
  VnpaySposCancelPaymentDto,
  VnpaySposCreatePaymentRequestDto,
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentState,
  VnpaySposPaymentType,
  VnpaySposPaymentUpdatedPayload
} from "@shared/types";
import { isSmartPosStatusFinal, isSmartPosStatusPaid } from "./smartPosPaymentState";
import {
  clearSmartPosPending,
  getDefaultSmartPosStorage,
  markSmartPosPaidHandled,
  markSmartPosReconcileHandled,
  readSmartPosPending,
  type SmartPosStorage,
  withSmartPosMemoryFallback,
  writeSmartPosPending
} from "./smartPosPaymentStorage";

/** Backoff khi lỗi mạng/5xx: 3 → 6 → 12 → 24 → tối đa 30 giây (§9). */
export const VNPAY_SPOS_MAX_BACKOFF_SECONDS = 30;

/**
 * Lỗi 4xx của `payment-requests` mô tả giao dịch SmartPOS ĐÃ CÓ của đơn (không phải từ chối tạo yêu cầu): giao
 * dịch cũ chưa xác định / chờ hủy (`BILL_IN_PROGRESS`), đã thanh toán, cần đối soát. Tracker tiếp tục theo dõi
 * trạng thái đơn thay vì dừng, để màn hình không gợi ý thu tiền bằng hình thức khác.
 */
export const SMART_POS_EXISTING_TRANSACTION_CODES: ReadonlySet<string> = new Set([
  "BILL_IN_PROGRESS",
  "ORDER_ALREADY_PAID",
  "RECONCILE_REQUIRED"
]);

export const isSmartPosExistingTransactionCode = (code: string | null | undefined) =>
  !!code && SMART_POS_EXISTING_TRANSACTION_CODES.has(code);

// Đơn đang được tracker theo dõi trên màn hình (đếm theo số tracker), để thông báo toàn cục bỏ qua.
const trackedOrders = new Map<number, number>();

const registerTrackedOrder = (orderId: number) => {
  trackedOrders.set(orderId, (trackedOrders.get(orderId) ?? 0) + 1);
  return () => {
    const count = (trackedOrders.get(orderId) ?? 1) - 1;
    if (count > 0) trackedOrders.set(orderId, count);
    else trackedOrders.delete(orderId);
  };
};

/** Đơn đang được ít nhất một tracker theo dõi (màn hình bán vé đang mở đơn này). */
export const isSmartPosOrderTracked = (orderId: number) => trackedOrders.has(Number(orderId));

export interface SmartPosTrackerApi {
  createPaymentRequest: (
    dto: VnpaySposCreatePaymentRequestDto
  ) => Promise<VnpaySposOrderPaymentStatus>;
  getOrderStatus: (orderId: number) => Promise<VnpaySposOrderPaymentStatus>;
  cancelPayment: (
    orderId: number,
    dto: VnpaySposCancelPaymentDto
  ) => Promise<VnpaySposOrderPaymentStatus>;
}

export interface SmartPosTrackerDeps {
  api: SmartPosTrackerApi;
  /** Đăng ký socket `vnpaySposPaymentUpdated`; trả về hàm hủy. */
  subscribePaymentUpdated: (
    handler: (payload: VnpaySposPaymentUpdatedPayload) => void
  ) => () => void;
  /** Đăng ký socket `connect` (gồm cả reconnect); trả về hàm hủy. */
  subscribeConnect: (handler: () => void) => () => void;
  /** Mặc định `window.localStorage` (bền qua khởi động lại), lỗi thì dùng bộ nhớ tạm. */
  storage?: SmartPosStorage | null;
  pollIntervalSeconds?: number;
  now?: () => number;
}

export interface SmartPosTrackerCallbacks {
  /** Mỗi lần nhận trạng thái mới từ backend. */
  onStatus?: (status: VnpaySposOrderPaymentStatus) => void;
  /** Đúng một lần cho mỗi đơn (kể cả qua mount lại / tải lại renderer), chỉ khi backend báo `PAID`. */
  onPaid?: (status: VnpaySposOrderPaymentStatus) => void;
  /** Một lần cho mỗi đơn khi cần đối soát (`RECONCILE_REQUIRED` hoặc `reconcileRequired`). */
  onReconcileRequired?: (status: VnpaySposOrderPaymentStatus) => void;
  /** Đơn đã hủy/thất bại (`ORDER_CLOSED`). */
  onClosed?: (status: VnpaySposOrderPaymentStatus) => void;
}

/** `payment`: quầy đã giao đơn (start/resume). `observe`: chỉ xem trạng thái đơn mở lại. */
export type SmartPosTrackingMode = "idle" | "payment" | "observe";

export interface SmartPosTrackerSnapshot {
  orderId: number | null;
  posShortName: string | null;
  mode: SmartPosTrackingMode;
  status: VnpaySposOrderPaymentStatus | null;
  paymentState: VnpaySposPaymentState | null;
  /** Trạng thái hiện tại không cần chờ thêm: polling đã dừng (socket vẫn được lắng nghe). */
  isFinal: boolean;
  /** Đang lắng nghe socket/polling cho `orderId`. */
  isTracking: boolean;
  isStarting: boolean;
  isCancelling: boolean;
  isFetching: boolean;
  /** Lỗi mạng/5xx khi lấy trạng thái. Không làm đổi `paymentState`. */
  connectionLost: boolean;
  lastError: unknown;
  lastErrorCode: string | null;
}

export type SmartPosActionResult =
  | { ok: true; status: VnpaySposOrderPaymentStatus }
  | { ok: false; error: unknown; code: string | null; retryable: boolean };

export interface SmartPosPaymentTracker {
  /**
   * Thu đơn trên SmartPOS của quầy (`payment-requests`: backend gọi VNPay `merchantorder`) rồi theo dõi. Gọi lại
   * cho cùng đơn là an toàn (backend trả lại cùng bill, không tạo giao dịch VNPay thứ hai).
   */
  start: (
    orderId: number,
    posShortName: string,
    /** QR/thẻ thu ngân chọn (bắt buộc với Server-to-Server). */
    paymentType: VnpaySposPaymentType
  ) => Promise<SmartPosActionResult>;
  /** Theo dõi lại yêu cầu đang chờ đã lưu; `false` nếu không có. */
  /** `posShortName`: quầy hiện tại; yêu cầu của quầy khác hoặc quá 24 giờ bị xóa. */
  resume: (posShortName?: string | null) => boolean;
  /** Chỉ theo dõi trạng thái đơn (mở lại đơn); `onPaid` chỉ chạy nếu đã thấy đơn chưa thanh toán. */
  track: (orderId: number, posShortName: string) => void;
  /** `cancel-payment`: hủy yêu cầu/bill, không hủy đơn. Vẫn theo dõi tiếp (tiền vẫn có thể về). */
  cancel: (reason?: string) => Promise<SmartPosActionResult>;
  /** Lấy trạng thái ngay (không chồng request). */
  refresh: () => void;
  /** Dừng timer/socket, giữ yêu cầu đã lưu để `resume` sau (dùng khi unmount). */
  stop: () => void;
  /** Dừng và xóa yêu cầu đã lưu của đơn đang theo dõi (thu ngân đóng màn hình chờ). */
  dismiss: () => void;
  setPollIntervalSeconds: (seconds?: number) => void;
  /** Thay callback (hook React truyền bản mới nhất sau mỗi render). */
  setCallbacks: (callbacks: SmartPosTrackerCallbacks) => void;
  getSnapshot: () => SmartPosTrackerSnapshot;
  subscribe: (listener: () => void) => () => void;
}

export const IDLE_SMART_POS_SNAPSHOT: SmartPosTrackerSnapshot = Object.freeze({
  orderId: null,
  posShortName: null,
  mode: "idle",
  status: null,
  paymentState: null,
  isFinal: false,
  isTracking: false,
  isStarting: false,
  isCancelling: false,
  isFetching: false,
  connectionLost: false,
  lastError: null,
  lastErrorCode: null
});

const normalizePollSeconds = (seconds?: number) =>
  typeof seconds === "number" && Number.isFinite(seconds) && seconds > 0
    ? seconds
    : VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS;

/** Độ trễ lần thử thứ `errorCount` (từ 1): base, 2×base, 4×base… tối đa 30 giây. */
export const getSmartPosBackoffMs = (errorCount: number, baseSeconds: number) =>
  Math.min(
    normalizePollSeconds(baseSeconds) * 2 ** Math.max(errorCount - 1, 0),
    VNPAY_SPOS_MAX_BACKOFF_SECONDS
  ) * 1000;

const failure = (error: unknown): SmartPosActionResult => ({
  ok: false,
  error,
  code: getApiErrorCode(error) ?? null,
  retryable: isRetryableApiError(error)
});

const safeCall = <T>(callback: ((value: T) => void) | undefined, value: T) => {
  try {
    callback?.(value);
  } catch (error) {
    console.error("[vnpay-spos] callback failed", error);
  }
};

/**
 * Theo dõi thanh toán SmartPOS của MỘT đơn tại một thời điểm, theo §8–§9 của contract:
 * polling một request mỗi lần, backoff khi lỗi, dừng khi trạng thái kết thúc, lấy lại ngay khi
 * reconnect hoặc có event của đúng đơn. Chỉ trạng thái từ backend mới quyết định "đã thanh toán".
 */
export function createSmartPosPaymentTracker(
  deps: SmartPosTrackerDeps,
  initialCallbacks: SmartPosTrackerCallbacks = {}
): SmartPosPaymentTracker {
  let callbacks = initialCallbacks;
  const storage =
    deps.storage === undefined
      ? getDefaultSmartPosStorage()
      : withSmartPosMemoryFallback(deps.storage);
  const now = deps.now ?? Date.now;
  const listeners = new Set<() => void>();
  const handledInMemory = new Set<number>();
  let snapshot: SmartPosTrackerSnapshot = IDLE_SMART_POS_SNAPSHOT;
  let pollSeconds = normalizePollSeconds(deps.pollIntervalSeconds);
  // Tăng mỗi lần đổi đơn/dừng: kết quả request của lượt cũ bị bỏ qua.
  let generation = 0;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let busy = false;
  let refetchQueued = false;
  let errorCount = 0;
  let issuedSeq = 0;
  let appliedSeq = 0;
  let paidArmed = false;
  let reconcileNotified = false;
  let unsubscribeSocket: Array<() => void> = [];

  const setSnapshot = (patch: Partial<SmartPosTrackerSnapshot>) => {
    snapshot = { ...snapshot, ...patch };
    listeners.forEach((listener) => listener());
  };

  const clearTimer = () => {
    if (timer) clearTimeout(timer);
    timer = null;
  };

  const halt = () => {
    generation += 1;
    clearTimer();
    unsubscribeSocket.forEach((unsubscribe) => unsubscribe());
    unsubscribeSocket = [];
    busy = false;
    refetchQueued = false;
  };

  const schedule = (delayMs: number) => {
    clearTimer();
    const gen = generation;
    timer = setTimeout(() => {
      timer = null;
      if (gen === generation) void fetchStatus();
    }, delayMs);
  };

  const notifyPaid = (status: VnpaySposOrderPaymentStatus) => {
    const orderId = Number(status.orderId);
    if (!paidArmed || handledInMemory.has(orderId)) return;
    handledInMemory.add(orderId);
    if (markSmartPosPaidHandled(storage, orderId)) safeCall(callbacks.onPaid, status);
  };

  const applyStatus = (status: VnpaySposOrderPaymentStatus, seq: number) => {
    // Response cũ đến sau response mới hơn (vd. polling đua với cancel) thì bỏ qua.
    if (seq < appliedSeq || Number(status.orderId) !== snapshot.orderId) return;
    appliedSeq = seq;
    errorCount = 0;
    const previousState = snapshot.paymentState;
    const isFinal = isSmartPosStatusFinal(status);
    if (isFinal) {
      clearTimer();
      clearSmartPosPending(storage, Number(status.orderId));
    }
    setSnapshot({
      status,
      paymentState: status.paymentState,
      isFinal,
      connectionLost: false,
      lastError: null,
      lastErrorCode: null
    });
    safeCall(callbacks.onStatus, status);
    if (isSmartPosStatusPaid(status)) notifyPaid(status);
    else paidArmed = true;
    if (
      !reconcileNotified &&
      (status.reconcileRequired || status.paymentState === "RECONCILE_REQUIRED")
    ) {
      reconcileNotified = true;
      if (markSmartPosReconcileHandled(storage, Number(status.orderId))) {
        safeCall(callbacks.onReconcileRequired, status);
      }
    }
    if (status.paymentState === "ORDER_CLOSED" && previousState !== "ORDER_CLOSED") {
      safeCall(callbacks.onClosed, status);
    }
  };

  const recordError = (error: unknown) => {
    errorCount += 1;
    // Mất kết nối/timeout không phải thất bại thanh toán: giữ nguyên `paymentState`.
    setSnapshot({
      connectionLost: isRetryableApiError(error),
      lastError: error,
      lastErrorCode: getApiErrorCode(error) ?? null
    });
  };

  /** Sau mỗi request chặn (status/start): chạy lần lấy lại đang xếp hàng hoặc hẹn lần polling sau. */
  const afterRequest = (ok: boolean) => {
    if (!snapshot.isTracking) return;
    if (refetchQueued) {
      refetchQueued = false;
      void fetchStatus();
      return;
    }
    if (snapshot.isFinal) return;
    schedule(ok ? pollSeconds * 1000 : getSmartPosBackoffMs(errorCount, pollSeconds));
  };

  const fetchStatus = async () => {
    const orderId = snapshot.orderId;
    if (orderId === null || !snapshot.isTracking) return;
    if (busy) {
      refetchQueued = true;
      return;
    }
    clearTimer();
    busy = true;
    const gen = generation;
    const seq = ++issuedSeq;
    setSnapshot({ isFetching: true });
    let ok = false;
    try {
      const status = await deps.api.getOrderStatus(orderId);
      if (gen === generation) {
        applyStatus(status, seq);
        ok = true;
      }
    } catch (error) {
      if (gen === generation) recordError(error);
    } finally {
      if (gen === generation) {
        busy = false;
        setSnapshot({ isFetching: false });
        afterRequest(ok);
      }
    }
  };

  const requestRefetch = () => {
    if (snapshot.orderId === null || !snapshot.isTracking) return;
    void fetchStatus();
  };

  const begin = (orderId: number, posShortName: string, mode: SmartPosTrackingMode) => {
    halt();
    errorCount = 0;
    paidArmed = mode === "payment";
    reconcileNotified = false;
    snapshot = { ...IDLE_SMART_POS_SNAPSHOT, orderId, posShortName, mode, isTracking: true };
    setSnapshot({});
    const gen = generation;
    unsubscribeSocket = [
      registerTrackedOrder(orderId),
      deps.subscribePaymentUpdated((payload) => {
        if (gen === generation && Number(payload?.orderId) === orderId) requestRefetch();
      }),
      deps.subscribeConnect(() => {
        if (gen === generation) requestRefetch();
      })
    ];
  };

  const start: SmartPosPaymentTracker["start"] = async (orderId, posShortName, paymentType) => {
    begin(orderId, posShortName, "payment");
    writeSmartPosPending(storage, {
      orderId,
      posShortName,
      paymentType,
      startedAt: new Date(now()).toISOString()
    });
    const gen = generation;
    const seq = ++issuedSeq;
    busy = true;
    setSnapshot({ isStarting: true });
    let ok = false;
    try {
      const status = await deps.api.createPaymentRequest({ orderId, posShortName, paymentType });
      if (gen === generation) {
        applyStatus(status, seq);
        ok = true;
      }
      return { ok: true, status };
    } catch (error) {
      if (gen === generation) {
        recordError(error);
        // Lỗi nghiệp vụ (4xx): yêu cầu không được tạo. Lỗi mạng/5xx: có thể đã tạo → theo dõi tiếp. Giao dịch cũ
        // của đơn còn có thể thu tiền / đã thu: theo dõi tiếp chính giao dịch đó.
        if (
          !isRetryableApiError(error) &&
          !isSmartPosExistingTransactionCode(getApiErrorCode(error))
        ) {
          clearSmartPosPending(storage, orderId);
          halt();
          setSnapshot({ isTracking: false, isStarting: false });
        }
      }
      return failure(error);
    } finally {
      if (gen === generation) {
        busy = false;
        setSnapshot({ isStarting: false });
        afterRequest(ok);
      }
    }
  };

  const resume = (posShortName?: string | null) => {
    const pending = readSmartPosPending(storage, { posShortName, now: now() });
    if (!pending) return false;
    if (snapshot.isTracking && snapshot.orderId === pending.orderId) return true;
    begin(pending.orderId, pending.posShortName, "payment");
    void fetchStatus();
    return true;
  };

  const track = (orderId: number, posShortName: string) => {
    if (snapshot.isTracking && snapshot.orderId === orderId) {
      requestRefetch();
      return;
    }
    // Đơn chính là yêu cầu đang chờ đã lưu: theo dõi như `resume` để không bỏ lỡ `onPaid`.
    const pending = readSmartPosPending(storage, { posShortName, now: now() });
    const isPending = pending?.orderId === orderId;
    begin(orderId, posShortName, isPending ? "payment" : "observe");
    void fetchStatus();
  };

  const cancel: SmartPosPaymentTracker["cancel"] = async (reason) => {
    const { orderId, posShortName } = snapshot;
    if (orderId === null || !posShortName) return failure(new Error("SmartPOS: no order tracked"));
    const gen = generation;
    const seq = ++issuedSeq;
    setSnapshot({ isCancelling: true });
    try {
      const status = await deps.api.cancelPayment(orderId, { posShortName, reason });
      if (gen === generation) {
        applyStatus(status, seq);
        // `CANCEL_REQUESTED`: giữ màn hình chờ và polling tiếp (§9).
        if (snapshot.isTracking && !snapshot.isFinal && !busy) schedule(pollSeconds * 1000);
      }
      return { ok: true, status };
    } catch (error) {
      if (gen === generation) {
        setSnapshot({ lastError: error, lastErrorCode: getApiErrorCode(error) ?? null });
      }
      return failure(error);
    } finally {
      if (gen === generation) setSnapshot({ isCancelling: false });
    }
  };

  const stop = () => {
    halt();
    if (
      snapshot.isTracking ||
      snapshot.isFetching ||
      snapshot.isStarting ||
      snapshot.isCancelling
    ) {
      setSnapshot({ isTracking: false, isFetching: false, isStarting: false, isCancelling: false });
    }
  };

  const dismiss = () => {
    if (snapshot.orderId !== null) clearSmartPosPending(storage, snapshot.orderId);
    halt();
    snapshot = IDLE_SMART_POS_SNAPSHOT;
    setSnapshot({});
  };

  return {
    start,
    resume,
    track,
    cancel,
    refresh: requestRefetch,
    stop,
    dismiss,
    setPollIntervalSeconds: (seconds) => {
      pollSeconds = normalizePollSeconds(seconds);
    },
    setCallbacks: (nextCallbacks) => {
      callbacks = nextCallbacks;
    },
    getSnapshot: () => snapshot,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    }
  };
}
