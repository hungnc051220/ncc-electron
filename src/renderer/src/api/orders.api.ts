import { api } from "@renderer/api/client";
import type { InvoiceRequestDto } from "@renderer/api/invoice.api";
import {
  ApiResponse,
  OrderDetailProps,
  OrderResponseProps,
  PaperVoucherOrderQuote,
  PaperVoucherRedemptionLine,
  PaperVoucherRequestStatus,
  PaymentStatus,
  QrCodeResponseProps,
  RefundStatus
} from "@shared/types";
import queryString from "query-string";

/**
 * Request khóa/nhả/đọc ghế đang chọn không được treo vô hạn: một request treo giữ cờ đang đồng bộ của sơ đồ ghế
 * và chặn mọi lần thử nhả lại. Quá hạn thì axios hủy request và luồng thử lại xử lý như lỗi mạng.
 */
export const SELECTING_CHAIRS_REQUEST_TIMEOUT_MS = 15_000;

export interface OrdersQuery {
  current?: number;
  pageSize?: number;
  isOnline?: boolean;
  searchText?: string;
  barCode?: string;
  id?: string;
  phoneNumber?: string;
  email?: string;
  fromDate?: string;
  toDate?: string;
  isInvitation?: boolean;
  orderStatusId?: number;
  refundStatusId?: RefundStatus;
  isRefund?: boolean;
  projectDate?: string;
}

export type PrintOnlineSortField =
  | "orderId"
  | "barCode"
  | "printedOnUtc"
  | "customerName"
  | "customerPhone"
  | "filmName"
  | "projectTime"
  | "roomName"
  | "ticketCount";

export type PrintOnlineStatus = "printed" | "unprinted";

/** Kênh bán của màn Danh sách in vé: đơn mua online hoặc đơn bán offline (quầy, kiosk). */
export type PrintOrderChannel = "online" | "offline";

/**
 * Query `GET /api/pos/order/print-online`: lọc, sắp xếp, phân trang phía server.
 * Tab offline không gửi `projectDate` để tìm trên mọi ngày chiếu.
 */
export interface PrintOnlineOrdersQuery {
  channel: PrintOrderChannel;
  projectDate?: string;
  keyword?: string;
  filmIds?: number[];
  roomIds?: number[];
  printStatus?: PrintOnlineStatus;
  sortField?: PrintOnlineSortField;
  sortOrder?: "asc" | "desc";
  current: number;
  pageSize: number;
}

/** Dòng rút gọn của màn Danh sách in vé; chi tiết đơn tải riêng khi xem/in. */
export interface PrintOnlineOrderRow {
  orderId: number;
  barCode: string;
  customerName: string;
  customerPhone: string;
  printedOnUtc: string | null;
  isPrinted: boolean;
  filmId: number | null;
  filmName: string;
  roomId: number | null;
  roomName: string;
  projectDate: string | null;
  projectTime: string | null;
  ticketCount: number;
  seats: string;
}

export interface PrintOnlineFacet {
  id: number;
  name: string;
  count: number;
}

export interface PrintOnlineOrdersResponse extends ApiResponse<PrintOnlineOrderRow> {
  facets: { films: PrintOnlineFacet[]; rooms: PrintOnlineFacet[] };
  summary: { totalOrders: number; printedOrders: number; totalTickets: number };
}

export interface OrderDto {
  planScreenId: number;
  floorNo: number;
  paymentMethodSystemName: string;
  posName: string;
  posShortName: string;
  listChairIndexF1?: string;
  listChairValueF1?: string;
  listChairIndexF2?: string;
  listChairValueF2?: string;
  listChairIndexF3?: string;
  listChairValueF3?: string;
  isInvitation?: boolean;
  discountId?: number;
  action?: string;
  memberCardCode?: string;
  discountGroups?: DiscountGroup[];
  voucherCode?: string;
  pointCard?: number;
  pointReward?: number;
  note?: string;
  customerId?: number;
  hasManualInvoice?: boolean;
  /** Thông tin người mua khi khách lấy hóa đơn; backend từ chối (400, chưa tạo đơn) nếu chưa hợp lệ. */
  invoiceRequest?: InvoiceRequestDto;
  /**
   * Giá U22 (đ) thu ngân đã thấy trong `VipCardDialog` (`validateVoucher` → `u22Price`). Bắt buộc khi
   * `voucherCode = "U22Ticket"`: backend trả 400 `U22_PRICE_CONFIRMATION_REQUIRED` nếu thiếu, 409
   * `U22_PRICE_CHANGED` (kèm `details.u22Price`) nếu giá đã đổi, và không tạo đơn.
   */
  expectedU22Price?: number;
  /**
   * Tổng giá ghế trước giảm thu ngân đang thấy (sơ đồ ghế). Backend so với giá hiện tại của suất: lệch
   * (suất vừa được định giá lại) → 409 `PRICE_CHANGED` kèm `expectedTicketAmount`, `currentTicketAmount`,
   * không tạo đơn. Không gửi với đơn voucher giấy (đã có báo giá riêng).
   */
  expectedTicketAmount?: number;
  /**
   * Voucher giấy (một nguồn thanh toán, không phải giảm giá): gửi kèm 3 field xác nhận báo giá bên
   * dưới; `paymentMethodSystemName` phải thuộc `allowedPaymentMethods` của báo giá.
   */
  paperVouchers?: PaperVoucherRedemptionLine[];
  /** UUID v4 của một lần bán; giữ nguyên khi gửi lại (lỗi mạng/5xx, báo giá đổi). */
  paperVoucherRequestId?: string;
  paperVoucherQuoteHash?: string;
  /** `remainingPayable` của báo giá thu ngân đã xác nhận. */
  expectedRemainingPayable?: number;
}

/** Body `POST /api/pos/order/quote`: cùng body tạo đơn kèm các dòng voucher giấy. */
export type OrderQuoteDto = Omit<
  OrderDto,
  | "action"
  | "paperVouchers"
  | "paperVoucherRequestId"
  | "paperVoucherQuoteHash"
  | "expectedRemainingPayable"
> & {
  paperVouchers: PaperVoucherRedemptionLine[];
};

export interface DiscountGroup {
  discountId: number;
  chairIndices: string[];
}

export interface CancelOrderDto {
  planScreenId: number;
  orderIds?: number[];
  listChairIndexF1?: string[];
  listChairIndexF2?: string[];
  listChairIndexF3?: string[];
  cancelReasonId: number;
  notes?: string;
  isRefund?: boolean;
  cancelReasonMsg?: string;
  /**
   * O-8: trạng thái đơn lúc thu ngân BẮT ĐẦU hủy (chọn đơn), không phải trạng thái tải lại trước khi gửi.
   * Đơn voucher giấy chỉ bị hủy nếu vẫn ở trạng thái này, không thì 409. Chỉ dùng khi `orderIds` có đúng một đơn.
   */
  expectedOrderStatusId?: number;
}

export interface CreateQrOrderDto {
  orderId: number;
  paymentMethod: string;
  shortName: string;
}

export interface OrderCreateQrDto {
  orderId: number;
  paymentMethod: string;
  shortName: string;
}

export interface OrderUpdateStatusDto {
  orderStatusId: number;
  shippingStatusId: number;
  paymentStatusId: number;
  planScreenId?: number;
}

export interface OrderCancelReserveDto {
  listChairIndexF1: string[];
  listChairIndexF2: string[];
  listChairIndexF3: string[];
  orderIds: number[];
}

export interface ValidateVoucherDto {
  customerId: number;
  planScreenId: number;
  listChairIndexF1?: string;
  listChairValueF1?: string;
  listChairIndexF2?: string;
  listChairValueF2?: string;
  listChairIndexF3?: string;
  listChairValueF3?: string;
  voucherCode: string;
  memberCardCode: string;
}

export interface ValidateVoucherResponse {
  isValid: boolean;
  discountAmount: number;
  reason?: string;
  /** U22Ticket: giá U22 cuối cùng của vé (giá U22 theo ngày + phụ thu 3D, phim dài của suất). Backend cũ không trả. */
  u22Price?: number;
  /** U22Ticket, `reason = "holiday"`: tên ngày lễ. */
  holidayName?: string | null;
}

export interface OrderRefundDto {
  id: number;
  refundedAmount: number;
}

export interface OrderRefundQuery {
  id: number;
  RefundStatusId: RefundStatus;
}

export interface CheckTransactionDto {
  orderId: number;
}

export interface CheckTransactionResponse {
  code?: string;
  message?: string;
}

export interface ExportETicketDto {
  orderId: number;
}

export interface OrderPrintedQuery {
  orderId: number;
  posShortName?: string;
}

export interface SelectingChairsDto {
  planScreenId: number;
  posName: string;
  selectingChairIndexF1?: string;
  selectingChairIndexF2?: string;
  selectingChairIndexF3?: string;
}

export interface SelectingChairSnapshot {
  planScreenId: number;
  posName: string;
  selectingChairIndexF1?: string;
  selectingChairIndexF2?: string;
  selectingChairIndexF3?: string;
}

export interface SwapSeatsDto {
  orderId: number;
  planScreenId: number;
  newListChairIndexF1: string;
  newListChairIndexF2: string;
  newListChairIndexF3: string;
  newListChairValueF1: string;
  newListChairValueF2: string;
  newListChairValueF3: string;
}

export const ordersApi = {
  getAll: async (params: OrdersQuery): Promise<ApiResponse<OrderDetailProps>> => {
    const {
      current,
      pageSize,
      searchText,
      isOnline,
      barCode,
      id,
      phoneNumber,
      email,
      fromDate,
      toDate,
      isInvitation,
      orderStatusId,
      isRefund,
      projectDate
    } = params;

    const filter: Record<string, unknown> = {};

    filter.deleted = false;

    if (id) {
      filter.id = id;
    }

    if (phoneNumber) {
      filter.customerPhone = phoneNumber;
    }

    if (email) {
      filter.customerEmail = email;
    }

    if (isOnline !== undefined) {
      filter.isOnline = isOnline;
      filter.isInvitation = false;
      filter.isContract = false;
    }

    if (isRefund) {
      filter.refundStatusId = { ne: null };
    }

    if (barCode) {
      filter.barCode = barCode;
    }

    if (searchText) {
      filter.keyword = searchText;
    }

    if (fromDate && toDate) {
      filter.createdOnUtc = { between: [fromDate, toDate] };
    }

    if (projectDate) {
      filter.projectDate = { startDate: projectDate, endDate: projectDate };
    }

    if (isInvitation !== undefined) {
      filter.isInvitation = isInvitation;
    }

    if (orderStatusId) {
      filter.orderStatusId = orderStatusId;
    }

    filter.paymentStatusId = { ne: PaymentStatus.AUTHORIZED };

    const queryObject: Record<string, unknown> = {
      current,
      pageSize
    };

    if (Object.keys(filter).length > 0) {
      queryObject.filter = JSON.stringify(filter);
    }

    const query = queryString.stringify(queryObject, {
      skipEmptyString: true,
      skipNull: true
    });

    const res = await api.get(`/api/pos/order?${query}`);

    return res.data;
  },
  getPrintOnline: async (params: PrintOnlineOrdersQuery): Promise<PrintOnlineOrdersResponse> => {
    const query = queryString.stringify(
      {
        ...params,
        keyword: params.keyword?.trim(),
        filmIds: params.filmIds?.length ? params.filmIds.join(",") : undefined,
        roomIds: params.roomIds?.length ? params.roomIds.join(",") : undefined
      },
      { skipEmptyString: true, skipNull: true }
    );

    const res = await api.get(`/api/pos/order/print-online?${query}`);
    return res.data;
  },
  getDetail: async (id: number): Promise<OrderDetailProps> => {
    const res = await api.get(`/api/pos/order/${id}`);
    return res.data;
  },
  getByScreens: async (id: number): Promise<OrderResponseProps[]> => {
    const res = await api.get(`/api/pos/order/get-by-screens/${id}`);
    return res.data;
  },
  createQr: async (dto: CreateQrOrderDto): Promise<QrCodeResponseProps> => {
    const res = await api.post("/api/pos/order/create-qr", dto);
    return res.data;
  },
  checkTransaction: async (dto: CheckTransactionDto): Promise<CheckTransactionResponse> => {
    const res = await api.post("/api/pos/payment/check-transaction", dto);
    return res.data;
  },
  exportETicket: async (dto: ExportETicketDto) => {
    const res = await api.post("/api/pos/order/export-eticket", dto);
    return res.data;
  },
  create: async (dto: OrderDto) => {
    const res = await api.post("/api/pos/order", dto);
    return res.data;
  },
  quote: async (dto: OrderQuoteDto, signal?: AbortSignal): Promise<PaperVoucherOrderQuote> => {
    const res = await api.post<PaperVoucherOrderQuote>("/api/pos/order/quote", dto, { signal });
    return res.data;
  },
  /** Chỉ đọc: lần bán có voucher giấy với mã request này đã tạo đơn chưa (không bao giờ tạo đơn). */
  getPaperVoucherRequestStatus: async (requestId: string): Promise<PaperVoucherRequestStatus> => {
    const res = await api.get<PaperVoucherRequestStatus>(
      `/api/pos/order/paper-voucher-requests/${encodeURIComponent(requestId)}`
    );
    return res.data;
  },
  update: async (id: number, dto: OrderUpdateStatusDto) => {
    const res = await api.put(`/api/pos/order/${id}/status`, dto);
    return res.data;
  },
  swapSeats: async (dto: SwapSeatsDto) => {
    const res = await api.patch("/api/pos/order/swap-seats", dto);
    return res.data;
  },
  cancelReserve: async (dto: OrderCancelReserveDto) => {
    const res = await api.post("/api/pos/order/cancel/reserve", dto);
    return res.data;
  },
  validateVoucher: async (dto: ValidateVoucherDto): Promise<ValidateVoucherResponse> => {
    const res = await api.post("/api/pos/order/validate-voucher", dto);
    return res.data;
  },
  cancel: async (dto: CancelOrderDto) => {
    const res = await api.post("/api/pos/order/cancel", dto);
    return res.data;
  },
  markPrinted: async (params: OrderPrintedQuery) => {
    const query = queryString.stringify(params, {
      skipEmptyString: true,
      skipNull: true
    });

    const res = await api.patch(`/api/pos/order/print?${query}`);
    return res.data;
  },
  unmarkPrinted: async (params: OrderPrintedQuery) => {
    const query = queryString.stringify(params, {
      skipEmptyString: true,
      skipNull: true
    });

    const res = await api.patch(`/api/pos/order/unmark-print?${query}`);
    return res.data;
  },
  updateRefundStatus: async (params: OrderRefundQuery) => {
    const query = queryString.stringify(params, {
      skipEmptyString: true,
      skipNull: true
    });
    const res = await api.get(`/api/pos/order/refund?${query}`);
    return res.data;
  },
  selectingChairs: async (operation: "add" | "remove", dto: SelectingChairsDto) => {
    const res = await api.post(`/api/pos/seat/selecting-chairs/${operation}`, dto, {
      timeout: SELECTING_CHAIRS_REQUEST_TIMEOUT_MS
    });
    return res.data;
  },
  getSelectingChairs: async (planScreenId: number): Promise<SelectingChairSnapshot[]> => {
    const res = await api.get(`/api/pos/seat/selecting-chairs/${planScreenId}`, {
      timeout: SELECTING_CHAIRS_REQUEST_TIMEOUT_MS
    });
    return res.data;
  }
};
