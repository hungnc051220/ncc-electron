/**
 * Hệ thống › Quản lý đại lý (backend `src/modules/partner-api` của `ncc-online-be-nestjs`, prefix
 * `/api/pos/partners`). Thời điểm là ISO 8601 kèm offset NCC, ví dụ `2026-12-15T19:02:11+07:00`.
 */

/** Chờ tích hợp → Hoạt động ↔ Tạm dừng. */
export type PartnerStatus = "PENDING_INTEGRATION" | "ACTIVE" | "SUSPENDED";

/** Trạng thái đích của `PATCH /:id/status`. */
export type PartnerTargetStatus = Extract<PartnerStatus, "ACTIVE" | "SUSPENDED">;

/** Môi trường của máy chủ backend (`PARTNER_API_ENVIRONMENT`); credential cấp cho môi trường này. */
export type PartnerEnvironment = "SANDBOX" | "PRODUCTION";

export type PartnerCredentialStatus = "ACTIVE" | "REVOKED";

export type PartnerOrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

/** Kênh bán do máy chủ gán cho đơn của đại lý (không lấy từ request của đại lý). */
export interface PartnerChannel {
  /** Ví dụ `partner_zalopay`. */
  platformDetail: string;
  /** Ví dụ `Payments.Partner.ZALOPAY`. */
  paymentMethodSystemName: string;
  /** Nhãn trên báo cáo, ví dụ `Đại lý ZaloPay`. */
  reportLabel: string;
}

export interface Partner {
  id: number;
  /** Mã cố định (A-Z, 0-9, _), không đổi sau khi tạo. */
  code: string;
  name: string;
  status: PartnerStatus;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  note: string | null;
  statusReason: string | null;
  statusChangedAt: string | null;
  /** Khóa lạc quan: gửi lại khi sửa thông tin hoặc đổi trạng thái. */
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string | null;
  updatedBy: string | null;
  /** Số credential còn dùng được (mọi môi trường). */
  activeCredentialCount: number;
  channel: PartnerChannel;
}

export interface PartnerListPage {
  items: Partner[];
  current: number;
  pageSize: number;
  total: number;
}

export interface PartnerListQuery {
  /** Tìm trong mã, tên đại lý và tên người liên hệ. */
  keyword?: string;
  status?: PartnerStatus;
  current?: number;
  pageSize?: number;
}

export interface SavePartnerInfoDto {
  name: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  note: string | null;
}

export interface CreatePartnerDto extends SavePartnerInfoDto {
  code: string;
}

/** Backend ghi đè đủ 5 trường thông tin: trường bỏ trống phải gửi `null`, không được bỏ khỏi body. */
export interface UpdatePartnerDto extends SavePartnerInfoDto {
  version: number;
}

export interface ChangePartnerStatusDto {
  version: number;
  status: PartnerTargetStatus;
  reason: string | null;
}

/** Hướng dẫn kết nối của máy chủ đang dùng (không có secret, không có host nội bộ). */
export interface PartnerConnectionInfo {
  /** `PARTNER_API_V2_ENABLED` và cấu hình hợp lệ: Partner API đang nhận request. */
  available: boolean;
  environment: PartnerEnvironment | null;
  baseUrl: string | null;
  tokenUrl: string | null;
  specVersion: string;
  tokenTtlSeconds: number | null;
  rateLimitPerMinute: number | null;
  ipAllowlistEnforced: boolean;
}

/** Metadata credential: không bao giờ có secret (chỉ 4 ký tự cuối). */
export interface PartnerCredential {
  id: number;
  environment: PartnerEnvironment;
  clientId: string;
  /** 4 ký tự cuối của secret. */
  secretHint: string;
  status: PartnerCredentialStatus;
  /** ACTIVE và chưa hết hạn. */
  usable: boolean;
  allowedIps: string[];
  /** Hết thời gian chuyển tiếp sau khi bị thay (null = không hết hạn). */
  expiresAt: string | null;
  replacedById: number | null;
  note: string | null;
  lastTokenIssuedAt: string | null;
  createdAt: string;
  createdBy: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason: string | null;
}

export interface PartnerCredentialList {
  /** Môi trường của máy chủ này (null = chưa cấu hình, không cấp được credential). */
  serverEnvironment: PartnerEnvironment | null;
  items: PartnerCredential[];
}

export interface IssuePartnerCredentialDto {
  allowedIps: string[];
  note: string | null;
}

export interface RotatePartnerCredentialDto {
  /** Số giờ credential cũ còn dùng được (0 = từ chối ngay), tối đa 168. */
  graceHours: number;
  note: string | null;
}

export interface RevokePartnerCredentialDto {
  reason: string;
}

export interface UpdatePartnerAllowedIpsDto {
  allowedIps: string[];
}

/**
 * Phản hồi cấp/thay credential: `clientSecret` chỉ có MỘT LẦN ở đây (backend chỉ lưu hash). Không lưu vào cache,
 * store, storage, URL, log: xem `docs/agents/partner-management/README.md`.
 */
export interface IssuedPartnerCredential {
  credential: PartnerCredential;
  clientSecret: string;
}

export interface PartnerTransaction {
  orderId: number;
  partnerOrderRef: string;
  status: PartnerOrderStatus;
  /** Số tiền đơn (VND). */
  amount: number;
  /** Số tiền đại lý báo khi xác nhận. */
  paidAmount: number | null;
  currency: string;
  seatCount: number;
  showtimeId: number;
  paymentRef: string | null;
  createdAt: string;
  expiresAt: string;
  confirmedAt: string | null;
  cancelledAt: string | null;
}

export interface PartnerTransactionPage {
  items: PartnerTransaction[];
  page: number;
  pageSize: number;
  total: number;
}

export interface PartnerTransactionQuery {
  /** Bắt đầu (gồm), ISO 8601 có offset, ví dụ `2026-12-15T00:00:00+07:00`. */
  from: string;
  /** Kết thúc (không gồm), tối đa 31 ngày sau `from`. */
  to: string;
  status?: PartnerOrderStatus;
  page?: number;
  pageSize?: number;
}

/** Một dòng StaffAuditLog của đại lý (model `Partner`) hoặc credential (model `PartnerCredential`). */
export interface PartnerActivity {
  id: number;
  action: string;
  timestamp: string | null;
  model: string;
  userId: number | null;
  username: string | null;
  changedFields: string[];
  oldValues: Record<string, unknown> | null;
  newValues: Record<string, unknown> | null;
}

export interface PartnerActivityPage {
  items: PartnerActivity[];
  current: number;
  pageSize: number;
  total: number;
}

export interface PartnerActivityQuery {
  current?: number;
  pageSize?: number;
}
