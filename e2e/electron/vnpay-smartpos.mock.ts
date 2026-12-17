/**
 * Backend giả CHỈ dùng trong tiến trình Playwright (không mở cổng mạng, không chạy trong app): Electron
 * thật gọi `http://127.0.0.1:4599` và mọi request bị `page.route` chặn, trả dữ liệu từ đây. Socket.IO được
 * giả lập bằng `page.routeWebSocket` (giao thức Engine.IO v4 tối thiểu, namespace `/socket`). Không gọi
 * VNPay, không ghi DB nào.
 */
import type { Page, Route, WebSocketRoute } from "@playwright/test";

export const MOCK_BASE = "http://127.0.0.1:4599";
export const SCREENING_ID = 9501;
export const ORDER_ID = 412345;
export const POS = "M3";

type Json = Record<string, unknown> | unknown[] | null;

export type PaymentState =
  | "WAITING_DEVICE"
  | "WAITING_PAYMENT"
  | "PROCESSING"
  | "CANCEL_REQUESTED"
  | "UNKNOWN"
  | "PAID"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED"
  | "RECONCILE_REQUIRED"
  | "ORDER_CLOSED"
  | "NOT_REQUESTED";

export type PaymentType = "VNPAY_QRCODE" | "VNPAY_SPOS_CARD";

const iso = (offsetMs = 0) => new Date(Date.now() + offsetMs).toISOString();

const seat = (row: string, rowIndex: number, column: number, overrides: Json = {}) => ({
  seat: String(rowIndex * 100 + column),
  rows: rowIndex + 1,
  column,
  y: rowIndex + 1,
  code: `${row}${column}`,
  type: rowIndex >= 4 && rowIndex <= 9 && column >= 5 && column <= 20 ? 1 : 0,
  // A1–A2, B1–B2 đã có vé (B1–B2 thuộc đơn chờ thanh toán ở test sơ đồ ghế).
  status: rowIndex <= 1 && column <= 2 ? 1 : 0,
  floor: 1,
  price: rowIndex >= 4 && rowIndex <= 9 && column >= 5 && column <= 20 ? 90000 : 75000,
  checkinStatus: 0,
  isInvitation: 0,
  isContract: 0,
  isHold: 0,
  positionId: rowIndex >= 4 && rowIndex <= 9 && column >= 5 && column <= 20 ? 2 : 1,
  positionName: rowIndex >= 4 && rowIndex <= 9 && column >= 5 && column <= 20 ? "VIP" : "Thường",
  ...(overrides as object)
});

const ROWS = "ABCDEFGHIJKLM".split("");
const listSeats = ROWS.map((row, rowIndex) =>
  Array.from({ length: 24 }, (_, index) => seat(row, rowIndex, index + 1))
);

const projectDate = new Date(Date.now() + 86_400_000).toISOString().slice(0, 10);

export const planScreening = {
  id: SCREENING_ID,
  planCinemaId: 1,
  projectDate,
  projectTime: `${projectDate}T12:30:00.000Z`,
  filmId: 1,
  roomId: 1,
  daypartId: 1,
  deleted: false,
  noOnlineChairF1: "",
  noOnlineChairF2: "",
  noOnlineChairF3: "",
  isSelling: 1,
  isOnlineSelling: 1,
  priceOfPosition1: "75000",
  priceOfPosition2: "90000",
  priceOfPosition3: "0",
  priceOfPosition4: "0",
  createdOnUtc: iso(),
  createdUser: "e2e",
  updatedOnUtc: iso(),
  updatedUser: "e2e",
  roomInfo: {
    id: 1,
    name: "Phòng 1",
    wideSizeF1: 24,
    deepSizeF1: 13,
    wideSizeF2: 0,
    deepSizeF2: 0,
    wideSizeF3: 0,
    deepSizeF3: 0,
    ruleOrder: "",
    noBreak: false,
    numberOfFloor: 1,
    pictureId: 1,
    deleted: false,
    subjectToAcl: false,
    limitedToStores: false,
    orderNo: 1,
    floor: "1"
  },
  filmInfo: {
    id: 1,
    filmNameEn: "MINIONS",
    filmName: "MINIONS & QUÁI VẬT (P)",
    countryId: 1,
    duration: 100,
    versionCode: "2D",
    statusCode: "SHOWING",
    languageCode: "vi",
    ageAbove: 0,
    imageUrl: "",
    sellOnline: true,
    published: true,
    deleted: false
  },
  orders: [],
  listSeats
};

export const permissions = [
  "showtimes",
  "settings_pos",
  "settings_printer",
  "settings_endpoint",
  "settings_interface",
  "order_history",
  "smartpos_terminals",
  "plan_screening"
].map((permissionKey) => ({
  permissionKey,
  actions: {
    access: true,
    view: true,
    list: true,
    create: true,
    update: true,
    print: true,
    configure: true
  }
}));

export interface MockState {
  /** `null` = backend cũ (404). */
  posConfig: Json;
  status: Json;
  createError: { status: number; code: string; details?: unknown } | null;
  /** Lỗi mạng cho `GET .../status` (mất kết nối). */
  statusNetworkError: boolean;
  orderCreateDelayMs: number;
  orderCreateNetworkError: boolean;
  /** Backend từ chối tạo đơn SmartPOS (vd. 409 TERMINAL_BUSY: máy dùng chung đang thanh toán ở quầy khác). */
  orderCreateError: { status: number; code: string; message: string; details?: unknown } | null;
  calls: { method: string; path: string; body?: unknown; at: number }[];
  createdOrders: number;
  terminals: Json | "forbidden";
  /** `GET terminals/counters`: quầy có thể gán (tên, máy đang dùng). */
  counters: Json;
  printedOnUtc: string | null;
  order: Record<string, unknown> | null;
  screeningOrders: unknown[];
  /** Ghế đang chọn theo máy POS (`selecting-chairs`). */
  selecting: Map<string, Set<string>>;
  printCalls: number;
  /** Đơn hiện tại (mã đơn, hình thức thu ngân chọn). E2E dùng `ORDER_ID` cố định. */
  orderId: number;
  paymentType: PaymentType;
  /**
   * Chế độ thử tay (`vnpay-smartpos.sandbox.spec.ts`): mỗi đơn mới một mã, gửi yêu cầu thì về
   * "chờ máy nhận". `null` = E2E (giữ nguyên dữ liệu do kịch bản đặt).
   */
  nextOrderId: number | null;
}

export const availableConfig = (
  supported: PaymentType[] = ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"]
) => ({
  // Backend luôn trả true (SmartPOS không có công tắc); POS không đọc trường này.
  featureEnabled: true,
  providerReady: true,
  available: true,
  posShortName: POS,
  terminal: {
    terminalCode: "SPOS-Q3",
    terminalName: "SmartPOS debug VNPay Quầy 3",
    enabled: true,
    supportedPaymentTypes: supported
  },
  unavailableReason: null,
  pollIntervalSeconds: 2,
  serverTime: iso()
});

export const buildStatus = (
  paymentState: PaymentState,
  {
    paymentType = "VNPAY_QRCODE" as PaymentType,
    requestStatus = "ACTIVE",
    amount = 180000,
    startedAgoMs = 42_000,
    orderId = ORDER_ID
  }: {
    orderId?: number;
    paymentType?: PaymentType;
    requestStatus?: "ACTIVE" | "COMPLETED" | "CANCELLED" | "EXPIRED";
    amount?: number;
    startedAgoMs?: number;
  } = {}
) => {
  const paid = paymentState === "PAID";
  // Server-to-Server: the bill exists as soon as the backend sends merchantorder; WAITING_DEVICE = VNPay has not
  // accepted it yet (no paymentRequestId), every later state = VNPay accepted it.
  const withBill = paymentState !== "NOT_REQUESTED";
  const providerAccepted = withBill && paymentState !== "WAITING_DEVICE";
  return {
    orderId,
    orderStatusId: paid ? 30 : paymentState === "ORDER_CLOSED" ? 60 : 10,
    paymentStatusId: paid ? 30 : 10,
    isPaid: paid,
    paymentState,
    reconcileRequired: paymentState === "RECONCILE_REQUIRED",
    request: {
      requestId: "req-e2e",
      terminalCode: "SPOS-Q3",
      terminalName: "SmartPOS debug VNPay Quầy 3",
      posShortName: POS,
      requestStatus,
      paymentType,
      createdAt: iso(-startedAgoMs),
      expiresAt: iso(14 * 60_000)
    },
    bill: withBill
      ? {
          billNumber: `SP${orderId}K7Q2`,
          providerBillRef: providerAccepted ? "SPOS1335" : null,
          providerAccepted,
          orderId,
          paymentType,
          terminalCode: "SPOS-Q3",
          amount,
          currency: "VND",
          merchantId: "NCC0145",
          terminalId: "SQ0003",
          billStatus: paid ? "PAID" : paymentState === "PROCESSING" ? "PROCESSING" : "PENDING",
          isFinal: paid,
          providerConfirmed: paid,
          orderStatusId: paid ? 30 : 10,
          paymentStatusId: paid ? 30 : 10,
          failureSource: paymentState === "FAILED" ? "PROVIDER_IPN" : null,
          failureCode: paymentState === "FAILED" ? "51" : null,
          failureReason:
            paymentState === "FAILED" ? "Ngân hàng từ chối giao dịch: Không đủ số dư." : null,
          transactionId: paid || paymentState === "RECONCILE_REQUIRED" ? "14523987" : null,
          reconcileStatus: paymentState === "RECONCILE_REQUIRED" ? "REQUIRED" : "NONE",
          reconcileReason: paymentState === "RECONCILE_REQUIRED" ? "PAID_AFTER_ORDER_CLOSED" : null,
          expiresAt: iso(14 * 60_000),
          createdAt: iso(-startedAgoMs),
          updatedAt: iso(),
          serverTime: iso()
        }
      : null,
    serverTime: iso()
  };
};

export const createMockState = (): MockState => ({
  posConfig: availableConfig(),
  status: buildStatus("WAITING_DEVICE"),
  createError: null,
  statusNetworkError: false,
  orderCreateDelayMs: 0,
  orderCreateNetworkError: false,
  orderCreateError: null,
  calls: [],
  createdOrders: 0,
  terminals: "forbidden",
  counters: [],
  printedOnUtc: null,
  order: null,
  screeningOrders: [],
  selecting: new Map(),
  printCalls: 0,
  orderId: ORDER_ID,
  paymentType: "VNPAY_QRCODE",
  nextOrderId: null
});

const orderResponse = (state: MockState, body: Record<string, unknown>) => ({
  id: state.orderId,
  orderGuid: "e2e",
  storeId: 1,
  customerId: 0,
  memberCardCode: "",
  planScreenId: SCREENING_ID,
  floorNo: 1,
  paymentMethodSystemName: body.paymentMethodSystemName,
  posName: body.posName,
  posShortName: body.posShortName,
  listChairIndexF1: body.listChairIndexF1,
  listChairValueF1: body.listChairValueF1,
  userId: 1,
  orderStatusId: 10,
  paymentStatusId: 10,
  shippingStatusId: 10,
  orderTotal: 180000,
  orderDiscount: 0,
  voucherCode: null,
  createdOnUtc: iso(),
  printedOnUtc: state.printedOnUtc,
  barCode: String(state.orderId),
  items: [
    {
      orderId: state.orderId,
      planScreenId: SCREENING_ID,
      positionId: 2,
      quantity: 2,
      listChairIndexF1: body.listChairIndexF1,
      listChairIndexF2: "",
      listChairIndexF3: "",
      listChairValueF1: body.listChairValueF1,
      listChairValueF2: "",
      listChairValueF3: "",
      unitPriceInclTax: 90000,
      priceInclTax: 180000
    }
  ]
});

const fulfill = (route: Route, status: number, body: Json) =>
  route.fulfill({
    status,
    contentType: "application/json",
    body: JSON.stringify(body)
  });

/** Chặn mọi HTTP của renderer: backend giả cho `MOCK_BASE`, chặn hẳn mọi địa chỉ khác. */
export const installMockBackend = async (page: Page, state: MockState, unknown: string[]) => {
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== MOCK_BASE) {
      if (/^https?:$/.test(url.protocol)) return route.abort();
      return route.continue();
    }
    const method = request.method();
    const path = url.pathname;
    let body: unknown;
    try {
      body = request.postDataJSON();
    } catch {
      body = undefined;
    }
    state.calls.push({ method, path, body, at: Date.now() });
    const spos = "/api/pos/vnpay/spos";

    if (path === `${spos}/pos-config`) {
      return state.posConfig
        ? fulfill(route, 200, { ...(state.posConfig as object), serverTime: iso() })
        : fulfill(route, 404, { statusCode: 404, message: "Cannot GET" });
    }
    if (path === `${spos}/payment-requests` && method === "POST") {
      if (state.createError) {
        const { status, code, details } = state.createError;
        return fulfill(route, status, { statusCode: status, code, message: code, details });
      }
      const requested = (body as { paymentType?: PaymentType } | undefined)?.paymentType;
      if (requested) state.paymentType = requested;
      if (state.nextOrderId !== null) {
        state.status = buildStatus("WAITING_DEVICE", {
          orderId: state.orderId,
          paymentType: state.paymentType,
          startedAgoMs: 0
        });
      }
      return fulfill(route, 201, state.status);
    }
    if (path.startsWith(`${spos}/orders/`) && path.endsWith("/status")) {
      if (state.statusNetworkError) return route.abort("connectionrefused");
      return fulfill(route, 200, state.status);
    }
    if (path.endsWith("/cancel-payment") && method === "POST") {
      state.status = buildStatus("CANCEL_REQUESTED", {
        orderId: state.orderId,
        paymentType: state.paymentType
      });
      return fulfill(route, 200, state.status);
    }
    if (path === `${spos}/terminals/counters` && method === "GET") {
      return state.terminals === "forbidden"
        ? fulfill(route, 403, { statusCode: 403, message: "Forbidden" })
        : fulfill(route, 200, state.counters);
    }
    if (
      path.startsWith(`${spos}/terminals/`) &&
      method === "PUT" &&
      Array.isArray(state.terminals)
    ) {
      const terminalCode = decodeURIComponent(path.split("/").pop() ?? "");
      const saved = { ...(body as object), terminalCode, updatedAt: iso() };
      state.terminals = state.terminals.map((item) =>
        (item as { terminalCode: string }).terminalCode === terminalCode
          ? { ...(item as object), ...saved }
          : item
      );
      return fulfill(route, 200, saved);
    }
    if (path === `${spos}/terminals`) {
      return state.terminals === "forbidden"
        ? fulfill(route, 403, { statusCode: 403, message: "Forbidden" })
        : fulfill(route, 200, state.terminals);
    }

    if (path === "/api/pos/order" && method === "POST" && state.orderCreateError) {
      const { status, ...error } = state.orderCreateError;
      return fulfill(route, status, { statusCode: status, ...error });
    }
    if (path === "/api/pos/order" && method === "POST") {
      state.createdOrders += 1;
      if (state.nextOrderId !== null) {
        state.orderId = state.nextOrderId;
        state.nextOrderId += 1;
        state.printedOnUtc = null;
        state.status = buildStatus("NOT_REQUESTED", { orderId: state.orderId });
      }
      if (state.orderCreateDelayMs) {
        await new Promise((resolve) => setTimeout(resolve, state.orderCreateDelayMs));
      }
      state.order = orderResponse(state, body as Record<string, unknown>);
      if (state.orderCreateNetworkError) return route.abort("timedout");
      return fulfill(route, 200, state.order);
    }
    if (/^\/api\/pos\/order\/\d+\/status$/.test(path) && method === "PUT") {
      if (state.order) state.order.orderStatusId = 60;
      return fulfill(route, 200, { ok: true });
    }
    if (/^\/api\/pos\/order\/\d+$/.test(path) && method === "GET") {
      const order =
        state.order ??
        orderResponse(state, { listChairValueF1: "F12,F13", listChairIndexF1: "512,513" });
      const paid = (state.status as { paymentState?: string })?.paymentState === "PAID";
      return fulfill(route, 200, {
        order: {
          ...order,
          orderStatusId: paid ? 30 : order.orderStatusId,
          paymentStatusId: paid ? 30 : order.paymentStatusId,
          printedOnUtc: state.printedOnUtc
        },
        planScreening,
        film: planScreening.filmInfo,
        room: planScreening.roomInfo,
        planDetails: [],
        paperVoucher: null
      });
    }
    if (path.startsWith("/api/pos/order/get-by-screens/")) {
      return fulfill(route, 200, state.screeningOrders);
    }
    if (path === "/api/pos/order/print" && method === "PATCH") {
      state.printCalls += 1;
      state.printedOnUtc = iso();
      return fulfill(route, 200, { ok: true });
    }
    if (path === `/api/pos/plan-screenings/${SCREENING_ID}`)
      return fulfill(route, 200, planScreening);
    if (path.startsWith("/api/pos/seat/selecting-chairs/")) {
      if (method === "GET") {
        return fulfill(
          route,
          200,
          [...state.selecting.entries()].map(([posName, indexes]) => ({
            planScreenId: SCREENING_ID,
            posName,
            selectingChairIndexF1: [...indexes].join(",")
          }))
        );
      }
      const dto = body as { posName: string; selectingChairIndexF1?: string };
      const indexes = state.selecting.get(dto.posName) ?? new Set<string>();
      const changed = (dto.selectingChairIndexF1 || "").split(",").filter(Boolean);
      changed.forEach((index) =>
        path.endsWith("/add") ? indexes.add(index) : indexes.delete(index)
      );
      state.selecting.set(dto.posName, indexes);
      return fulfill(route, 200, { ok: true });
    }
    if (path === "/api/pos/permissions/staff") {
      return fulfill(route, 200, { userId: 1, permissions });
    }
    if (/^\/api\/pos\/staff\/\d+$/.test(path)) {
      return fulfill(route, 200, { id: 1, fullname: "Thu ngân E2E", username: "e2e" });
    }
    if (path.startsWith("/api/pos/position")) {
      return fulfill(route, 200, {
        data: [
          { id: 1, name: "Thường", color: "#b9dcea", code: "THUONG" },
          { id: 2, name: "VIP", color: "#fcd116", code: "VIP" }
        ],
        total: 2,
        pageCount: 1
      });
    }
    if (path.startsWith("/api/pos/discount")) {
      return fulfill(route, 200, { data: [], total: 0, pageCount: 1 });
    }
    if (path.startsWith("/api/pos/order/cancel-reason")) {
      return fulfill(route, 200, { data: [], total: 0, pageCount: 1 });
    }
    if (path.includes("seat-icon-configs/effective")) return fulfill(route, 200, null);
    unknown.push(`${method} ${path}`);
    return fulfill(route, 404, { statusCode: 404, message: "e2e mock: not found" });
  });
};

/** Giả lập Socket.IO (Engine.IO v4) để phát `vnpaySposPaymentUpdated`; không có server thật. */
export class FakeSocketIo {
  private sockets = new Set<WebSocketRoute>();
  /** Mất kết nối: từ chối kết nối mới cho tới khi tắt. */
  offline = false;

  async install(page: Page) {
    await page.routeWebSocket(/socket\.io/, (ws) => {
      if (this.offline) {
        void ws.close();
        return;
      }
      this.sockets.add(ws);
      ws.send(
        `0${JSON.stringify({
          sid: `e2e-${Date.now()}`,
          upgrades: [],
          pingInterval: 300000,
          pingTimeout: 300000,
          maxPayload: 1000000
        })}`
      );
      ws.onMessage((message) => {
        const text = String(message);
        if (text === "2") ws.send("3");
        if (text.startsWith("40")) {
          const namespace = text.match(/^40(\/[^,]*)?,?/)?.[1];
          ws.send(`40${namespace ? `${namespace},` : ""}${JSON.stringify({ sid: "e2e-ns" })}`);
        }
      });
      ws.onClose(() => this.sockets.delete(ws));
    });
  }

  get connected() {
    return this.sockets.size;
  }

  emit(event: string, payload: unknown) {
    for (const ws of this.sockets) ws.send(`42/socket,${JSON.stringify([event, payload])}`);
  }

  emitPaymentUpdated(billStatus: string | null = null, orderId = ORDER_ID) {
    this.emit("vnpaySposPaymentUpdated", {
      orderId,
      requestId: "req-e2e",
      terminalCode: "SPOS-Q3",
      posShortName: POS,
      requestStatus: "ACTIVE",
      billNumber: `SP${orderId}K7Q2`,
      billStatus,
      changedAt: iso()
    });
  }

  /** Mất kết nối socket (máy chủ đóng). */
  dropAll() {
    for (const ws of this.sockets) void ws.close();
    this.sockets.clear();
  }
}
