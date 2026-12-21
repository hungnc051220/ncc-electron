import type { VnpaySposOrderPaymentStatus, VnpaySposPaymentUpdatedPayload } from "@shared/types";
import { isSmartPosStatusPaid } from "./smartPosPaymentState";
import {
  getDefaultSmartPosStorage,
  markSmartPosPaidHandled,
  markSmartPosReconcileHandled,
  type SmartPosStorage,
  withSmartPosMemoryFallback
} from "./smartPosPaymentStorage";
import { isSmartPosOrderTracked } from "./smartPosPaymentTracker";

export interface SmartPosNotifierDeps {
  getOrderStatus: (orderId: number) => Promise<VnpaySposOrderPaymentStatus>;
  subscribePaymentUpdated: (
    handler: (payload: VnpaySposPaymentUpdatedPayload) => void
  ) => () => void;
  /** Mặc định: đơn đang được một tracker trên màn hình theo dõi thì bỏ qua (tracker tự xử lý). */
  isOrderTracked?: (orderId: number) => boolean;
  /** Mặc định `window.localStorage` (dùng chung tập "đã xử lý" với tracker). */
  storage?: SmartPosStorage | null;
}

export interface SmartPosNotifierCallbacks {
  /** Một lần cho mỗi đơn (chung với tracker), chỉ khi backend xác nhận `PAID`. */
  onPaid?: (status: VnpaySposOrderPaymentStatus) => void;
  /** Một lần cho mỗi đơn (chung với tracker) khi cần đối soát. */
  onReconcileRequired?: (status: VnpaySposOrderPaymentStatus) => void;
}

export interface SmartPosPaymentNotifier {
  /** Bắt đầu nghe `vnpaySposPaymentUpdated`; có `posShortName` thì bỏ event của quầy khác. */
  start: (posShortName?: string | null) => void;
  stop: () => void;
  setCallbacks: (callbacks: SmartPosNotifierCallbacks) => void;
}

const safeCall = (
  callback: ((status: VnpaySposOrderPaymentStatus) => void) | undefined,
  status: VnpaySposOrderPaymentStatus
) => {
  try {
    callback?.(status);
  } catch (error) {
    console.error("[vnpay-spos] notification callback failed", error);
  }
};

/**
 * Thông báo toàn cục cho đơn SmartPOS của quầy KHÔNG đang mở trên màn hình: event socket chỉ là tín
 * hiệu, luôn xác minh bằng `GET .../orders/{orderId}/status`. Không polling: đơn đang chờ trên màn hình
 * do tracker lo; event bị mất thì tracker/`resume` sẽ thấy khi mở lại đơn.
 */
export function createSmartPosPaymentNotifier(
  deps: SmartPosNotifierDeps,
  initialCallbacks: SmartPosNotifierCallbacks = {}
): SmartPosPaymentNotifier {
  const storage =
    deps.storage === undefined
      ? getDefaultSmartPosStorage()
      : withSmartPosMemoryFallback(deps.storage);
  const isOrderTracked = deps.isOrderTracked ?? isSmartPosOrderTracked;
  let callbacks = initialCallbacks;
  let posShortName: string | null = null;
  let unsubscribe: (() => void) | null = null;
  let generation = 0;
  const inFlight = new Set<number>();
  const requeued = new Set<number>();

  const handleStatus = (status: VnpaySposOrderPaymentStatus) => {
    const orderId = Number(status.orderId);
    if (isSmartPosStatusPaid(status) && markSmartPosPaidHandled(storage, orderId)) {
      safeCall(callbacks.onPaid, status);
    }
    const reconcile = status.reconcileRequired || status.paymentState === "RECONCILE_REQUIRED";
    if (reconcile && markSmartPosReconcileHandled(storage, orderId)) {
      safeCall(callbacks.onReconcileRequired, status);
    }
  };

  const verify = async (orderId: number) => {
    // Một request mỗi đơn; event đến trong lúc chờ gộp thành một lần xác minh lại.
    if (inFlight.has(orderId)) {
      requeued.add(orderId);
      return;
    }
    inFlight.add(orderId);
    const gen = generation;
    try {
      const status = await deps.getOrderStatus(orderId);
      if (gen === generation && !isOrderTracked(orderId)) handleStatus(status);
    } catch (error) {
      // Lỗi mạng không phải thất bại thanh toán; chỉ bỏ lỡ một thông báo.
      console.warn("[vnpay-spos] notification status check failed", error);
    } finally {
      inFlight.delete(orderId);
      if (gen === generation && requeued.delete(orderId)) void verify(orderId);
    }
  };

  const onPaymentUpdated = (payload: VnpaySposPaymentUpdatedPayload) => {
    const orderId = Number(payload?.orderId);
    if (!Number.isInteger(orderId) || orderId <= 0) return;
    if (posShortName && payload.posShortName && payload.posShortName !== posShortName) return;
    if (isOrderTracked(orderId)) return;
    void verify(orderId);
  };

  const stop = () => {
    generation += 1;
    unsubscribe?.();
    unsubscribe = null;
    inFlight.clear();
    requeued.clear();
  };

  return {
    start: (nextPosShortName) => {
      stop();
      posShortName = nextPosShortName?.trim() || null;
      unsubscribe = deps.subscribePaymentUpdated(onPaymentUpdated);
    },
    stop,
    setCallbacks: (nextCallbacks) => {
      callbacks = nextCallbacks;
    }
  };
}
