/**
 * VNPay SmartPOS trên màn bán vé: Actions thật + hộp thoại SmartPOS thật; HTTP SmartPOS qua MSW (backend
 * giả trong test, không gọi VNPay), socket giả phát được `vnpaySposPaymentUpdated`. Phần đơn hàng dùng mock
 * như `Actions.test.tsx`.
 */
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { AxiosError } from "axios";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { server } from "@renderer/test/msw/server";
import { usePrinterStore } from "@renderer/store/printer.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import {
  OrderStatus,
  PaymentType,
  type ListSeat,
  type PlanScreeningDetailProps,
  type VnpaySposOrderPaymentStatus,
  type VnpaySposPaymentState,
  type VnpaySposPaymentType,
  type VnpaySposPaymentUpdatedPayload
} from "@shared/types";
import {
  VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY,
  VNPAY_SPOS_PENDING_STORAGE_KEY,
  VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY
} from "@renderer/features/vnpaySpos/smartPosPaymentStorage";
import Actions from "./Actions";

const ORDER_ID = 501;
const SPOS = "*/api/pos/vnpay/spos";

const mocks = vi.hoisted(() => ({
  createOrderMutate: vi.fn(),
  createQrMutateAsync: vi.fn(),
  updateOrderMutateAsync: vi.fn(),
  getOrderDetail: vi.fn(),
  getByScreens: vi.fn(),
  markPrinted: vi.fn(),
  getCancellationReasons: vi.fn(),
  buildTickets: vi.fn(),
  message: {
    success: vi.fn(),
    error: vi.fn(),
    warning: vi.fn(),
    info: vi.fn(),
    open: vi.fn(),
    destroy: vi.fn()
  },
  modalConfirm: vi.fn(),
  socket: { vnpay: new Set<(payload: VnpaySposPaymentUpdatedPayload) => void>() }
}));

vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({
    message: mocks.message,
    modal: { confirm: mocks.modalConfirm, warning: vi.fn() },
    notification: { success: vi.fn(), warning: vi.fn(), destroy: vi.fn() }
  })
}));
vi.mock("@renderer/hooks/discounts/useDiscounts", () => ({
  useDiscounts: () => ({ data: { data: [] } })
}));
vi.mock("@renderer/hooks/orders/useCreateOrder", () => ({
  useCreateOrder: () => ({ mutate: mocks.createOrderMutate, isPending: false })
}));
vi.mock("@renderer/hooks/orders/useCreateQrOrder", () => ({
  useCreateQrOrder: () => ({ mutateAsync: mocks.createQrMutateAsync, isPending: false })
}));
vi.mock("@renderer/hooks/orders/useOrdersByScreening", () => ({
  useOrdersByScreening: () => ({ data: [] })
}));
vi.mock("@renderer/hooks/orders/useCancelOrder", () => ({
  useCancelOrder: () => ({ mutate: vi.fn(), isPending: false })
}));
vi.mock("@renderer/hooks/orders/useUpdateOrder", () => ({
  useUpdateOrder: () => ({
    mutate: vi.fn(),
    mutateAsync: mocks.updateOrderMutateAsync,
    isPending: false
  })
}));
vi.mock("@renderer/hooks/users/useUserDetail", () => ({
  useUserDetail: () => ({ data: { fullname: "Cashier" } })
}));
vi.mock("@renderer/api/cancellationReasons.api", () => ({
  cancellationReasonsApi: { getAll: mocks.getCancellationReasons }
}));
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
vi.mock("@renderer/api/orders.api", () => ({
  ordersApi: {
    getDetail: mocks.getOrderDetail,
    getByScreens: mocks.getByScreens,
    markPrinted: mocks.markPrinted,
    quote: vi.fn(),
    getPaperVoucherRequestStatus: vi.fn(),
    checkTransaction: vi.fn(),
    cancelReserve: vi.fn()
  }
}));
vi.mock("@renderer/lib/utils", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@renderer/lib/utils")>()),
  buildTicketsFromOrder: mocks.buildTickets
}));
vi.mock("@renderer/socket/socket", () => ({
  onOrderPaymentUpdated: () => () => undefined,
  onSocketConnect: () => () => undefined,
  onVnpaySposPaymentUpdated: (handler: (payload: VnpaySposPaymentUpdatedPayload) => void) => {
    mocks.socket.vnpay.add(handler);
    return () => mocks.socket.vnpay.delete(handler);
  }
}));
vi.mock("./QrCodeDialog", () => ({ default: () => <div data-testid="qr-dialog" /> }));
vi.mock("./VipCardDialog", () => ({ default: () => null }));
vi.mock("./DiscountPopup", () => ({ default: () => null }));
vi.mock("../../invoices/components/InvoiceDialog", () => ({ default: () => null }));

// ---------- Backend SmartPOS giả (MSW) ----------
type Backend = {
  config: Record<string, unknown>;
  status: VnpaySposOrderPaymentStatus;
  createCalls: { orderId: number; posShortName: string; paymentType?: string }[];
  statusCalls: number;
  cancelCalls: number;
  createError?: { status: number; code: string; details?: unknown } | null;
  statusNetworkError?: boolean;
};

const terminal = {
  terminalCode: "SPOS-Q3",
  terminalName: "SmartPOS Quầy 3",
  enabled: true,
  supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"]
};

const availableConfig = {
  providerReady: true,
  available: true,
  posShortName: "M3",
  terminal,
  unavailableReason: null,
  pollIntervalSeconds: 1,
  serverTime: new Date().toISOString()
};

const buildStatus = (
  paymentState: VnpaySposPaymentState,
  {
    paymentType = "VNPAY_QRCODE",
    requestStatus = "ACTIVE",
    withBill = paymentState !== "WAITING_DEVICE"
  }: {
    paymentType?: VnpaySposPaymentType;
    requestStatus?: "ACTIVE" | "COMPLETED" | "CANCELLED" | "EXPIRED";
    withBill?: boolean;
  } = {}
): VnpaySposOrderPaymentStatus => {
  const now = new Date().toISOString();
  const paid = paymentState === "PAID";
  return {
    orderId: ORDER_ID,
    orderStatusId: paid ? 30 : 10,
    paymentStatusId: paid ? 30 : 10,
    isPaid: paid,
    paymentState,
    reconcileRequired: paymentState === "RECONCILE_REQUIRED",
    request: {
      requestId: "req-1",
      terminalCode: "SPOS-Q3",
      terminalName: "SmartPOS Quầy 3",
      posShortName: "M3",
      requestStatus,
      paymentType,
      createdAt: now,
      expiresAt: new Date(Date.now() + 15 * 60_000).toISOString()
    },
    bill: withBill
      ? {
          billNumber: "SP501ABC",
          providerBillRef: null,
          orderId: ORDER_ID,
          paymentType,
          terminalCode: "SPOS-Q3",
          amount: 180000,
          currency: "VND",
          merchantId: "NCC0145",
          terminalId: "SQ0003",
          billStatus: paid ? "PAID" : "PENDING",
          isFinal: paid,
          providerConfirmed: paid,
          orderStatusId: paid ? 30 : 10,
          paymentStatusId: paid ? 30 : 10,
          failureSource: paymentState === "FAILED" ? "PROVIDER_IPN" : null,
          failureCode: paymentState === "FAILED" ? "51" : null,
          failureReason: paymentState === "FAILED" ? "Không đủ số dư" : null,
          transactionId: paid ? "14523987" : null,
          reconcileStatus: paymentState === "RECONCILE_REQUIRED" ? "REQUIRED" : "NONE",
          reconcileReason: paymentState === "RECONCILE_REQUIRED" ? "PAID_AFTER_ORDER_CLOSED" : null,
          expiresAt: now,
          createdAt: now,
          updatedAt: now,
          serverTime: now
        }
      : null,
    serverTime: now
  };
};

let backend: Backend;

const useBackend = () =>
  server.use(
    http.get(`${SPOS}/pos-config`, () => HttpResponse.json(backend.config)),
    http.post(`${SPOS}/payment-requests`, async ({ request }) => {
      const body = (await request.json()) as Backend["createCalls"][number];
      backend.createCalls.push(body);
      if (backend.createError) {
        const { status, code, details } = backend.createError;
        return HttpResponse.json({ statusCode: status, code, message: code, details }, { status });
      }
      return HttpResponse.json(backend.status, { status: 201 });
    }),
    http.get(`${SPOS}/orders/:orderId/status`, () => {
      backend.statusCalls += 1;
      if (backend.statusNetworkError) return HttpResponse.error();
      return HttpResponse.json(backend.status);
    }),
    http.post(`${SPOS}/orders/:orderId/cancel-payment`, () => {
      backend.cancelCalls += 1;
      backend.status = buildStatus("CANCEL_REQUESTED");
      return HttpResponse.json(backend.status);
    })
  );

const emitSocket = () =>
  act(() => {
    mocks.socket.vnpay.forEach((handler) =>
      handler({
        orderId: ORDER_ID,
        requestId: "req-1",
        terminalCode: "SPOS-Q3",
        posShortName: "M3",
        requestStatus: "ACTIVE",
        billNumber: "SP501ABC",
        billStatus: null,
        changedAt: new Date().toISOString()
      })
    );
  });

// ---------- Render ----------
const seats: ListSeat[] = [
  {
    seat: "12",
    rows: 6,
    column: 12,
    y: 6,
    code: "F12",
    type: 0,
    status: 0,
    floor: 1,
    price: 90000,
    checkinStatus: 0,
    isInvitation: 0,
    isContract: 0,
    isHold: 0,
    positionId: 1,
    positionName: "Thuong"
  },
  {
    seat: "13",
    rows: 6,
    column: 13,
    y: 6,
    code: "F13",
    type: 0,
    status: 0,
    floor: 1,
    price: 90000,
    checkinStatus: 0,
    isInvitation: 0,
    isContract: 0,
    isHold: 0,
    positionId: 1,
    positionName: "Thuong"
  }
];

const planScreening = {
  id: 1,
  projectDate: "2099-03-20",
  projectTime: "2099-03-20T12:30:00.000Z",
  roomInfo: { name: "Phòng 1" },
  filmInfo: { filmName: "MINIONS & QUÁI VẬT (P)", versionCode: "2D" }
} as unknown as PlanScreeningDetailProps;

const createdOrder = {
  id: ORDER_ID,
  orderTotal: 180000,
  orderDiscount: 0,
  orderStatusId: OrderStatus.PENDING,
  paymentStatusId: 10,
  shippingStatusId: 10,
  paymentMethodSystemName: PaymentType.VNPAY_SPOS,
  createdOnUtc: new Date().toISOString()
};

const renderActions = (
  setSelectedSeats = vi.fn(),
  data: PlanScreeningDetailProps = planScreening
) => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  const ui: ReactNode = (
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>
            <Actions
              data={data}
              planScreenId={1}
              selectedSeats={seats}
              setSelectedSeats={setSelectedSeats}
              cancelMode={false}
              setCancelMode={vi.fn()}
            />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { ...render(ui), setSelectedSeats };
};

const smartPosRadio = () => screen.getByLabelText("SmartPOS") as HTMLInputElement;
/** Nội dung modal antd (portal) chứa đoạn chữ `text`. */
const findModal = async (text: string) =>
  (await screen.findByText(text)).closest(".ant-modal") as HTMLElement;
const queryModal = (text: string) =>
  (screen.queryByText(text)?.closest(".ant-modal") as HTMLElement | null) ?? null;

const startPayment = async (method: "Quét mã QR" | "Thanh toán thẻ" = "Quét mã QR") => {
  await waitFor(() => expect(smartPosRadio()).not.toBeDisabled());
  fireEvent.click(smartPosRadio());
  fireEvent.click(screen.getByRole("button", { name: /in vé/i }));
  const dialog = await findModal("Khách thanh toán trên máy bằng:");
  fireEvent.click(within(dialog).getByRole("radio", { name: new RegExp(method) }));
  const send = within(dialog).getByRole("button", { name: /Gửi sang SmartPOS/ });
  fireEvent.click(send);
  fireEvent.click(send);
};

const paymentDialog = () => findModal("Thanh toán VNPay SmartPOS");

// Luồng thật có polling 1 giây và chờ trạng thái kế tiếp: dài hơn mốc 5 giây mặc định.
describe("Actions · VNPay SmartPOS", { timeout: 20_000 }, () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.socket.vnpay.clear();
    mocks.getCancellationReasons.mockResolvedValue({ data: [], pageCount: 1 });
    mocks.buildTickets.mockResolvedValue([{ ticketCode: "T1", seat: "F12" }]);
    Object.values(mocks.message).forEach((fn) => fn.mockReset());
    mocks.createOrderMutate.mockReset();
    mocks.createQrMutateAsync.mockReset();
    mocks.updateOrderMutateAsync.mockReset().mockResolvedValue(undefined);
    mocks.getByScreens.mockReset().mockResolvedValue([]);
    mocks.markPrinted.mockReset().mockResolvedValue(undefined);
    mocks.modalConfirm.mockReset();
    mocks.getOrderDetail.mockReset().mockResolvedValue({
      order: { ...createdOrder, items: [{ listChairValueF1: "F12,F13" }] },
      film: { filmName: "MINIONS & QUÁI VẬT (P)" },
      room: { name: "Phòng 1" },
      planScreening
    });
    mocks.createOrderMutate.mockImplementation(
      (_body: unknown, options: { onSuccess: (order: unknown) => void }) =>
        options.onSuccess(createdOrder)
    );
    backend = {
      config: availableConfig,
      status: buildStatus("WAITING_DEVICE"),
      createCalls: [],
      statusCalls: 0,
      cancelCalls: 0
    };
    useBackend();
    useSettingPosStore.setState({ posName: "Quầy 3", posShortName: "M3" });
    usePrinterStore.setState({ printers: [], selectedPrinter: "Printer A", loading: false });
    window.api = {
      sendQrOpen: vi.fn(),
      sendQrClose: vi.fn(),
      printTickets: vi.fn().mockResolvedValue(true)
    } as unknown as typeof window.api;
  });

  afterEach(() => {
    localStorage.clear();
  });

  it("backend cũ (404): radio SmartPOS bị khóa, bán vé như hiện tại", async () => {
    server.use(http.get(`${SPOS}/pos-config`, () => new HttpResponse(null, { status: 404 })));
    renderActions();
    await waitFor(() => expect(backend.statusCalls).toBe(0));
    expect(smartPosRadio()).toBeDisabled();
    expect(screen.getByLabelText("Quét VietQR")).not.toBeDisabled();
  });

  it("chưa có khóa VNPay: radio SmartPOS bị khóa, phương thức khác vẫn chọn được", async () => {
    backend.config = {
      ...availableConfig,
      providerReady: false,
      available: false,
      terminal: null,
      unavailableReason: "PROVIDER_NOT_CONFIGURED"
    };
    renderActions();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(smartPosRadio()).toBeDisabled();
    expect(screen.getByLabelText("Quét VietQR")).not.toBeDisabled();
  });

  it("khóa VNPay bị gỡ giữa chừng (503 khi tạo đơn): báo đúng lý do, không báo mất kết nối, không gửi gì", async () => {
    mocks.createOrderMutate.mockImplementationOnce(
      (_body: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError({
          isAxiosError: true,
          response: {
            status: 503,
            data: {
              statusCode: 503,
              code: "SPOS_PROVIDER_NOT_CONFIGURED",
              message: "Hệ thống chưa cấu hình kết nối VNPay SmartPOS."
            }
          }
        })
    );
    renderActions();
    await startPayment("Quét mã QR");
    await waitFor(() =>
      expect(mocks.message.error.mock.calls).toEqual([
        ["Rạp chưa cấu hình kết nối VNPay SmartPOS. Chọn phương thức khác và báo quản trị."]
      ])
    );
    expect(backend.createCalls).toHaveLength(0);
  });

  it("máy dùng chung đang bận khi tạo đơn (409): báo quầy đang dùng, không tạo đơn, không giữ ghế, không báo mất kết nối", async () => {
    mocks.createOrderMutate.mockImplementationOnce(
      (_body: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError({
          isAxiosError: true,
          response: {
            status: 409,
            data: {
              statusCode: 409,
              code: "TERMINAL_BUSY",
              message: "Máy SmartPOS đang được sử dụng tại Quầy 01.",
              details: { terminalCode: "SPOS-01", busyPosShortName: "M1", busyPosName: "Quầy 01" }
            }
          }
        })
    );
    renderActions();
    await startPayment("Quét mã QR");
    await waitFor(() =>
      expect(mocks.message.warning).toHaveBeenCalledWith(
        "Máy SmartPOS đang được sử dụng tại Quầy 01. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác.",
        6
      )
    );
    expect(mocks.message.error).not.toHaveBeenCalled();
    expect(backend.createCalls).toHaveLength(0);
    expect(screen.queryByText(/[Mm]ất kết nối/)).toBeNull();
  });

  it("QR thành công: một đơn SmartPOS, không create-qr, chỉ PAID từ backend mới in vé (một lần)", async () => {
    const { setSelectedSeats } = renderActions();
    await startPayment("Quét mã QR");

    const dialog = await paymentDialog();
    await waitFor(() => expect(backend.createCalls).toHaveLength(1));
    expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
    expect(mocks.createOrderMutate.mock.calls[0][0]).toMatchObject({
      paymentMethodSystemName: PaymentType.VNPAY_SPOS,
      posShortName: "M3",
      listChairValueF1: "F12,F13"
    });
    expect(mocks.createQrMutateAsync).not.toHaveBeenCalled();
    expect(backend.createCalls[0]).toEqual({
      orderId: ORDER_ID,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });
    expect(within(dialog).getByText("Đang gửi yêu cầu thanh toán sang VNPay")).toBeInTheDocument();
    expect(window.api.sendQrOpen).toHaveBeenCalledWith(
      expect.objectContaining({ kind: "smartpos", orderId: ORDER_ID, paymentType: "VNPAY_QRCODE" })
    );

    // Máy báo đang chờ khách: chưa in.
    backend.status = buildStatus("WAITING_PAYMENT");
    emitSocket();
    expect(
      await within(dialog).findByText("Mời khách quét mã QR trên máy SmartPOS")
    ).toBeInTheDocument();
    expect(window.api.printTickets).not.toHaveBeenCalled();

    // PAID: socket trùng + polling cùng lúc → in đúng một lần.
    backend.status = buildStatus("PAID");
    emitSocket();
    emitSocket();
    emitSocket();
    await waitFor(() => expect(mocks.markPrinted).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 1300));
    emitSocket();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(window.api.printTickets).toHaveBeenCalledTimes(1);
    expect(mocks.markPrinted).toHaveBeenCalledTimes(1);
    expect(
      mocks.message.success.mock.calls.filter(([text]) =>
        String(text).startsWith("Thanh toán thành công")
      )
    ).toHaveLength(1);
    expect(setSelectedSeats).toHaveBeenCalledWith([]);
    await waitFor(() => expect(queryModal("Thanh toán VNPay SmartPOS")).toBeNull());
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY) ?? "[]")).toEqual(
      []
    );
  });

  it("Thẻ thành công: gửi đúng hình thức thẻ", async () => {
    backend.status = buildStatus("WAITING_PAYMENT", { paymentType: "VNPAY_SPOS_CARD" });
    renderActions();
    await startPayment("Thanh toán thẻ");
    const dialog = await paymentDialog();
    await waitFor(() => expect(backend.createCalls[0]?.paymentType).toBe("VNPAY_SPOS_CARD"));
    expect(
      await within(dialog).findByText("Mời khách thanh toán thẻ trên máy SmartPOS")
    ).toBeInTheDocument();
    backend.status = buildStatus("PAID", { paymentType: "VNPAY_SPOS_CARD" });
    emitSocket();
    await waitFor(() => expect(window.api.printTickets).toHaveBeenCalledTimes(1));
  });

  it("máy đang bận (409 TERMINAL_BUSY): báo chưa trừ tiền; Gửi lại dùng cùng đơn, không tạo đơn mới", async () => {
    backend.createError = {
      status: 409,
      code: "TERMINAL_BUSY",
      details: { busyPosShortName: "M1", busyPosName: "Quầy 01" }
    };
    renderActions();
    await startPayment();
    expect(await screen.findByText("Máy SmartPOS đang được sử dụng")).toBeInTheDocument();
    expect(screen.getByText(/đang được sử dụng tại Quầy 01/)).toBeInTheDocument();
    expect(screen.getByText(/chưa bị trừ tiền/)).toBeInTheDocument();
    expect(screen.queryByText(/[Mm]ất kết nối/)).toBeNull();
    expect(window.api.printTickets).not.toHaveBeenCalled();

    backend.createError = null;
    backend.status = buildStatus("WAITING_PAYMENT");
    fireEvent.click(screen.getByRole("button", { name: /Gửi lại/ }));
    await paymentDialog();
    await waitFor(() => expect(backend.createCalls).toHaveLength(2));
    expect(backend.createCalls.every((call) => call.orderId === ORDER_ID)).toBe(true);
    expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
  });

  it("gửi yêu cầu thất bại (chưa gán máy): Đóng kết thúc đơn để trả ghế", async () => {
    backend.createError = { status: 404, code: "POS_NOT_MAPPED" };
    renderActions();
    await startPayment();
    expect(await screen.findByText("Quầy chưa được gán máy SmartPOS")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Gửi lại/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    await waitFor(() =>
      expect(mocks.updateOrderMutateAsync).toHaveBeenCalledWith(
        expect.objectContaining({
          id: ORDER_ID,
          dto: expect.objectContaining({ orderStatusId: OrderStatus.FAIL })
        })
      )
    );
  });

  it("thanh toán thất bại: thử lại dùng cùng đơn và cùng hình thức", async () => {
    backend.status = buildStatus("FAILED");
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    expect(await within(dialog).findByText("Thanh toán không thành công")).toBeInTheDocument();
    expect(within(dialog).getByText("Mã lỗi: 51")).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: /Thử lại trên SmartPOS/ }));
    await waitFor(() => expect(backend.createCalls).toHaveLength(2));
    expect(backend.createCalls[1]).toEqual({
      orderId: ORDER_ID,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });
    expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
    expect(window.api.printTickets).not.toHaveBeenCalled();
  });

  it("thử lại khi giao dịch VNPay trước chưa xác định (409 BILL_IN_PROGRESS): giữ màn chờ, không trả ghế, không thu cách khác", async () => {
    backend.status = buildStatus("FAILED");
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    expect(await within(dialog).findByText("Thanh toán không thành công")).toBeInTheDocument();

    // Trong lúc đó backend biết bill trước có thể còn thu tiền: từ chối tạo giao dịch VNPay mới.
    backend.createError = {
      status: 409,
      code: "BILL_IN_PROGRESS",
      details: { billStatus: "UNKNOWN" }
    };
    backend.status = buildStatus("UNKNOWN");
    fireEvent.click(within(dialog).getByRole("button", { name: /Thử lại trên SmartPOS/ }));
    await waitFor(() => expect(backend.createCalls).toHaveLength(2));
    await waitFor(() =>
      expect(mocks.message.warning).toHaveBeenCalledWith(
        "Giao dịch SmartPOS trước chưa có kết quả: không tạo giao dịch mới."
      )
    );
    expect(await within(dialog).findByText("Chưa xác định kết quả thanh toán")).toBeInTheDocument();
    expect(queryModal("Chưa gửi được yêu cầu sang SmartPOS")).toBeNull();
    expect(mocks.updateOrderMutateAsync).not.toHaveBeenCalled();
    expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
    expect(window.api.printTickets).not.toHaveBeenCalled();
  });

  it("đã hủy / hết hạn (yêu cầu kết thúc): chỉ có Đóng, Đóng kết thúc đơn", async () => {
    backend.status = buildStatus("EXPIRED", { requestStatus: "EXPIRED" });
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    expect(await within(dialog).findByText("Yêu cầu thanh toán đã hết hạn")).toBeInTheDocument();
    expect(within(dialog).queryByRole("button", { name: /Thử lại/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: "Đóng" }));
    await waitFor(() => expect(mocks.updateOrderMutateAsync).toHaveBeenCalledTimes(1));
    expect(window.api.printTickets).not.toHaveBeenCalled();
  });

  it("hủy yêu cầu: qua hộp xác nhận, chờ VNPay xác nhận hủy (không trả ghế ngay)", async () => {
    backend.status = buildStatus("PROCESSING");
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    await within(dialog).findByText("VNPay đang xử lý giao dịch");
    fireEvent.click(within(dialog).getByRole("button", { name: /Hủy yêu cầu/ }));
    expect(mocks.modalConfirm).toHaveBeenCalledTimes(1);
    expect(backend.cancelCalls).toBe(0);
    await act(async () => {
      await mocks.modalConfirm.mock.calls[0][0].onOk();
    });
    expect(backend.cancelCalls).toBe(1);
    expect(
      await within(dialog).findByText("Đã gửi yêu cầu hủy — chờ VNPay xác nhận")
    ).toBeInTheDocument();
    expect(within(dialog).getByRole("button", { name: /Đã gửi yêu cầu hủy/ })).toBeDisabled();
    expect(mocks.updateOrderMutateAsync).not.toHaveBeenCalled();
  });

  it("mất mạng: không coi là thất bại, hiện cảnh báo, không cho hủy", async () => {
    backend.status = buildStatus("WAITING_PAYMENT");
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    await within(dialog).findByText("Mời khách quét mã QR trên máy SmartPOS");
    backend.statusNetworkError = true;
    emitSocket();
    expect(
      await within(dialog).findByText("Mất kết nối máy chủ — đang thử kết nối lại")
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Thanh toán không thành công")).toBeNull();
    expect(within(dialog).getByRole("button", { name: /Hủy yêu cầu/ })).toBeDisabled();
    expect(within(dialog).getByTestId("spos-status")).toHaveAttribute("data-tone", "info");
  });

  it("UNKNOWN: không phải thất bại; đóng chạy nền, PAID đến muộn vẫn in đúng một lần", async () => {
    backend.status = buildStatus("UNKNOWN");
    const { setSelectedSeats } = renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    expect(await within(dialog).findByText("Chưa xác định kết quả thanh toán")).toBeInTheDocument();
    expect(within(dialog).getByTestId("spos-status")).toHaveAttribute("data-tone", "warning");
    expect(within(dialog).queryByRole("button", { name: /Thử lại/ })).toBeNull();
    fireEvent.click(within(dialog).getByRole("button", { name: /Đóng, chờ quản lý xử lý/ }));
    await waitFor(() => expect(queryModal("Thanh toán VNPay SmartPOS")).toBeNull());
    expect(setSelectedSeats).toHaveBeenCalledWith([]);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).not.toBeNull();
    expect(screen.getByLabelText("Có giao dịch SmartPOS đang chờ")).toBeInTheDocument();

    // IPN đến muộn: backend xác nhận PAID qua socket + polling.
    backend.status = buildStatus("PAID");
    emitSocket();
    emitSocket();
    await waitFor(() => expect(window.api.printTickets).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 1300));
    expect(window.api.printTickets).toHaveBeenCalledTimes(1);
  });

  it("cần đối soát: hộp cảnh báo, không in vé", async () => {
    backend.status = buildStatus("RECONCILE_REQUIRED");
    renderActions();
    await startPayment();
    expect(await screen.findByText("Cần đối soát — không in vé")).toBeInTheDocument();
    expect(window.api.printTickets).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Đã báo quản lý" }));
    expect(window.api.printTickets).not.toHaveBeenCalled();
  });

  it("máy in lỗi: giữ màn thành công, In lại vé in tiếp; không mất vé chưa in", async () => {
    window.api.printTickets = vi
      .fn()
      .mockRejectedValueOnce(new Error("printer offline"))
      .mockResolvedValue(true);
    backend.status = buildStatus("PAID");
    renderActions();
    await startPayment();
    const dialog = await paymentDialog();
    const reprint = await within(dialog).findByRole("button", { name: /In lại vé/ });
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY) ?? "[]")).toEqual([
      ORDER_ID
    ]);
    fireEvent.click(reprint);
    await waitFor(() => expect(mocks.markPrinted).toHaveBeenCalledTimes(1));
    expect(window.api.printTickets).toHaveBeenCalledTimes(2);
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY) ?? "[]")).toEqual(
      []
    );
  });

  it("khởi động lại Electron: giao dịch đang chờ được mở lại và theo dõi tiếp", async () => {
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({
        orderId: ORDER_ID,
        posShortName: "M3",
        paymentType: "VNPAY_QRCODE",
        startedAt: new Date().toISOString()
      })
    );
    backend.status = buildStatus("WAITING_PAYMENT");
    renderActions();
    const dialog = await paymentDialog();
    expect(
      await within(dialog).findByText("Mời khách quét mã QR trên máy SmartPOS")
    ).toBeInTheDocument();
    expect(await within(dialog).findByText("F12, F13")).toBeInTheDocument();
    expect(mocks.createOrderMutate).not.toHaveBeenCalled();
    expect(backend.createCalls).toHaveLength(0);
    // In vé khi đang có giao dịch: mở lại màn chờ, không tạo đơn mới.
    backend.status = buildStatus("PAID");
    emitSocket();
    await waitFor(() => expect(window.api.printTickets).toHaveBeenCalledTimes(1));
  });

  it("đơn đã báo thanh toán ở lần chạy trước không in lại tự động", async () => {
    localStorage.setItem(VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY, JSON.stringify([ORDER_ID]));
    localStorage.setItem(
      VNPAY_SPOS_PENDING_STORAGE_KEY,
      JSON.stringify({
        orderId: ORDER_ID,
        posShortName: "M3",
        paymentType: "VNPAY_QRCODE",
        startedAt: new Date().toISOString()
      })
    );
    backend.status = buildStatus("PAID");
    renderActions();
    const dialog = await paymentDialog();
    await within(dialog).findByText("Thanh toán thành công");
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(window.api.printTickets).not.toHaveBeenCalled();
  });

  it("tạo đơn bị timeout: tìm lại đơn SmartPOS vừa tạo, không tạo đơn thứ hai", async () => {
    mocks.createOrderMutate.mockImplementation(
      (_body: unknown, options: { onError: (error: unknown) => void }) =>
        options.onError(new AxiosError("timeout", "ECONNABORTED"))
    );
    mocks.getByScreens.mockResolvedValue([
      {
        ...createdOrder,
        posShortName: "M3",
        items: [{ listChairValueF1: "F12,F13" }]
      }
    ]);
    backend.status = buildStatus("WAITING_DEVICE");
    renderActions();
    await startPayment();
    await paymentDialog();
    await waitFor(() => expect(backend.createCalls).toHaveLength(1));
    expect(backend.createCalls[0].orderId).toBe(ORDER_ID);
    expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
    expect(mocks.message.warning).toHaveBeenCalledWith(
      expect.stringContaining(`Đã tìm thấy đơn #${ORDER_ID}`)
    );
  });

  it.each([
    ["Liên hoan phim", "FESTIVAL", "Quét mã QR", "VNPAY_QRCODE"],
    ["Liên hoan phim", "FESTIVAL", "Thanh toán thẻ", "VNPAY_SPOS_CARD"],
    ["thường", "SHOWING", "Quét mã QR", "VNPAY_QRCODE"],
    ["thường", "SHOWING", "Thanh toán thẻ", "VNPAY_SPOS_CARD"]
  ] as const)(
    "suất %s (%s) · %s: một đơn, đúng hình thức, số tiền hiển thị bằng giá vé",
    async (_label, statusCode, method, expectedPaymentType) => {
      renderActions(vi.fn(), {
        ...planScreening,
        filmInfo: { ...planScreening.filmInfo, statusCode }
      });
      await startPayment(method);

      const dialog = await paymentDialog();
      await waitFor(() => expect(backend.createCalls).toHaveLength(1));
      expect(mocks.createOrderMutate).toHaveBeenCalledTimes(1);
      expect(backend.createCalls[0]).toMatchObject({
        orderId: ORDER_ID,
        paymentType: expectedPaymentType
      });
      expect(dialog.textContent?.replace(/\s/g, "")).toContain("180.000");
      const actualBody = mocks.createOrderMutate.mock.calls[0][0];
      expect(actualBody).toMatchObject({ paymentMethodSystemName: PaymentType.VNPAY_SPOS });
      if (statusCode !== "FESTIVAL") return;
      for (const key of [
        "discountGroups",
        "discountId",
        "voucherCode",
        "expectedU22Price",
        "pointCard",
        "pointReward",
        "paperVouchers"
      ]) {
        expect(actualBody).not.toHaveProperty(key);
      }
    }
  );

  it("đơn tổng 0đ: radio SmartPOS bị khóa", async () => {
    const freeSeats = seats.map((seat) => ({ ...seat, price: 0 }));
    const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
    render(
      <QueryClientProvider client={queryClient}>
        <App>
          <MemoryRouter>
            <Actions
              data={planScreening}
              planScreenId={1}
              selectedSeats={freeSeats}
              setSelectedSeats={vi.fn()}
              cancelMode={false}
              setCancelMode={vi.fn()}
            />
          </MemoryRouter>
        </App>
      </QueryClientProvider>
    );
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(smartPosRadio()).toBeDisabled();
  });
});
