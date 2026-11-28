import { AxiosError } from "axios";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { VnpaySposOrderPaymentStatus, VnpaySposPaymentUpdatedPayload } from "@shared/types";
import { createSmartPosPaymentNotifier } from "./smartPosPaymentNotifier";
import { createSmartPosPaymentTracker } from "./smartPosPaymentTracker";
import {
  VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY,
  VNPAY_SPOS_PENDING_STORAGE_KEY
} from "./smartPosPaymentStorage";

const ORDER_ID = 20206601;

const makeStatus = (
  overrides: Partial<VnpaySposOrderPaymentStatus> = {}
): VnpaySposOrderPaymentStatus => ({
  orderId: ORDER_ID,
  orderStatusId: 10,
  paymentStatusId: 10,
  isPaid: false,
  paymentState: "WAITING_PAYMENT",
  reconcileRequired: false,
  request: null,
  bill: null,
  serverTime: "2026-11-27T08:00:00.000Z",
  ...overrides
});

const PAID = makeStatus({
  paymentState: "PAID",
  isPaid: true,
  orderStatusId: 30,
  paymentStatusId: 30
});

const deferred = <T>() => {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
};

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

const createHarness = (options: { isOrderTracked?: (orderId: number) => boolean } = {}) => {
  const handlers = new Set<(payload: VnpaySposPaymentUpdatedPayload) => void>();
  const getOrderStatus = vi.fn<(orderId: number) => Promise<VnpaySposOrderPaymentStatus>>();
  const onPaid = vi.fn();
  const onReconcileRequired = vi.fn();
  const notifier = createSmartPosPaymentNotifier(
    {
      getOrderStatus,
      subscribePaymentUpdated: (handler) => {
        handlers.add(handler);
        return () => handlers.delete(handler);
      },
      isOrderTracked: options.isOrderTracked
    },
    { onPaid, onReconcileRequired }
  );
  const emit = (overrides: Partial<VnpaySposPaymentUpdatedPayload> = {}) =>
    [...handlers].forEach((handler) =>
      handler({
        orderId: ORDER_ID,
        requestId: "req-1",
        terminalCode: "SPOS-Q3",
        posShortName: "M3",
        requestStatus: "COMPLETED",
        billNumber: "SP1",
        billStatus: "PAID",
        changedAt: "2026-11-27T08:01:00.000Z",
        ...overrides
      })
    );
  return { notifier, handlers, getOrderStatus, onPaid, onReconcileRequired, emit };
};

describe("createSmartPosPaymentNotifier", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("verifies via the status API and calls onPaid once per order", async () => {
    const { notifier, getOrderStatus, onPaid, emit } = createHarness();
    getOrderStatus.mockResolvedValue(PAID);
    notifier.start("M3");

    emit();
    await flush();
    emit();
    await flush();

    expect(getOrderStatus).toHaveBeenCalledWith(ORDER_ID);
    expect(getOrderStatus).toHaveBeenCalledTimes(2);
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(onPaid).toHaveBeenCalledWith(PAID);
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY) ?? "[]")).toEqual([
      ORDER_ID
    ]);
  });

  it("never trusts the socket payload alone", async () => {
    const { notifier, getOrderStatus, onPaid, emit } = createHarness();
    getOrderStatus.mockResolvedValue(makeStatus({ paymentState: "PROCESSING" }));
    notifier.start("M3");

    emit({ billStatus: "PAID" });
    await flush();

    expect(onPaid).not.toHaveBeenCalled();
  });

  it("ignores orders tracked on screen and events of other counters", async () => {
    const { notifier, getOrderStatus, emit } = createHarness({
      isOrderTracked: (orderId) => orderId === ORDER_ID
    });
    getOrderStatus.mockResolvedValue(PAID);
    notifier.start("M3");

    emit();
    emit({ orderId: ORDER_ID + 1, posShortName: "M9" });
    await flush();

    expect(getOrderStatus).not.toHaveBeenCalled();
  });

  it("calls onReconcileRequired once per order", async () => {
    const { notifier, getOrderStatus, onReconcileRequired, onPaid, emit } = createHarness();
    getOrderStatus.mockResolvedValue(
      makeStatus({ paymentState: "RECONCILE_REQUIRED", reconcileRequired: true })
    );
    notifier.start("M3");

    emit();
    await flush();
    emit();
    await flush();

    expect(onReconcileRequired).toHaveBeenCalledTimes(1);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("coalesces events for an order while its check is in flight", async () => {
    const { notifier, getOrderStatus, onPaid, emit } = createHarness();
    const pending = deferred<VnpaySposOrderPaymentStatus>();
    getOrderStatus.mockReturnValueOnce(pending.promise).mockResolvedValue(PAID);
    notifier.start("M3");

    emit();
    emit();
    emit();
    expect(getOrderStatus).toHaveBeenCalledTimes(1);
    pending.resolve(makeStatus());
    await flush();

    expect(getOrderStatus).toHaveBeenCalledTimes(2);
    expect(onPaid).toHaveBeenCalledTimes(1);
  });

  it("swallows network errors without calling callbacks", async () => {
    const { notifier, getOrderStatus, onPaid, emit } = createHarness();
    getOrderStatus.mockRejectedValue(new AxiosError("Network Error", AxiosError.ERR_NETWORK));
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    notifier.start("M3");

    emit();
    await flush();

    expect(onPaid).not.toHaveBeenCalled();
    expect(warnSpy).toHaveBeenCalled();
  });

  it("unsubscribes and drops in-flight results on stop", async () => {
    const { notifier, handlers, getOrderStatus, onPaid, emit } = createHarness();
    const pending = deferred<VnpaySposOrderPaymentStatus>();
    getOrderStatus.mockReturnValueOnce(pending.promise);
    notifier.start("M3");

    emit();
    notifier.stop();
    pending.resolve(PAID);
    await flush();

    expect(handlers.size).toBe(0);
    expect(onPaid).not.toHaveBeenCalled();
  });

  it("shares the handled set with the tracker so a paid order is handled only once", async () => {
    const { notifier, getOrderStatus, onPaid: onToastPaid, emit } = createHarness();
    getOrderStatus.mockResolvedValue(PAID);
    notifier.start("M3");
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({ orderId: ORDER_ID, posShortName: "M3", startedAt: new Date().toISOString() })
    );

    // Màn hình bán vé không mở đơn: toast xử lý.
    emit();
    await flush();
    expect(onToastPaid).toHaveBeenCalledTimes(1);

    // Mở lại màn hình: tracker resume thấy PAID nhưng không xử lý lần hai.
    const onTrackerPaid = vi.fn();
    const tracker = createSmartPosPaymentTracker(
      {
        api: {
          createPaymentRequest: vi.fn(),
          getOrderStatus: vi.fn().mockResolvedValue(PAID),
          cancelPayment: vi.fn()
        },
        subscribePaymentUpdated: () => () => undefined,
        subscribeConnect: () => () => undefined
      },
      { onPaid: onTrackerPaid }
    );
    expect(tracker.resume()).toBe(true);
    await flush();
    tracker.stop();

    expect(tracker.getSnapshot().paymentState).toBe("PAID");
    expect(onTrackerPaid).not.toHaveBeenCalled();
  });

  it("skips orders tracked by an on-screen tracker by default", async () => {
    const { notifier, getOrderStatus, emit } = createHarness();
    getOrderStatus.mockResolvedValue(PAID);
    const tracker = createSmartPosPaymentTracker({
      api: {
        createPaymentRequest: vi.fn(),
        getOrderStatus: vi.fn().mockResolvedValue(makeStatus()),
        cancelPayment: vi.fn()
      },
      subscribePaymentUpdated: () => () => undefined,
      subscribeConnect: () => () => undefined
    });
    notifier.start("M3");

    tracker.track(ORDER_ID, "M3");
    emit();
    await flush();
    expect(getOrderStatus).not.toHaveBeenCalled();

    tracker.stop();
    emit();
    await flush();
    expect(getOrderStatus).toHaveBeenCalledTimes(1);
  });
});
