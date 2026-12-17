import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentUpdatedPayload,
  VnpaySposRequestStatus
} from "@shared/types";
import {
  createSmartPosPaymentTracker,
  getSmartPosBackoffMs,
  isSmartPosOrderTracked,
  type SmartPosTrackerCallbacks
} from "./smartPosPaymentTracker";
import {
  VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY,
  VNPAY_SPOS_PENDING_STORAGE_KEY
} from "./smartPosPaymentStorage";

const ORDER_ID = 10206601;
const OTHER_ORDER_ID = 10206602;

const networkError = () => new AxiosError("Network Error", AxiosError.ERR_NETWORK);
const axiosError = (status: number, code: string) =>
  new AxiosError("Request failed", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data: { statusCode: status, code, message: code }
  });

const makeStatus = (
  overrides: Partial<VnpaySposOrderPaymentStatus> & { requestStatus?: VnpaySposRequestStatus } = {}
): VnpaySposOrderPaymentStatus => {
  const { requestStatus = "ACTIVE", ...rest } = overrides;
  return {
    orderId: ORDER_ID,
    orderStatusId: 10,
    paymentStatusId: 10,
    isPaid: false,
    paymentState: "WAITING_DEVICE",
    reconcileRequired: false,
    request: {
      requestId: "req-1",
      terminalCode: "SPOS-Q3",
      terminalName: "SmartPOS Quầy 3",
      posShortName: "M3",
      requestStatus,
      paymentType: null,
      createdAt: "2026-11-27T08:00:00.000Z",
      expiresAt: "2026-11-27T08:15:00.000Z"
    },
    bill: null,
    serverTime: "2026-11-27T08:00:00.000Z",
    ...rest
  };
};

const PAID = makeStatus({
  paymentState: "PAID",
  isPaid: true,
  orderStatusId: 30,
  paymentStatusId: 30,
  requestStatus: "COMPLETED"
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  let reject!: (error: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
};

const createHarness = (
  callbacks: SmartPosTrackerCallbacks = {},
  options: { pollIntervalSeconds?: number } = {}
) => {
  const mockApi = {
    createPaymentRequest:
      vi.fn<
        (dto: { orderId: number; posShortName: string }) => Promise<VnpaySposOrderPaymentStatus>
      >(),
    getOrderStatus: vi.fn<(orderId: number) => Promise<VnpaySposOrderPaymentStatus>>(),
    cancelPayment:
      vi.fn<
        (
          orderId: number,
          dto: { posShortName: string; reason?: string }
        ) => Promise<VnpaySposOrderPaymentStatus>
      >()
  };
  const paymentHandlers = new Set<(payload: VnpaySposPaymentUpdatedPayload) => void>();
  const connectHandlers = new Set<() => void>();
  const tracker = createSmartPosPaymentTracker(
    {
      api: mockApi,
      subscribePaymentUpdated: (handler) => {
        paymentHandlers.add(handler);
        return () => paymentHandlers.delete(handler);
      },
      subscribeConnect: (handler) => {
        connectHandlers.add(handler);
        return () => connectHandlers.delete(handler);
      },
      pollIntervalSeconds: options.pollIntervalSeconds,
      now: () => Date.parse("2026-11-27T08:00:00.000Z")
    },
    callbacks
  );
  const emitPaymentUpdated = (overrides: Partial<VnpaySposPaymentUpdatedPayload> = {}) =>
    [...paymentHandlers].forEach((handler) =>
      handler({
        orderId: ORDER_ID,
        requestId: "req-1",
        terminalCode: "SPOS-Q3",
        posShortName: "M3",
        requestStatus: "ACTIVE",
        billNumber: "SP10206601K7Q2M9",
        billStatus: "PENDING",
        changedAt: "2026-11-27T08:01:00.000Z",
        ...overrides
      })
    );
  const emitConnect = () => [...connectHandlers].forEach((handler) => handler());
  return { tracker, mockApi, paymentHandlers, connectHandlers, emitPaymentUpdated, emitConnect };
};

const flush = () => vi.advanceTimersByTimeAsync(0);

describe("createSmartPosPaymentTracker", () => {
  beforeEach(() => {
    localStorage.clear();
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-11-27T08:00:00.000Z"));
  });

  afterEach(() => {
    vi.useRealTimers();
  });

  it("recovers after an Electron restart: a new tracker resumes from localStorage and pays once", async () => {
    const onPaid = vi.fn();
    const beforeRestart = createHarness({ onPaid });
    beforeRestart.mockApi.createPaymentRequest.mockResolvedValue(makeStatus());
    await beforeRestart.tracker.start(ORDER_ID, "M3", "VNPAY_SPOS_CARD");
    // Tắt app: timer/socket mất theo tiến trình (stop), sessionStorage cũng mất; chỉ còn localStorage.
    beforeRestart.tracker.stop();
    sessionStorage.clear();

    const afterRestart = createHarness({ onPaid });
    afterRestart.mockApi.getOrderStatus
      .mockResolvedValueOnce(makeStatus({ paymentState: "PROCESSING" }))
      .mockResolvedValue(PAID);

    expect(afterRestart.tracker.resume("M3")).toBe(true);
    await flush();
    expect(afterRestart.tracker.getSnapshot()).toMatchObject({
      orderId: ORDER_ID,
      mode: "payment",
      paymentState: "PROCESSING"
    });
    await vi.advanceTimersByTimeAsync(3000);

    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();

    // Khởi động lại lần nữa: không còn gì để resume, đơn đã xử lý không gọi onPaid lại.
    const secondRestart = createHarness({ onPaid });
    secondRestart.mockApi.getOrderStatus.mockResolvedValue(PAID);
    expect(secondRestart.tracker.resume("M3")).toBe(false);
    secondRestart.tracker.track(ORDER_ID, "M3");
    await flush();
    expect(onPaid).toHaveBeenCalledTimes(1);
    secondRestart.tracker.stop();
  });

  it("ignores and clears a pending entry older than 24 hours", () => {
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({
        orderId: ORDER_ID,
        posShortName: "M3",
        startedAt: "2026-11-26T07:59:59.000Z"
      })
    );
    const { tracker, mockApi } = createHarness();

    expect(tracker.resume("M3")).toBe(false);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    expect(mockApi.getOrderStatus).not.toHaveBeenCalled();
  });

  it("ignores and clears a pending entry of another POS", () => {
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({
        orderId: ORDER_ID,
        posShortName: "M3",
        startedAt: "2026-11-27T07:30:00.000Z"
      })
    );
    const { tracker } = createHarness();

    expect(tracker.resume("M5")).toBe(false);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
  });

  it("creates the payment request, persists it and polls every pollIntervalSeconds", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockResolvedValue(makeStatus());
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "WAITING_PAYMENT" }));

    const actual = await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");

    expect(actual.ok).toBe(true);
    expect(mockApi.createPaymentRequest).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY) ?? "null")).toEqual({
      orderId: ORDER_ID,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE",
      startedAt: "2026-11-27T08:00:00.000Z"
    });
    expect(tracker.getSnapshot()).toMatchObject({
      orderId: ORDER_ID,
      paymentState: "WAITING_DEVICE",
      isTracking: true,
      isFinal: false
    });

    await vi.advanceTimersByTimeAsync(2999);
    expect(mockApi.getOrderStatus).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(1);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    expect(mockApi.getOrderStatus).toHaveBeenCalledWith(ORDER_ID);
    expect(tracker.getSnapshot().paymentState).toBe("WAITING_PAYMENT");
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
  });

  it("passes the cashier's payment type to the request and persists it", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockResolvedValue(makeStatus());

    await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");

    expect(mockApi.createPaymentRequest).toHaveBeenCalledWith({
      orderId: ORDER_ID,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });
    expect(
      JSON.parse(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY) ?? "null")
    ).toMatchObject({ orderId: ORDER_ID, paymentType: "VNPAY_QRCODE" });
    tracker.stop();
  });

  it("stops tracking on PAYMENT_TYPE_NOT_SUPPORTED", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockRejectedValue(axiosError(400, "PAYMENT_TYPE_NOT_SUPPORTED"));

    const actual = await tracker.start(ORDER_ID, "M3", "VNPAY_SPOS_CARD");

    expect(actual).toMatchObject({ ok: false, code: "PAYMENT_TYPE_NOT_SUPPORTED" });
    expect(tracker.getSnapshot().isTracking).toBe(false);
  });

  it("registers the tracked order while tracking", async () => {
    // Đơn riêng: các test khác để tracker của ORDER_ID chạy tiếp.
    const inputOrderId = 30306601;
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ orderId: inputOrderId }));

    tracker.track(inputOrderId, "M3");
    expect(isSmartPosOrderTracked(inputOrderId)).toBe(true);
    tracker.stop();

    expect(isSmartPosOrderTracked(inputOrderId)).toBe(false);
  });

  it("uses the configured poll interval", async () => {
    const { tracker, mockApi } = createHarness({}, { pollIntervalSeconds: 5 });
    mockApi.getOrderStatus.mockResolvedValue(makeStatus());

    tracker.track(ORDER_ID, "M3");
    await flush();
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);

    await vi.advanceTimersByTimeAsync(4999);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);

    tracker.setPollIntervalSeconds(2);
    await vi.advanceTimersByTimeAsync(5000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(3);
    await vi.advanceTimersByTimeAsync(2000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(4);
  });

  it("never sends overlapping status requests and coalesces triggers while one is in flight", async () => {
    const { tracker, mockApi, emitPaymentUpdated, emitConnect } = createHarness();
    const pending = deferred<VnpaySposOrderPaymentStatus>();
    mockApi.getOrderStatus
      .mockReturnValueOnce(pending.promise)
      .mockResolvedValue(makeStatus({ paymentState: "WAITING_PAYMENT" }));

    tracker.track(ORDER_ID, "M3");
    await vi.advanceTimersByTimeAsync(60_000);
    emitPaymentUpdated();
    emitPaymentUpdated();
    emitConnect();
    tracker.refresh();
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot().isFetching).toBe(true);

    pending.resolve(makeStatus());
    await flush();

    // Một lần lấy lại cho cả loạt tín hiệu, rồi về nhịp polling bình thường.
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
    expect(tracker.getSnapshot().paymentState).toBe("WAITING_PAYMENT");
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(3);
  });

  it("backs off 3 → 6 → 12 → 24 → 30s on errors without changing paymentState", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus
      .mockResolvedValueOnce(makeStatus({ paymentState: "UNKNOWN" }))
      .mockRejectedValue(networkError());

    tracker.track(ORDER_ID, "M3");
    await flush();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
    expect(tracker.getSnapshot()).toMatchObject({
      paymentState: "UNKNOWN",
      connectionLost: true,
      isFinal: false
    });

    const expectedDelays = [3000, 6000, 12000, 24000, 30000, 30000];
    for (const [index, delay] of expectedDelays.entries()) {
      await vi.advanceTimersByTimeAsync(delay - 1);
      expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2 + index);
      await vi.advanceTimersByTimeAsync(1);
      expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(3 + index);
    }
    expect(tracker.getSnapshot().paymentState).toBe("UNKNOWN");
  });

  it("resets the backoff and the connection flag after a successful response", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus
      .mockRejectedValueOnce(networkError())
      .mockRejectedValueOnce(axiosError(503, "SERVICE_UNAVAILABLE"))
      .mockResolvedValue(makeStatus({ paymentState: "PROCESSING" }));

    tracker.track(ORDER_ID, "M3");
    await flush();
    await vi.advanceTimersByTimeAsync(3000);
    expect(tracker.getSnapshot()).toMatchObject({
      connectionLost: true,
      lastErrorCode: "SERVICE_UNAVAILABLE"
    });
    await vi.advanceTimersByTimeAsync(6000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(3);
    expect(tracker.getSnapshot()).toMatchObject({
      paymentState: "PROCESSING",
      connectionLost: false,
      lastErrorCode: null
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(4);
  });

  it.each([
    ["PAID", PAID],
    ["ORDER_CLOSED", makeStatus({ paymentState: "ORDER_CLOSED", requestStatus: "CANCELLED" })],
    ["NOT_REQUESTED", makeStatus({ paymentState: "NOT_REQUESTED", request: null })],
    [
      "FAILED (request no longer ACTIVE)",
      makeStatus({ paymentState: "FAILED", requestStatus: "EXPIRED" })
    ],
    [
      "CANCELLED (request cancelled)",
      makeStatus({ paymentState: "CANCELLED", requestStatus: "CANCELLED" })
    ]
  ])("stops polling and clears the pending entry on %s", async (_label, finalStatus) => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockResolvedValue(makeStatus());
    mockApi.getOrderStatus.mockResolvedValue(finalStatus);

    await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    await vi.advanceTimersByTimeAsync(3000);

    expect(tracker.getSnapshot().isFinal).toBe(true);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    expect(vi.getTimerCount()).toBe(0);
  });

  it("keeps polling FAILED/EXPIRED while the request is still ACTIVE (retry on device)", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "FAILED" }));

    tracker.track(ORDER_ID, "M3");
    await flush();
    await vi.advanceTimersByTimeAsync(6000);

    expect(tracker.getSnapshot().isFinal).toBe(false);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(3);
  });

  it("treats UNKNOWN as not final and not failed", async () => {
    const onClosed = vi.fn();
    const onPaid = vi.fn();
    const { tracker, mockApi } = createHarness({ onClosed, onPaid });
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "UNKNOWN" }));

    tracker.track(ORDER_ID, "M3");
    await flush();
    await vi.advanceTimersByTimeAsync(9000);

    expect(tracker.getSnapshot()).toMatchObject({ paymentState: "UNKNOWN", isFinal: false });
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(4);
    expect(onClosed).not.toHaveBeenCalled();
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("refetches on a matching socket event and ignores events for other orders", async () => {
    const { tracker, mockApi, emitPaymentUpdated } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus());

    tracker.track(ORDER_ID, "M3");
    await flush();
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);

    emitPaymentUpdated({ orderId: OTHER_ORDER_ID });
    await flush();
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);

    emitPaymentUpdated({ orderId: String(ORDER_ID) as unknown as number });
    await flush();
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
    // Lần lấy lại do event dời lịch polling, không cộng dồn timer.
    expect(vi.getTimerCount()).toBe(1);
  });

  it("refetches immediately on socket (re)connect", async () => {
    const { tracker, mockApi, emitConnect } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus());

    tracker.track(ORDER_ID, "M3");
    await flush();
    emitConnect();
    await flush();

    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
  });

  it("never treats a socket payload as payment success", async () => {
    const onPaid = vi.fn();
    const { tracker, mockApi, emitPaymentUpdated } = createHarness({ onPaid });
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "WAITING_PAYMENT" }));

    tracker.track(ORDER_ID, "M3");
    await flush();
    emitPaymentUpdated({ billStatus: "PAID", requestStatus: "COMPLETED" });
    await flush();

    expect(onPaid).not.toHaveBeenCalled();
    expect(tracker.getSnapshot().paymentState).toBe("WAITING_PAYMENT");
  });

  it("calls onPaid exactly once per order, including duplicate events and resume", async () => {
    const onPaid = vi.fn();
    const first = createHarness({ onPaid });
    first.mockApi.createPaymentRequest.mockResolvedValue(makeStatus());
    first.mockApi.getOrderStatus.mockResolvedValue(PAID);

    await first.tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    first.emitPaymentUpdated({ billStatus: "PAID" });
    await flush();
    first.emitPaymentUpdated({ billStatus: "PAID" });
    await flush();
    first.tracker.refresh();
    await flush();

    expect(first.mockApi.getOrderStatus).toHaveBeenCalledTimes(3);
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(onPaid).toHaveBeenCalledWith(PAID);
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY) ?? "[]")).toEqual([
      ORDER_ID
    ]);

    // Mount lại (tracker mới) và theo dõi lại cùng đơn: không gọi onPaid lần nữa.
    const second = createHarness({ onPaid });
    second.mockApi.createPaymentRequest.mockResolvedValue(PAID);
    second.mockApi.getOrderStatus.mockResolvedValue(PAID);
    await second.tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    await flush();

    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("calls onPaid once after resume when the order got paid while unmounted", async () => {
    const onPaid = vi.fn();
    const first = createHarness();
    first.mockApi.createPaymentRequest.mockResolvedValue(makeStatus());
    await first.tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    first.tracker.stop();
    // jsdom hẹn timer 0 ms cho sự kiện "storage"; sau đó không còn timer polling nào.
    await flush();
    expect(vi.getTimerCount()).toBe(0);

    const second = createHarness({ onPaid });
    second.mockApi.getOrderStatus.mockResolvedValue(PAID);

    expect(second.tracker.resume()).toBe(true);
    await flush();

    expect(second.mockApi.getOrderStatus).toHaveBeenCalledWith(ORDER_ID);
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();

    const third = createHarness({ onPaid });
    expect(third.tracker.resume()).toBe(false);
    expect(third.mockApi.getOrderStatus).not.toHaveBeenCalled();
  });

  it("resumes the pending entry from localStorage", async () => {
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({
        orderId: ORDER_ID,
        posShortName: "M7",
        startedAt: "2026-11-27T07:59:00.000Z"
      })
    );
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "PROCESSING" }));

    expect(tracker.resume()).toBe(true);
    await flush();

    expect(tracker.getSnapshot()).toMatchObject({
      orderId: ORDER_ID,
      posShortName: "M7",
      mode: "payment",
      paymentState: "PROCESSING"
    });
    expect(mockApi.createPaymentRequest).not.toHaveBeenCalled();
  });

  it("ignores a corrupted pending entry", () => {
    localStorage.setItem(VNPAY_SPOS_PENDING_STORAGE_KEY, "{not-json");
    const { tracker } = createHarness();

    expect(tracker.resume()).toBe(false);
  });

  it("does not call onPaid when only observing an already paid order", async () => {
    const onPaid = vi.fn();
    const { tracker, mockApi } = createHarness({ onPaid });
    mockApi.getOrderStatus.mockResolvedValue(PAID);

    tracker.track(ORDER_ID, "M3");
    await flush();

    expect(tracker.getSnapshot()).toMatchObject({ paymentState: "PAID", mode: "observe" });
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("calls onPaid when an observed order goes from waiting to paid", async () => {
    const onPaid = vi.fn();
    const { tracker, mockApi } = createHarness({ onPaid });
    mockApi.getOrderStatus.mockResolvedValueOnce(makeStatus()).mockResolvedValue(PAID);

    tracker.track(ORDER_ID, "M3");
    await flush();
    await vi.advanceTimersByTimeAsync(3000);

    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("calls onReconcileRequired once and onClosed on ORDER_CLOSED", async () => {
    const onReconcileRequired = vi.fn();
    const onClosed = vi.fn();
    const reconcile = makeStatus({ paymentState: "RECONCILE_REQUIRED", reconcileRequired: true });
    const { tracker, mockApi } = createHarness({ onReconcileRequired, onClosed });
    mockApi.getOrderStatus.mockResolvedValue(reconcile);

    tracker.track(ORDER_ID, "M3");
    await flush();
    tracker.refresh();
    await flush();
    expect(onReconcileRequired).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot().isFinal).toBe(true);

    mockApi.getOrderStatus.mockResolvedValue(
      makeStatus({ paymentState: "ORDER_CLOSED", requestStatus: "CANCELLED", orderStatusId: 60 })
    );
    tracker.refresh();
    await flush();
    tracker.refresh();
    await flush();
    expect(onClosed).toHaveBeenCalledTimes(1);
  });

  it("cancels the payment and keeps polling while CANCEL_REQUESTED", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockResolvedValue(makeStatus({ paymentState: "WAITING_PAYMENT" }));
    mockApi.cancelPayment.mockResolvedValue(makeStatus({ paymentState: "CANCEL_REQUESTED" }));
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "CANCEL_REQUESTED" }));

    await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    const actual = await tracker.cancel("Khách đổi phương thức");

    expect(actual.ok).toBe(true);
    expect(mockApi.cancelPayment).toHaveBeenCalledWith(ORDER_ID, {
      posShortName: "M3",
      reason: "Khách đổi phương thức"
    });
    expect(tracker.getSnapshot()).toMatchObject({
      paymentState: "CANCEL_REQUESTED",
      isCancelling: false,
      isTracking: true
    });
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
  });

  it("ignores a stale poll response that arrives after the cancel response", async () => {
    const { tracker, mockApi } = createHarness();
    const stalePoll = deferred<VnpaySposOrderPaymentStatus>();
    mockApi.getOrderStatus.mockReturnValueOnce(stalePoll.promise);
    mockApi.cancelPayment.mockResolvedValue(
      makeStatus({ paymentState: "CANCELLED", requestStatus: "CANCELLED" })
    );

    tracker.track(ORDER_ID, "M3");
    await tracker.cancel();
    stalePoll.resolve(makeStatus({ paymentState: "WAITING_PAYMENT" }));
    await flush();

    expect(tracker.getSnapshot()).toMatchObject({ paymentState: "CANCELLED", isFinal: true });
  });

  it("returns the error code when cancel fails and keeps the payment state", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "UNKNOWN" }));
    mockApi.cancelPayment.mockRejectedValue(axiosError(403, "ORDER_POS_MISMATCH"));

    tracker.track(ORDER_ID, "M3");
    await flush();
    const actual = await tracker.cancel();

    expect(actual).toMatchObject({ ok: false, code: "ORDER_POS_MISMATCH", retryable: false });
    expect(tracker.getSnapshot()).toMatchObject({
      paymentState: "UNKNOWN",
      lastErrorCode: "ORDER_POS_MISMATCH"
    });
  });

  it("stops tracking when the payment request is rejected with a business error", async () => {
    const { tracker, mockApi, paymentHandlers } = createHarness();
    mockApi.createPaymentRequest.mockRejectedValue(axiosError(409, "TERMINAL_BUSY"));

    const actual = await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");

    expect(actual).toMatchObject({ ok: false, code: "TERMINAL_BUSY", retryable: false });
    expect(tracker.getSnapshot()).toMatchObject({
      orderId: ORDER_ID,
      isTracking: false,
      isStarting: false,
      lastErrorCode: "TERMINAL_BUSY"
    });
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    expect(paymentHandlers.size).toBe(0);
    await vi.advanceTimersByTimeAsync(60_000);
    expect(mockApi.getOrderStatus).not.toHaveBeenCalled();
  });

  it.each(["BILL_IN_PROGRESS", "ORDER_ALREADY_PAID", "RECONCILE_REQUIRED"])(
    "keeps following the order's existing SmartPOS transaction on %s (never offers another payment)",
    async (code) => {
      const { tracker, mockApi } = createHarness();
      mockApi.createPaymentRequest.mockRejectedValue(axiosError(409, code));
      mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "UNKNOWN" }));

      const actual = await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");

      expect(actual).toMatchObject({ ok: false, code, retryable: false });
      expect(tracker.getSnapshot()).toMatchObject({ orderId: ORDER_ID, isTracking: true });
      expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).not.toBeNull();
      await vi.advanceTimersByTimeAsync(3000);
      expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
      expect(tracker.getSnapshot().paymentState).toBe("UNKNOWN");
    }
  );

  it("keeps tracking after a network error on the payment request (it may have been created)", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockRejectedValue(networkError());
    mockApi.getOrderStatus.mockResolvedValue(makeStatus());

    const actual = await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");

    expect(actual).toMatchObject({ ok: false, retryable: true });
    expect(tracker.getSnapshot()).toMatchObject({ isTracking: true, connectionLost: true });
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).not.toBeNull();
    await vi.advanceTimersByTimeAsync(3000);
    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot()).toMatchObject({
      paymentState: "WAITING_DEVICE",
      connectionLost: false
    });
  });

  it("queues a socket event received while the payment request is in flight", async () => {
    const { tracker, mockApi, emitPaymentUpdated } = createHarness();
    const request = deferred<VnpaySposOrderPaymentStatus>();
    mockApi.createPaymentRequest.mockReturnValue(request.promise);
    mockApi.getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "WAITING_PAYMENT" }));

    const started = tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    emitPaymentUpdated();
    expect(mockApi.getOrderStatus).not.toHaveBeenCalled();
    request.resolve(makeStatus());
    await started;
    await flush();

    expect(mockApi.getOrderStatus).toHaveBeenCalledTimes(1);
    expect(tracker.getSnapshot().paymentState).toBe("WAITING_PAYMENT");
  });

  it("cleans up timers and socket listeners on stop and ignores in-flight results", async () => {
    const onStatus = vi.fn();
    const { tracker, mockApi, paymentHandlers, connectHandlers } = createHarness({ onStatus });
    const inFlight = deferred<VnpaySposOrderPaymentStatus>();
    mockApi.getOrderStatus.mockReturnValueOnce(inFlight.promise);

    tracker.track(ORDER_ID, "M3");
    expect(paymentHandlers.size).toBe(1);
    expect(connectHandlers.size).toBe(1);

    tracker.stop();
    inFlight.resolve(PAID);
    await vi.advanceTimersByTimeAsync(60_000);

    expect(paymentHandlers.size).toBe(0);
    expect(connectHandlers.size).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    expect(onStatus).not.toHaveBeenCalled();
    expect(tracker.getSnapshot()).toMatchObject({ isTracking: false, isFetching: false });
  });

  it("dismiss clears the pending entry and resets the snapshot", async () => {
    const { tracker, mockApi } = createHarness();
    mockApi.createPaymentRequest.mockResolvedValue(makeStatus({ paymentState: "UNKNOWN" }));

    await tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    tracker.dismiss();
    await flush();

    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    expect(tracker.getSnapshot()).toMatchObject({ orderId: null, mode: "idle", isTracking: false });
    expect(vi.getTimerCount()).toBe(0);
  });

  it("isolates orders: a late response or another order's payment never changes the tracked order", async () => {
    const onPaidA = vi.fn();
    const viewer = createHarness({ onPaid: onPaidA });
    const lateA = deferred<VnpaySposOrderPaymentStatus>();
    viewer.mockApi.getOrderStatus
      .mockReturnValueOnce(lateA.promise)
      .mockResolvedValue(makeStatus({ orderId: OTHER_ORDER_ID, paymentState: "WAITING_PAYMENT" }));

    // Đang xem đơn A, chuyển sang đơn B trước khi response của A về.
    viewer.tracker.track(ORDER_ID, "M3");
    viewer.tracker.track(OTHER_ORDER_ID, "M3");
    await flush();
    lateA.resolve(PAID);
    await flush();

    expect(viewer.tracker.getSnapshot()).toMatchObject({
      orderId: OTHER_ORDER_ID,
      paymentState: "WAITING_PAYMENT"
    });
    expect(onPaidA).not.toHaveBeenCalled();

    // Đơn A được trả ở tracker khác (event phát chung room): tracker đang xem B không đổi.
    const payer = createHarness({ onPaid: vi.fn() });
    payer.mockApi.createPaymentRequest.mockResolvedValue(PAID);
    await payer.tracker.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    viewer.emitPaymentUpdated({ orderId: ORDER_ID, billStatus: "PAID" });
    await flush();

    expect(viewer.mockApi.getOrderStatus).toHaveBeenCalledTimes(2);
    expect(viewer.tracker.getSnapshot().paymentState).toBe("WAITING_PAYMENT");
    expect(onPaidA).not.toHaveBeenCalled();
  });
});

describe("getSmartPosBackoffMs", () => {
  it("doubles from the base interval and caps at 30 seconds", () => {
    expect([1, 2, 3, 4, 5, 6].map((count) => getSmartPosBackoffMs(count, 3))).toEqual([
      3000, 6000, 12000, 24000, 30000, 30000
    ]);
  });
});
