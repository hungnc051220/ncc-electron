/**
 * VNPay SmartPOS Server-to-Server (04/12/2026): Electron gửi yêu cầu cho backend NCC, backend gọi VNPay
 * `merchantorder` và VNPay đẩy giao dịch xuống ứng dụng VNPAY SmartPOS trên máy (không có app NCC trên máy).
 * Contract: `ncc-online-be-nestjs/docs/investigations/vnpay-smartpos-server-to-server.md` §5.
 * Database là nguồn sự thật; payload socket chỉ là tín hiệu "có thay đổi".
 */

/** `billStatus` của bill (§4.2). `PENDING`/`PROCESSING` quá `expiresAt` được trả là `UNKNOWN`. */
export type VnpaySposBillStatusValue =
  | "PENDING"
  | "PROCESSING"
  | "CANCEL_REQUESTED"
  | "UNKNOWN"
  | "PAID"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED";

export type VnpaySposPaymentType = "VNPAY_SPOS_CARD" | "VNPAY_QRCODE";

/**
 * `paymentState` của `OrderPaymentStatus`, backend đã tính theo thứ tự ưu tiên. Server-to-Server:
 * `WAITING_DEVICE` = đang gửi yêu cầu sang VNPay (VNPay chưa xác nhận), `WAITING_PAYMENT` = VNPay đã nhận
 * yêu cầu và đẩy xuống máy SmartPOS (chưa thanh toán).
 */
export type VnpaySposPaymentState =
  | "PAID"
  | "ORDER_CLOSED"
  | "RECONCILE_REQUIRED"
  | "WAITING_PAYMENT"
  | "PROCESSING"
  | "CANCEL_REQUESTED"
  | "UNKNOWN"
  | "FAILED"
  | "CANCELLED"
  | "EXPIRED"
  | "WAITING_DEVICE"
  | "NOT_REQUESTED";

/** Trạng thái yêu cầu thanh toán (§7): `ACTIVE → COMPLETED | CANCELLED | EXPIRED`. */
export type VnpaySposRequestStatus = "ACTIVE" | "COMPLETED" | "CANCELLED" | "EXPIRED";

export type VnpaySposReconcileStatus = "NONE" | "REQUIRED" | "RESOLVED";

export type VnpaySposReconcileReason =
  | "AMOUNT_MISMATCH"
  | "PAID_AFTER_BILL_CLOSED"
  | "PAID_AFTER_ORDER_CLOSED"
  | "DUPLICATE_PAYMENT"
  | "TERMINAL_MISMATCH";

export type VnpaySposFailureSource =
  /** Phản hồi `merchantorder` của VNPay: từ chối (FAILED) hoặc không rõ (UNKNOWN). */
  "PROVIDER_INIT" | "PROVIDER_IPN" | "PROVIDER_QUERY" | "CASHIER" | "MANUAL" | "TIMEOUT";

/** `unavailableReason` của `GET pos-config` (§5.1). */
export type VnpaySposUnavailableReason =
  | "PROVIDER_NOT_CONFIGURED"
  | "POS_NOT_MAPPED"
  | "TERMINAL_DISABLED";

/** Thêm phía client: backend cũ chưa có SmartPOS (`pos-config` trả 404). */
export type VnpaySposClientUnavailableReason = VnpaySposUnavailableReason | "BACKEND_UNSUPPORTED";

/** Mã lỗi (`code`) backend trả cho các API Electron (§2, §5.1). Client chỉ dựa vào `code`. */
export type VnpaySposErrorCode =
  | "SPOS_PROVIDER_NOT_CONFIGURED"
  | "POS_NOT_MAPPED"
  | "TERMINAL_DISABLED"
  | "ORDER_POS_MISMATCH"
  | "TERMINAL_BUSY"
  /** Quản trị vừa đổi máy SmartPOS của quầy khi đang gửi: chưa gửi gì, gửi lại. */
  | "TERMINAL_MAPPING_CHANGED"
  | "ORDER_ASSIGNED_TO_OTHER_TERMINAL"
  | "SPOS_BILL_IN_PROGRESS"
  | "SPOS_MANUAL_PAID_FORBIDDEN"
  | "SPOS_ORDER_METHOD_LOCKED"
  | "ORDER_STATUS_CHANGED"
  | "PAYMENT_TYPE_NOT_SUPPORTED"
  /** Đơn do nhân viên khác gửi sang SmartPOS: chỉ người đó hoặc quản trị được gửi lại / hủy (contract v2 §5.1). */
  | "REQUEST_OWNED_BY_OTHER_STAFF"
  | "ORDER_NOT_FOUND"
  | "ORDER_NOT_ELIGIBLE"
  | "PROVIDER_UNAVAILABLE"
  /** Đơn còn giao dịch SmartPOS trước có thể thu tiền (chưa xác định / chờ xác nhận hủy): không tạo giao dịch mới. */
  | "BILL_IN_PROGRESS"
  /** Yêu cầu của đơn đã chọn hình thức khác (QR/thẻ). */
  | "PAYMENT_TYPE_MISMATCH"
  | "ORDER_ALREADY_PAID"
  | "ORDER_CANCELLED"
  | "RECONCILE_REQUIRED";

export interface VnpaySposTerminalSummary {
  terminalCode: string;
  terminalName: string;
  enabled: boolean;
  /** Phương thức máy hỗ trợ: UI chỉ hiện các lựa chọn này. */
  supportedPaymentTypes: VnpaySposPaymentType[];
  /** Số quầy dùng chung máy (gồm quầy này); backend cũ không trả. */
  sharedPosCount?: number;
}

/** `GET /api/pos/vnpay/spos/pos-config?posShortName=` (E1). Luôn 200 trên backend mới. */
export interface VnpaySposPosConfig {
  providerReady: boolean;
  /** Chỉ hiện tùy chọn SmartPOS khi `available === true`. */
  available: boolean;
  posShortName: string;
  terminal: VnpaySposTerminalSummary | null;
  unavailableReason: VnpaySposUnavailableReason | null;
  pollIntervalSeconds: number;
  serverTime: string;
}

/** Kết quả `getPosConfig` phía client: như `VnpaySposPosConfig`, thêm lý do `BACKEND_UNSUPPORTED`. */
export interface VnpaySposPosConfigResult extends Omit<
  VnpaySposPosConfig,
  "unavailableReason" | "serverTime"
> {
  unavailableReason: VnpaySposClientUnavailableReason | null;
  serverTime: string | null;
}

/** `BillStatus`: một giao dịch VNPay (`merchantorder`) của đơn. */
export interface VnpaySposBillStatus {
  /** Mã bill NCC = `orderCode` gửi VNPay. */
  billNumber: string;
  /** `paymentRequestId` VNPay trả về; `null` khi VNPay chưa xác nhận. */
  providerBillRef: string | null;
  /**
   * VNPay đã nhận yêu cầu (có `paymentRequestId`) và đẩy xuống máy SmartPOS. KHÔNG có nghĩa đã thanh toán.
   * Backend cũ không trả trường này.
   */
  providerAccepted?: boolean;
  orderId: number;
  paymentType: VnpaySposPaymentType;
  terminalCode: string;
  amount: number;
  currency: "VND";
  merchantId: string;
  terminalId: string;
  billStatus: VnpaySposBillStatusValue;
  /** `PAID`/`FAILED`/`CANCELLED`/`EXPIRED`. */
  isFinal: boolean;
  providerConfirmed: boolean;
  orderStatusId: number;
  paymentStatusId: number;
  failureSource: VnpaySposFailureSource | null;
  failureCode: string | null;
  failureReason: string | null;
  transactionId: string | null;
  reconcileStatus: VnpaySposReconcileStatus;
  reconcileReason: VnpaySposReconcileReason | null;
  expiresAt: string;
  createdAt: string;
  updatedAt: string;
  serverTime: string;
}

/** `request` của `OrderPaymentStatus`: yêu cầu thanh toán quầy đã giao cho SmartPOS. */
export interface VnpaySposPaymentRequestInfo {
  requestId: string;
  terminalCode: string;
  terminalName: string;
  posShortName: string;
  requestStatus: VnpaySposRequestStatus;
  /** Phương thức thu ngân đã chọn (`null` chỉ ở dữ liệu cũ trước Server-to-Server). */
  paymentType: VnpaySposPaymentType | null;
  createdAt: string;
  expiresAt: string;
}

/** `OrderPaymentStatus` (§6.2): response của E2, E3, E4. */
export interface VnpaySposOrderPaymentStatus {
  orderId: number;
  orderStatusId: number;
  paymentStatusId: number;
  isPaid: boolean;
  paymentState: VnpaySposPaymentState;
  reconcileRequired: boolean;
  /** `null` khi đơn chưa từng được giao cho SmartPOS. */
  request: VnpaySposPaymentRequestInfo | null;
  /** Bill mới nhất hoặc `null`. */
  bill: VnpaySposBillStatus | null;
  serverTime: string;
}

export interface VnpaySposCreatePaymentRequestDto {
  orderId: number;
  posShortName: string;
  /**
   * Thu ngân chọn QR/thẻ (bắt buộc: `merchantorder` nhận đúng một object `qr` hoặc `card`). Máy không hỗ trợ →
   * 400 `PAYMENT_TYPE_NOT_SUPPORTED`.
   */
  paymentType: VnpaySposPaymentType;
}

export interface VnpaySposCancelPaymentDto {
  posShortName: string;
  reason?: string;
}

/** `GET /api/pos/vnpay/spos/terminals` (admin, super_admin). Chỉ mã VNPay, không có bí mật. */
/** Trạng thái máy trong Quản lý SmartPOS: Sẵn sàng / Đang thanh toán / Không hoạt động (đã tắt). */
export type VnpaySposTerminalState = "READY" | "BUSY" | "INACTIVE";

export interface VnpaySposTerminal {
  terminalCode: string;
  terminalName: string;
  /**
   * Các quầy dùng chung máy (một SmartPOS phục vụ nhiều quầy, một quầy dùng tối đa một SmartPOS). Backend trước bản
   * dùng chung không trả trường này: đọc qua `getTerminalCounters`.
   */
  posShortNames?: string[];
  /** Cũ: quầy duy nhất của máy, `null` khi chưa gán hoặc máy dùng chung nhiều quầy. */
  posShortName: string | null;
  /** `merchantCode` VNPay (không phải bí mật). */
  merchantId: string;
  /** `terminalCode` VNPay (không phải bí mật). */
  terminalId: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  isActive: boolean;
  /** Backend trước bản dùng chung không trả: suy từ `isActive`. */
  status?: VnpaySposTerminalState;
  /** Quầy đang thanh toán trên máy (khi `BUSY`). */
  busyPosShortName?: string | null;
  /** Tên quầy đó, ví dụ "Quầy 1". */
  busyPosName?: string | null;
  busyOrderId?: number | null;
  busySince?: string | null;
  createdAt: string;
  updatedAt: string | null;
}

/** `GET /api/pos/vnpay/spos/terminals/counters`: quầy có thể gán, tên quầy, máy SmartPOS đang dùng. */
export interface VnpaySposCounter {
  posShortName: string;
  posName: string | null;
  terminalCode: string | null;
}

/** `PUT /api/pos/vnpay/spos/terminals/{terminalCode}` (admin, super_admin). */
export interface VnpaySposUpsertTerminalDto {
  terminalName: string;
  /** Danh sách quầy của máy (thay toàn bộ danh sách cũ). */
  posShortNames: string[];
  /** Quản trị đã xác nhận chuyển các quầy đang thuộc SmartPOS khác sang máy này. */
  moveFromOtherTerminals?: boolean;
  merchantId: string;
  terminalId: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  isActive: boolean;
}

/** Socket `vnpaySposPaymentUpdated` (room `pos:<posShortName>`, §8). Chỉ là tín hiệu. */
export interface VnpaySposPaymentUpdatedPayload {
  orderId: number;
  requestId: string;
  terminalCode: string;
  posShortName: string;
  requestStatus: VnpaySposRequestStatus;
  billNumber: string | null;
  billStatus: VnpaySposBillStatusValue | null;
  changedAt: string;
}
