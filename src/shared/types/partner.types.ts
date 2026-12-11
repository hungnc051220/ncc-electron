/**
 * Hệ thống › Quản lý đại lý (backend `src/modules/partner-api` của `ncc-online-be-nestjs`, prefix
 * `/api/pos/partners`). Thời điểm là ISO 8601 kèm offset NCC, ví dụ `2026-12-15T19:02:11+07:00`.
 *
 * Đại lý gọi Partner API V2 bằng API Key (công khai, gửi trong `X-NCC-Api-Key`) và Secret Key (ký HMAC-SHA256 từng
 * request). NCC chỉ lưu Secret Key dạng mã hoá và chỉ trả về MỘT LẦN khi cấp / thay.
 */

/** Chờ tích hợp → Hoạt động ↔ Tạm dừng bán vé mới. */
export type PartnerStatus = "PENDING_INTEGRATION" | "ACTIVE" | "SUSPENDED";

/** Trạng thái đích của `PATCH /:id/status`. */
export type PartnerTargetStatus = Extract<PartnerStatus, "ACTIVE" | "SUSPENDED">;

/** Môi trường của máy chủ backend (`PARTNER_API_ENVIRONMENT`); API Key cấp cho môi trường này. */
export type PartnerEnvironment = "SANDBOX" | "PRODUCTION";

export type PartnerCredentialStatus = "ACTIVE" | "REVOKED";

/** Trạng thái hiển thị do backend tính: hiệu lực / đang chuyển tiếp (đã bị thay) / hết hạn / đã thu hồi. */
export type PartnerCredentialState = "ACTIVE" | "GRACE_PERIOD" | "EXPIRED" | "REVOKED";

export type PartnerOrderStatus = "PENDING" | "CONFIRMED" | "CANCELLED" | "EXPIRED";

/**
 * Lý do Partner API không nhận request trên máy chủ này (`connection-info`); `null` khi đang chạy. Không còn công tắc
 * bật/tắt toàn cục (backend ADR-29): thiếu cấu hình bắt buộc thì đóng, còn lại kiểm soát theo từng đại lý.
 */
export type PartnerUnavailableReason =
  | "ENVIRONMENT_NOT_SET"
  | "ENCRYPTION_KEYS_INVALID"
  | "TRUSTED_PROXIES_INVALID";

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
  /** Tên miền / ứng dụng NCC cấp phép (thông tin quản lý, không dùng để xác thực). */
  licensedDomains: string[];
  /** NCC đã phê duyệt cho đại lý phân phối lại dịch vụ cho bên thứ ba. */
  redistributionAllowed: boolean;
  /** Căn cứ phê duyệt phân phối lại (bắt buộc khi `redistributionAllowed`). */
  redistributionNote: string | null;
  /** IP Whitelist đang áp dụng; bật mà danh sách trống = từ chối mọi request. */
  ipWhitelistEnabled: boolean;
  /** IPv4 / IPv6 hoặc CIDR (IPv4 /16–/32, IPv6 /48–/128), tối đa 20. */
  allowedIps: string[];
  /** Lý do ngoại lệ được NCC phê duyệt khi tắt IP Whitelist. */
  ipWhitelistNote: string | null;
  /** Khoá kết nối: mọi request Partner API của đại lý bị từ chối. */
  connectionLocked: boolean;
  connectionLockReason: string | null;
  connectionLockedAt: string | null;
  connectionLockedBy: string | null;
  /** Giới hạn request/phút riêng của đại lý (`null` = mặc định máy chủ). */
  rateLimitPerMinute: number | null;
  /** Giới hạn đang áp dụng (riêng hoặc mặc định máy chủ). */
  effectiveRateLimitPerMinute: number | null;
  /** Request xác thực thành công gần nhất (chính xác tới 5 phút). */
  lastAccessAt: string | null;
  /** Đơn đang giữ ghế chờ đại lý xác nhận. */
  pendingOrderCount: number;
  /** Khóa lạc quan: gửi lại khi sửa thông tin, đổi trạng thái, sửa bảo mật, khoá / mở khoá. */
  version: number;
  createdAt: string;
  createdBy: string;
  updatedAt: string | null;
  updatedBy: string | null;
  /** Số API Key còn dùng được (mọi môi trường). */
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

/** "Thông tin chung": backend ghi đè ĐỦ các trường này (trường bỏ trống phải gửi `null` / `[]` / `false`). */
export interface SavePartnerInfoDto {
  name: string;
  contactName: string | null;
  contactEmail: string | null;
  contactPhone: string | null;
  note: string | null;
  licensedDomains: string[];
  redistributionAllowed: boolean;
  redistributionNote: string | null;
}

export interface CreatePartnerDto extends SavePartnerInfoDto {
  code: string;
}

export interface UpdatePartnerDto extends SavePartnerInfoDto {
  version: number;
}

export interface ChangePartnerStatusDto {
  version: number;
  status: PartnerTargetStatus;
  /** Bắt buộc khi `SUSPENDED`. */
  reason: string | null;
}

/** `PUT /:id/security`: thay toàn bộ cài đặt IP Whitelist và giới hạn request. */
export interface UpdatePartnerSecurityDto {
  version: number;
  ipWhitelistEnabled: boolean;
  allowedIps: string[];
  /** Bắt buộc khi tắt IP Whitelist (ngoại lệ được NCC phê duyệt). */
  ipWhitelistNote: string | null;
  /** 10–6000; `null` = mặc định máy chủ. */
  rateLimitPerMinute: number | null;
}

export interface LockPartnerConnectionDto {
  version: number;
  reason: string;
}

export interface UnlockPartnerConnectionDto {
  version: number;
  reason: string | null;
}

/** Hướng dẫn kết nối của máy chủ đang dùng (không có secret, không có host nội bộ). */
export interface PartnerConnectionInfo {
  /** Partner API đang nhận request (đã bật và cấu hình hợp lệ). */
  available: boolean;
  unavailableReason: PartnerUnavailableReason | null;
  environment: PartnerEnvironment | null;
  baseUrl: string | null;
  specVersion: string;
  /** `NCC-HMAC-SHA256`. */
  signatureAlgorithm: string;
  /** Lệch tối đa giữa `X-NCC-Timestamp` và giờ máy chủ NCC. */
  maxClockSkewSeconds: number;
  defaultRateLimitPerMinute: number;
}

/** Metadata API Key: không bao giờ có Secret Key. */
export interface PartnerCredential {
  id: number;
  environment: PartnerEnvironment;
  /** Định danh công khai gửi trong `X-NCC-Api-Key`, ví dụ `ncc_sbx_zalopay_3f9a12bc`. */
  apiKey: string;
  /** 4 ký tự cuối của Secret Key (màn hình không hiển thị). */
  secretHint: string;
  status: PartnerCredentialStatus;
  state: PartnerCredentialState;
  /** Đang được API chấp nhận (ACTIVE hoặc GRACE_PERIOD). */
  usable: boolean;
  /** Hết hiệu lực (hạn dùng khi cấp, hoặc hết thời gian chuyển tiếp sau khi bị thay); `null` = không hạn. */
  expiresAt: string | null;
  replacedById: number | null;
  note: string | null;
  /** Request xác thực gần nhất (chính xác tới 5 phút). */
  lastUsedAt: string | null;
  lastUsedIp: string | null;
  createdAt: string;
  createdBy: string;
  revokedAt: string | null;
  revokedBy: string | null;
  revokeReason: string | null;
}

export interface PartnerCredentialList {
  /** Môi trường của máy chủ này (null = chưa cấu hình, không cấp được API Key). */
  serverEnvironment: PartnerEnvironment | null;
  items: PartnerCredential[];
}

export interface IssuePartnerCredentialDto {
  /** Hạn dùng (ISO 8601 có offset, sau hiện tại, tối đa 730 ngày); `null` = không hạn. */
  expiresAt: string | null;
  note: string | null;
}

export interface RotatePartnerCredentialDto {
  /** Số giờ API Key cũ còn dùng được (0 = từ chối ngay), tối đa 168. */
  graceHours: number;
  note: string | null;
}

export interface RevokePartnerCredentialDto {
  reason: string;
}

/**
 * Phản hồi cấp / thay API Key: `secretKey` chỉ có MỘT LẦN ở đây (NCC chỉ lưu bản mã hoá). Không lưu vào cache,
 * store, storage, URL, log: xem `docs/agents/partner-management/README.md`.
 */
export interface IssuedPartnerCredential {
  credential: PartnerCredential;
  secretKey: string;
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

/** Một dòng StaffAuditLog của đại lý (model `Partner`) hoặc API Key (model `PartnerCredential`). */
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
