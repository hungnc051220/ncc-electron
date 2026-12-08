import { ReactNode } from "react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { planScreeningsKeys } from "@renderer/hooks/planScreenings/keys";
import { onSocketConnect, onVnpaySposPaymentUpdated } from "@renderer/socket/socket";
import type {
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentUpdatedPayload,
  VnpaySposPosConfig
} from "@shared/types";
import { VNPAY_SPOS_PENDING_STORAGE_KEY } from "./smartPosPaymentStorage";
import { useSmartPosPayment } from "./useSmartPosPayment";
import { useSmartPosPaymentNotifications } from "./useSmartPosPaymentNotifications";
import { useSmartPosPosConfig } from "./useSmartPosPosConfig";

vi.mock("@renderer/socket/socket", () => ({
  onVnpaySposPaymentUpdated: vi.fn(),
  onSocketConnect: vi.fn()
}));

const ORDER_ID = 10206601;

const createWrapper = () => {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  return { queryClient, wrapper };
};

const makeStatus = (
  overrides: Partial<VnpaySposOrderPaymentStatus> = {}
): VnpaySposOrderPaymentStatus => ({
  orderId: ORDER_ID,
  orderStatusId: 10,
  paymentStatusId: 10,
  isPaid: false,
  paymentState: "WAITING_DEVICE",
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

describe("useSmartPosPayment", () => {
  const unsubscribePayment = vi.fn();
  const unsubscribeConnect = vi.fn();

  beforeEach(() => {
    localStorage.clear();
    vi.mocked(onVnpaySposPaymentUpdated).mockReturnValue(unsubscribePayment);
    vi.mocked(onSocketConnect).mockReturnValue(unsubscribeConnect);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("invalidates the screening queries and calls onPaid once when the backend reports PAID", async () => {
    const { queryClient, wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    vi.spyOn(vnpaySposApi, "createPaymentRequest").mockResolvedValue(PAID);
    vi.spyOn(vnpaySposApi, "getOrderStatus").mockResolvedValue(PAID);
    const onPaid = vi.fn();

    const { result } = renderHook(() => useSmartPosPayment({ planScreenId: 22, onPaid }), {
      wrapper
    });
    await result.current.start(ORDER_ID, "M3", "VNPAY_QRCODE");
    result.current.refresh();

    await waitFor(() => expect(result.current.paymentState).toBe("PAID"));
    await waitFor(() => expect(vnpaySposApi.getOrderStatus).toHaveBeenCalledTimes(1));
    expect(onPaid).toHaveBeenCalledTimes(1);
    expect(onPaid).toHaveBeenCalledWith(PAID);
    expect(result.current.view).toMatchObject({ tone: "success", isFinal: true });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: planScreeningsKeys.getDetail(22)
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ordersKeys.getOrdersByScreening(22)
    });
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ordersKeys.getDetail(ORDER_ID) });
  });

  it("auto-resumes the pending payment on mount and cleans up listeners on unmount", async () => {
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({ orderId: ORDER_ID, posShortName: "M3", startedAt: new Date().toISOString() })
    );
    const { wrapper } = createWrapper();
    vi.spyOn(vnpaySposApi, "getOrderStatus").mockResolvedValue(
      makeStatus({ paymentState: "UNKNOWN" })
    );

    const { result, unmount } = renderHook(
      () => useSmartPosPayment({ autoResume: true, posShortName: "M3" }),
      {
        wrapper
      }
    );

    await waitFor(() => expect(result.current.paymentState).toBe("UNKNOWN"));
    expect(result.current).toMatchObject({ orderId: ORDER_ID, isTracking: true });
    expect(result.current.view).toMatchObject({ tone: "unknown", isFinal: false });
    expect(onVnpaySposPaymentUpdated).toHaveBeenCalled();

    unmount();

    expect(unsubscribePayment).toHaveBeenCalled();
    expect(unsubscribeConnect).toHaveBeenCalled();
    // Unmount không xóa yêu cầu đang chờ: lần mount sau vẫn resume được.
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).not.toBeNull();
  });
});

describe("useSmartPosPosConfig", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const mockConfig: VnpaySposPosConfig = {
    featureEnabled: true,
    providerReady: true,
    available: true,
    posShortName: "M3",
    terminal: {
      terminalCode: "SPOS-Q3",
      terminalName: "SmartPOS Quầy 3",
      enabled: true,
      supportedPaymentTypes: ["VNPAY_QRCODE"]
    },
    unavailableReason: null,
    pollIntervalSeconds: 4,
    serverTime: "2026-11-27T08:00:00.000Z"
  };

  it("is available only when the backend says available", async () => {
    const { wrapper } = createWrapper();
    vi.spyOn(vnpaySposApi, "getPosConfig").mockResolvedValue(mockConfig);

    const { result } = renderHook(() => useSmartPosPosConfig("M3"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isAvailable).toBe(true);
    expect(result.current.pollIntervalSeconds).toBe(4);
  });

  it("is unavailable on an old backend (404)", async () => {
    const { wrapper } = createWrapper();
    const { api } = await import("@renderer/api/client");
    vi.spyOn(api, "get").mockRejectedValue(
      new AxiosError("Not Found", "404", undefined, undefined, {
        status: 404,
        statusText: "",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {}
      })
    );

    const { result } = renderHook(() => useSmartPosPosConfig("M3"), { wrapper });

    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(result.current.isAvailable).toBe(false);
    expect(result.current.data?.unavailableReason).toBe("BACKEND_UNSUPPORTED");
    expect(result.current.pollIntervalSeconds).toBe(3);
  });

  it("does not query without a POS short name", () => {
    const { wrapper } = createWrapper();
    const getSpy = vi.spyOn(vnpaySposApi, "getPosConfig");

    const { result } = renderHook(() => useSmartPosPosConfig(""), { wrapper });

    expect(getSpy).not.toHaveBeenCalled();
    expect(result.current.isAvailable).toBe(false);
  });
});

describe("useSmartPosPaymentNotifications", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("verifies counter events, notifies once, refreshes queries and unsubscribes on unmount", async () => {
    const unsubscribe = vi.fn();
    let handler: ((payload: VnpaySposPaymentUpdatedPayload) => void) | undefined;
    vi.mocked(onVnpaySposPaymentUpdated).mockImplementation((callback) => {
      handler = callback;
      return unsubscribe;
    });
    const { queryClient, wrapper } = createWrapper();
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    vi.spyOn(vnpaySposApi, "getOrderStatus").mockResolvedValue(PAID);
    const onPaid = vi.fn();

    const { unmount } = renderHook(
      () => useSmartPosPaymentNotifications({ posShortName: "M3", onPaid }),
      { wrapper }
    );
    handler?.({
      orderId: ORDER_ID,
      requestId: "req-1",
      terminalCode: "SPOS-Q3",
      posShortName: "M3",
      requestStatus: "COMPLETED",
      billNumber: "SP1",
      billStatus: "PAID",
      changedAt: "2026-11-27T08:01:00.000Z"
    });

    await waitFor(() => expect(onPaid).toHaveBeenCalledTimes(1));
    expect(vnpaySposApi.getOrderStatus).toHaveBeenCalledWith(ORDER_ID);
    expect(invalidateSpy).toHaveBeenCalledWith({ queryKey: ordersKeys.getDetail(ORDER_ID) });

    unmount();
    expect(unsubscribe).toHaveBeenCalled();
  });
});
