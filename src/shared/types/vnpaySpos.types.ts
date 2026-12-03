/**
 * VNPay SmartPOS: kiểu dữ liệu theo contract backend v2 (01/12/2026, tích hợp chính thức VNPay App-to-App),
 * `ncc-online-be-nestjs/docs/integrations/vnpay-smartpos-mobile-api-contract.md` §5–§8.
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

/** `paymentState` của `OrderPaymentStatus` (§6.2), backend đã tính theo thứ tự ưu tiên. */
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
  | "PROVIDER_IPN"
  | "PROVIDER_QUERY"
  | "DEVICE"
  | "CASHIER"
  | "MANUAL"
  | "TIMEOUT";

/** `unavailableReason` của `GET pos-config` (§5.1). */
export type VnpaySposUnavailableReason =
  | "FEATURE_DISABLED"
  | "PROVIDER_NOT_CONFIGURED"
  | "POS_NOT_MAPPED"
  | "TERMINAL_DISABLED";

/** Thêm phía client: backend cũ chưa có SmartPOS (`pos-config` trả 404). */
export type VnpaySposClientUnavailableReason = VnpaySposUnavailableReason | "BACKEND_UNSUPPORTED";

/** Mã lỗi (`code`) backend trả cho các API Electron (§2, §5.1). Client chỉ dựa vào `code`. */
export type VnpaySposErrorCode =
  | "SPOS_DISABLED"
  | "SPOS_PROVIDER_NOT_CONFIGURED"
  | "POS_NOT_MAPPED"
  | "TERMINAL_DISABLED"
  | "ORDER_POS_MISMATCH"
  | "TERMINAL_BUSY"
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
  | "PROVIDER_UNAVAILABLE";

export interface VnpaySposTerminalSummary {
  terminalCode: string;
  terminalName: string;
  enabled: boolean;
  /** Phương thức máy hỗ trợ: UI chỉ hiện các lựa chọn này. */
  supportedPaymentTypes: VnpaySposPaymentType[];
}

/** `GET /api/pos/vnpay/spos/pos-config?posShortName=` (E1). Luôn 200 trên backend mới. */
export interface VnpaySposPosConfig {
  featureEnabled: boolean;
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

/** `BillStatus` (§6.1). */
export interface VnpaySposBillStatus {
  billNumber: string;
  providerBillRef: string | null;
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
  /** Payload App-to-App cho máy SmartPOS; với API của Electron luôn `null` (Electron không mở VNPay). */
  vnpayAppRequest?: null;
}

/** `request` của `OrderPaymentStatus`: yêu cầu thanh toán quầy đã giao cho SmartPOS. */
export interface VnpaySposPaymentRequestInfo {
  requestId: string;
  terminalCode: string;
  terminalName: string;
  posShortName: string;
  requestStatus: VnpaySposRequestStatus;
  /** Phương thức thu ngân đã chọn; `null` khi để khách chọn trên máy. */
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
   * Thu ngân chọn QR/thẻ; bỏ trống thì khách chọn trên máy. Máy không hỗ trợ → 400
   * `PAYMENT_TYPE_NOT_SUPPORTED`.
   */
  paymentType?: VnpaySposPaymentType;
}

export interface VnpaySposCancelPaymentDto {
  posShortName: string;
  reason?: string;
}

/** `GET /api/pos/vnpay/spos/terminals` (admin, super_admin; §5.3). Không bao giờ trả khóa thiết bị. */
export interface VnpaySposTerminal {
  terminalCode: string;
  terminalName: string;
  /** Quầy Electron được gán; `null` = chưa gán. */
  posShortName: string | null;
  /** `merchantCode` VNPay (không phải bí mật). */
  merchantId: string;
  /** `terminalCode` VNPay (không phải bí mật). */
  terminalId: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  isActive: boolean;
  createdAt: string;
  updatedAt: string | null;
  deviceKeyIssuedAt: string | null;
}

/**
 * `POST /api/pos/vnpay/spos/terminals/{terminalCode}/device-key` (admin, super_admin). `deviceKey` chỉ trả MỘT lần:
 * không lưu, không log; khóa cũ mất hiệu lực ngay.
 */
export interface VnpaySposDeviceKey {
  terminalCode: string;
  deviceKey: string;
  issuedAt: string;
}

/** `PUT /api/pos/vnpay/spos/terminals/{terminalCode}` (admin, super_admin). */
export interface VnpaySposUpsertTerminalDto {
  terminalName: string;
  posShortName: string | null;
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
