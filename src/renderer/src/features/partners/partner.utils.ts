import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorStatus,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import { PERMISSION_ACTION_LABELS, PERMISSION_CATALOG } from "@renderer/permissions/definitions";
import type {
  CreatePartnerDto,
  PartnerCredential,
  PartnerCredentialState,
  PartnerEnvironment,
  PartnerOrderStatus,
  PartnerStatus,
  PartnerTargetStatus,
  PartnerTransactionQuery,
  PartnerUnavailableReason,
  PermissionAction,
  SavePartnerInfoDto,
  UpdatePartnerDto,
  UpdatePartnerSecurityDto
} from "@shared/types";
import axios from "axios";
import dayjs, { type Dayjs } from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);

/* ---------- Route + quyền ---------- */

export const PARTNERS_ROUTE = "/partners";
export const partnerDetailPath = (id: number) => `${PARTNERS_ROUTE}/${id}`;

export const PARTNER_PERMISSION_KEY = "partners";
export const PARTNER_CREDENTIAL_PERMISSION_KEY = "partner_credentials";

export interface PartnerPermissions {
  /** Backend: danh sách, chi tiết, hướng dẫn kết nối = `access` | `list` | `view`. */
  canRead: boolean;
  /** Backend: tab Giao dịch và Lịch sử hoạt động chỉ nhận `view`. */
  canView: boolean;
  canCreate: boolean;
  /** "Thông tin chung": tên, liên hệ, tên miền được cấp phép, phân phối lại (mã không đổi được). */
  canUpdate: boolean;
  /** "Duyệt": kích hoạt, tạm dừng / tiếp tục bán vé mới. */
  canApprove: boolean;
  /** Mục "Bảo mật kết nối đại lý" (`partner_credentials`). */
  credentials: {
    /** `view`: danh sách API Key. */
    canView: boolean;
    /** `create`: cấp API Key. */
    canIssue: boolean;
    /** `update`: thay API Key, sửa IP Whitelist + giới hạn request, khoá / mở khoá kết nối. */
    canUpdate: boolean;
    /** `delete`: thu hồi API Key. */
    canRevoke: boolean;
  };
}

/** Quyền lấy từ assignment thật của hai key; thiếu key ⇒ không có quyền (fail-closed). */
export const resolvePartnerPermissions = (
  can: (permissionKey: string, action: PermissionAction) => boolean
): PartnerPermissions => {
  const partner = (action: PermissionAction) => can(PARTNER_PERMISSION_KEY, action);
  const credential = (action: PermissionAction) => can(PARTNER_CREDENTIAL_PERMISSION_KEY, action);
  return {
    canRead: partner("access") || partner("list") || partner("view"),
    canView: partner("view"),
    canCreate: partner("create"),
    canUpdate: partner("update"),
    canApprove: partner("approve"),
    credentials: {
      canView: credential("view"),
      canIssue: credential("create"),
      canUpdate: credential("update"),
      canRevoke: credential("delete")
    }
  };
};

/** Gợi ý khi thiếu quyền (tooltip của nút bị khoá). */
export const NEED_APPROVE_HINT = "Cần quyền “Duyệt” của mục Quản lý đại lý";
export const NEED_CREDENTIAL_UPDATE_HINT = "Cần quyền “Sửa” của mục Bảo mật kết nối đại lý";

/* ---------- Nhãn ---------- */

export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  PENDING_INTEGRATION: "Chờ tích hợp",
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm dừng bán vé mới"
};

export const PARTNER_STATUS_COLOR: Record<PartnerStatus, string> = {
  PENDING_INTEGRATION: "gold",
  ACTIVE: "success",
  SUSPENDED: "volcano"
};

export const PARTNER_ENVIRONMENT_LABEL: Record<PartnerEnvironment, string> = {
  SANDBOX: "Sandbox (thử nghiệm)",
  PRODUCTION: "Production (bán thật)"
};

export const PARTNER_ENVIRONMENT_COLOR: Record<PartnerEnvironment, string> = {
  SANDBOX: "blue",
  PRODUCTION: "red"
};

export const PARTNER_ORDER_STATUS_LABEL: Record<PartnerOrderStatus, string> = {
  PENDING: "Chờ xác nhận",
  CONFIRMED: "Đã xác nhận",
  CANCELLED: "Đã hủy",
  EXPIRED: "Hết hạn giữ chỗ"
};

export const PARTNER_ORDER_STATUS_COLOR: Record<PartnerOrderStatus, string> = {
  PENDING: "gold",
  CONFIRMED: "success",
  CANCELLED: "default",
  EXPIRED: "volcano"
};

/* ---------- Đổi trạng thái (cùng bảng chuyển trạng thái với backend) ---------- */

export type PartnerStatusChangeKind = "activate" | "suspend" | "resume";

export interface PartnerStatusChange {
  kind: PartnerStatusChangeKind;
  target: PartnerTargetStatus;
  label: string;
  /** Tạm dừng bắt buộc ghi lý do (backend trả 422 nếu thiếu); kích hoạt / tiếp tục thì tùy chọn. */
  reasonRequired: boolean;
}

const STATUS_CHANGES: Record<PartnerStatus, PartnerStatusChange[]> = {
  PENDING_INTEGRATION: [
    { kind: "activate", target: "ACTIVE", label: "Kích hoạt", reasonRequired: false }
  ],
  ACTIVE: [
    { kind: "suspend", target: "SUSPENDED", label: "Tạm dừng bán vé mới", reasonRequired: true }
  ],
  SUSPENDED: [
    { kind: "resume", target: "ACTIVE", label: "Tiếp tục bán vé mới", reasonRequired: false }
  ]
};

export const getPartnerStatusChanges = (status: PartnerStatus): PartnerStatusChange[] =>
  STATUS_CHANGES[status] ?? [];

/* ---------- Thông tin chung (cùng quy tắc với backend) ---------- */

/** Mã cố định: chữ in hoa, số, `_`; bắt đầu bằng chữ; 2–30 ký tự (CK_Partner_Code). */
export const PARTNER_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,29}$/;
export const PARTNER_PHONE_PATTERN = /^[0-9+().\s-]{6,30}$/;
export const PARTNER_NAME_MAX_LENGTH = 100;
export const PARTNER_CONTACT_NAME_MAX_LENGTH = 200;
export const PARTNER_CONTACT_EMAIL_MAX_LENGTH = 200;
export const PARTNER_NOTE_MAX_LENGTH = 1000;
/** Lý do đổi trạng thái / khoá / mở khoá / thu hồi, ghi chú API Key, căn cứ phê duyệt, lý do ngoại lệ IP. */
export const PARTNER_REASON_MAX_LENGTH = 500;
export const MAX_LICENSED_DOMAINS = 20;
export const LICENSED_DOMAIN_MAX_LENGTH = 150;

/** Mã khi gõ: bỏ khoảng trắng, chữ in hoa (backend cũng trim + upper). */
export const normalizePartnerCode = (value: string | undefined) =>
  (value ?? "").replace(/\s+/g, "").toUpperCase();

export const validatePartnerCode = (value: string | undefined): string | null => {
  const code = normalizePartnerCode(value);
  if (!code) return "Vui lòng nhập mã đại lý";
  if (code.length < 2 || code.length > 30) return "Mã đại lý dài 2–30 ký tự";
  if (!/^[A-Z]/.test(code)) return "Mã đại lý phải bắt đầu bằng chữ cái (A–Z)";
  if (!PARTNER_CODE_PATTERN.test(code))
    return "Mã chỉ gồm chữ in hoa A–Z, số 0–9 và dấu gạch dưới _";
  return null;
};

/** Ký tự điều khiển C0 hoặc DEL (backend từ chối mục chứa chúng). */
// eslint-disable-next-line no-control-regex
const CONTROL_CHARACTERS = /[\u0000-\u001f\u007f]/g;
const hasControlCharacter = (value: string) => value.search(CONTROL_CHARACTERS) >= 0;

/**
 * Tên miền / ứng dụng được cấp phép như backend `normalizeLicensedDomains`: NFC, gộp khoảng trắng, bỏ mục trống, bỏ
 * mục trùng không phân biệt hoa thường (giữ mục nhập trước).
 */
export const normalizeLicensedDomains = (values: readonly string[] | undefined): string[] => {
  const seen = new Set<string>();
  return (values ?? [])
    .map((value) =>
      String(value ?? "")
        .normalize("NFC")
        .replace(/\s+/g, " ")
        .trim()
    )
    .filter((value) => {
      const key = value.toLocaleLowerCase("vi");
      if (!value || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
};

export const validateLicensedDomains = (values: readonly string[] | undefined): string | null => {
  const entries = values ?? [];
  if (entries.length > MAX_LICENSED_DOMAINS) return `Tối đa ${MAX_LICENSED_DOMAINS} mục`;
  const tooLong = entries.filter((entry) => entry.length > LICENSED_DOMAIN_MAX_LENGTH);
  if (tooLong.length)
    return `Mỗi mục tối đa ${LICENSED_DOMAIN_MAX_LENGTH} ký tự (${tooLong.length} mục quá dài)`;
  if (entries.some(hasControlCharacter)) return "Có mục chứa ký tự điều khiển";
  return null;
};

export interface PartnerFormValues {
  code?: string;
  name: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  note?: string | null;
  licensedDomains?: string[];
  redistributionAllowed?: boolean;
  redistributionNote?: string | null;
}

const blankToNull = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/**
 * Đủ mọi trường "Thông tin chung": backend ghi đè cả trường bị bỏ trống (gửi `null` / `[]`). Tắt phân phối lại thì
 * xoá luôn căn cứ phê duyệt (chỉ có nghĩa khi được phép).
 */
export const toSavePartnerInfo = (values: PartnerFormValues): SavePartnerInfoDto => {
  const redistributionAllowed = values.redistributionAllowed === true;
  return {
    name: values.name.trim(),
    contactName: blankToNull(values.contactName),
    contactEmail: blankToNull(values.contactEmail),
    contactPhone: blankToNull(values.contactPhone),
    note: blankToNull(values.note),
    licensedDomains: normalizeLicensedDomains(values.licensedDomains),
    redistributionAllowed,
    redistributionNote: redistributionAllowed ? blankToNull(values.redistributionNote) : null
  };
};

export const toCreatePartnerDto = (values: PartnerFormValues): CreatePartnerDto => ({
  code: normalizePartnerCode(values.code),
  ...toSavePartnerInfo(values)
});

export const toUpdatePartnerDto = (
  values: PartnerFormValues,
  version: number
): UpdatePartnerDto => ({
  version,
  ...toSavePartnerInfo(values)
});

/** Nhãn kênh bán trên báo cáo (backend `partnerReportLabel`). */
export const partnerReportLabel = (name: string) => `Đại lý ${name.trim()}`;

/* ---------- API Key ---------- */

export const MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT = 2;
export const MAX_CREDENTIAL_GRACE_HOURS = 168;
export const DEFAULT_CREDENTIAL_GRACE_HOURS = 24;
export const MAX_CREDENTIAL_LIFETIME_DAYS = 730;

export const CREDENTIAL_STATE_LABEL: Record<PartnerCredentialState, string> = {
  ACTIVE: "Hiệu lực",
  GRACE_PERIOD: "Đang chuyển tiếp",
  EXPIRED: "Hết hạn",
  REVOKED: "Đã thu hồi"
};

export const CREDENTIAL_STATE_COLOR: Record<PartnerCredentialState, string> = {
  ACTIVE: "success",
  GRACE_PERIOD: "gold",
  EXPIRED: "default",
  REVOKED: "error"
};

export interface CredentialActions {
  /** Thay: chỉ API Key đang hiệu lực (chưa bị thay), thuộc môi trường của máy chủ này. */
  canRotate: boolean;
  /**
   * Thu hồi: API Key chưa thu hồi (kể cả đang chuyển tiếp / hết hạn) thuộc môi trường của máy chủ này. Backend từ chối
   * bản của môi trường khác (`PARTNER_CREDENTIAL_ENVIRONMENT_MISMATCH`): thu hồi ở máy chủ của môi trường đó.
   */
  canRevoke: boolean;
}

export const getCredentialActions = (
  credential: PartnerCredential,
  serverEnvironment: PartnerEnvironment | null
): CredentialActions => ({
  canRotate: credential.state === "ACTIVE" && credential.environment === serverEnvironment,
  canRevoke: credential.status === "ACTIVE" && credential.environment === serverEnvironment
});

/** Số API Key còn dùng được của một môi trường (giới hạn 2 / môi trường, bản đang chuyển tiếp vẫn tính). */
export const countUsableCredentials = (
  credentials: PartnerCredential[],
  environment: PartnerEnvironment | null
) =>
  environment
    ? credentials.filter((item) => item.environment === environment && item.usable).length
    : 0;

/* ---------- Ngày giờ ---------- */

const BUSINESS_TIMEZONE = "Asia/Ho_Chi_Minh";
/** Việt Nam không có giờ mùa hè: offset cố định. */
const BUSINESS_OFFSET = "+07:00";

/** ISO có offset → giờ Việt Nam `HH:mm DD/MM/YYYY` (hoặc kèm giây). */
export const formatPartnerDateTime = (
  value: string | null | undefined,
  { seconds = false }: { seconds?: boolean } = {}
) => {
  if (!value) return "—";
  const parsed = dayjs(value);
  if (!parsed.isValid()) return value;
  return parsed.tz(BUSINESS_TIMEZONE).format(seconds ? "HH:mm:ss DD/MM/YYYY" : "HH:mm DD/MM/YYYY");
};

/** `10:42 10/12/2026 · admin` (thời điểm + người thao tác). */
export const formatPartnerByline = (at: string | null | undefined, by?: string | null) =>
  at ? `${formatPartnerDateTime(at)}${by ? ` · ${by}` : ""}` : "—";

/** Ngày hết hạn chọn trên lịch → hết ngày đó giờ Việt Nam, ví dụ `2027-12-31T23:59:59+07:00`. */
export const toCredentialExpiry = (date: Dayjs) =>
  `${date.format("YYYY-MM-DD")}T23:59:59${BUSINESS_OFFSET}`;

const DAY_MS = 86_400_000;

/** Backend nhận hạn dùng sau thời điểm hiện tại và không quá 730 × 24 giờ nữa. */
export const isCredentialExpiryAllowed = (date: Dayjs, now: Dayjs = dayjs()) => {
  const expiresAt = dayjs(toCredentialExpiry(date)).valueOf();
  return (
    expiresAt > now.valueOf() && expiresAt <= now.valueOf() + MAX_CREDENTIAL_LIFETIME_DAYS * DAY_MS
  );
};

export const TRANSACTIONS_MAX_RANGE_DAYS = 31;

/** Số ngày lịch (gồm hai đầu) của khoảng chọn. */
export const countRangeDays = (start: Dayjs, end: Dayjs) =>
  end.startOf("day").diff(start.startOf("day"), "day") + 1;

export const isTransactionRangeValid = (start: Dayjs, end: Dayjs) => {
  const days = countRangeDays(start, end);
  return days >= 1 && days <= TRANSACTIONS_MAX_RANGE_DAYS;
};

/**
 * Ngày lịch Việt Nam [start, end] (gồm cả hai) → cửa sổ `[from, to)` của backend: 00:00 +07:00 ngày đầu đến 00:00
 * +07:00 ngày sau ngày cuối (offset bắt buộc, tối đa 31 ngày).
 */
export const toTransactionWindow = (
  start: Dayjs,
  end: Dayjs
): Pick<PartnerTransactionQuery, "from" | "to"> => ({
  from: `${start.format("YYYY-MM-DD")}T00:00:00${BUSINESS_OFFSET}`,
  to: `${end.add(1, "day").format("YYYY-MM-DD")}T00:00:00${BUSINESS_OFFSET}`
});

/** `300` → `300 giây (5 phút)`. */
export const formatClockSkew = (seconds: number | null | undefined) => {
  if (seconds === null || seconds === undefined) return "—";
  return seconds >= 60 && seconds % 60 === 0
    ? `${seconds} giây (${seconds / 60} phút)`
    : `${seconds} giây`;
};

/* ---------- IP Whitelist (cùng quy tắc với backend `auth/partner-ip.ts`) ---------- */

export const MAX_ALLOWED_IPS = 20;
/** Dải rộng nhất được nhận: rộng hơn thì whitelist mất tác dụng. */
const WHITELIST_MIN_PREFIX = { 4: 16, 6: 48 } as const;
const MAX_PREFIX = { 4: 32, 6: 128 } as const;
const UNSPECIFIED_ADDRESSES = new Set(["0.0.0.0", "::"]);
const IPV4_MAPPED_PREFIX = "::ffff:";

// Cùng biểu thức `isIPv4` / `isIPv6` của Node (`lib/internal/net.js`) mà backend dùng qua `net.isIP`.
const V4_SEG = "(?:25[0-5]|2[0-4][0-9]|1[0-9][0-9]|[1-9][0-9]|[0-9])";
const V4_STR = `(?:${V4_SEG}\\.){3}${V4_SEG}`;
const V6_SEG = "(?:[0-9a-fA-F]{1,4})";
const IPV4_PATTERN = new RegExp(`^${V4_STR}$`);
const IPV6_PATTERN = new RegExp(
  "^(?:" +
    `(?:${V6_SEG}:){7}(?:${V6_SEG}|:)|` +
    `(?:${V6_SEG}:){6}(?:${V4_STR}|:${V6_SEG}|:)|` +
    `(?:${V6_SEG}:){5}(?::${V4_STR}|(?::${V6_SEG}){1,2}|:)|` +
    `(?:${V6_SEG}:){4}(?:(?::${V6_SEG}){0,1}:${V4_STR}|(?::${V6_SEG}){1,3}|:)|` +
    `(?:${V6_SEG}:){3}(?:(?::${V6_SEG}){0,2}:${V4_STR}|(?::${V6_SEG}){1,4}|:)|` +
    `(?:${V6_SEG}:){2}(?:(?::${V6_SEG}){0,3}:${V4_STR}|(?::${V6_SEG}){1,5}|:)|` +
    `(?:${V6_SEG}:){1}(?:(?::${V6_SEG}){0,4}:${V4_STR}|(?::${V6_SEG}){1,6}|:)|` +
    `(?::(?:(?::${V6_SEG}){0,5}:${V4_STR}|(?::${V6_SEG}){1,7}|:))` +
    ")(?:%[0-9a-zA-Z-.:]{1,})?$"
);

const ipFamily = (value: string): 4 | 6 | 0 =>
  IPV4_PATTERN.test(value) ? 4 : IPV6_PATTERN.test(value) ? 6 : 0;

/** Chữ thường; IPv4 dạng IPv6 (`::ffff:203.0.113.10`) thành IPv4 thường. */
export const normalizeIp = (ip: string) => {
  const value = ip.trim().toLowerCase();
  return value.startsWith(IPV4_MAPPED_PREFIX) &&
    ipFamily(value.slice(IPV4_MAPPED_PREFIX.length)) === 4
    ? value.slice(IPV4_MAPPED_PREFIX.length)
    : value;
};

/** Một mục: địa chỉ IPv4 / IPv6 hoặc CIDR (IPv4 /16–/32, IPv6 /48–/128); không nhận 0.0.0.0 và ::. */
export const isValidWhitelistEntry = (entry: string) => {
  const [rawAddress, rawPrefix, ...rest] = entry.trim().split("/");
  const address = normalizeIp(rawAddress ?? "");
  const family = ipFamily(address);
  if (rest.length > 0 || family === 0 || UNSPECIFIED_ADDRESSES.has(address)) return false;
  if (rawPrefix === undefined) return true;
  const prefix = Number(rawPrefix);
  return (
    /^\d{1,3}$/.test(rawPrefix) &&
    prefix >= WHITELIST_MIN_PREFIX[family] &&
    prefix <= MAX_PREFIX[family]
  );
};

export interface ParsedWhitelist {
  entries: string[];
  invalid: string[];
  tooMany: boolean;
}

/** Ô nhập: mỗi dòng một mục (chấp nhận cả dấu phẩy, chấm phẩy, khoảng trắng); chuẩn hoá rồi bỏ trùng. */
export const parseWhitelistInput = (value: string | undefined): ParsedWhitelist => {
  const entries = [
    ...new Set(
      (value ?? "")
        .split(/[\s,;]+/)
        .map((item) => item.trim())
        .filter(Boolean)
        .map(normalizeIp)
    )
  ];
  return {
    entries,
    invalid: entries.filter((entry) => !isValidWhitelistEntry(entry)),
    tooMany: entries.length > MAX_ALLOWED_IPS
  };
};

export const WHITELIST_RULE_TEXT = "IPv4 / IPv6 hoặc dải CIDR (IPv4 /16–/32, IPv6 /48–/128)";

export const validateWhitelistInput = (value: string | undefined): string | null => {
  const parsed = parseWhitelistInput(value);
  if (parsed.invalid.length)
    return `Không hợp lệ: ${parsed.invalid.join(", ")}. Mỗi dòng một ${WHITELIST_RULE_TEXT}.`;
  if (parsed.tooMany) return `Tối đa ${MAX_ALLOWED_IPS} mục`;
  return null;
};

/* ---------- Bảo mật kết nối ---------- */

export const RATE_LIMIT_MIN = 10;
export const RATE_LIMIT_MAX = 6000;

export interface PartnerSecurityFormValues {
  ipWhitelistEnabled: boolean;
  /** Ô nhập nhiều dòng. */
  allowedIps?: string;
  ipWhitelistNote?: string | null;
  /** Trống = mặc định máy chủ. */
  rateLimitPerMinute?: number | null;
}

/**
 * Thay toàn bộ cài đặt (backend ghi đè): danh sách IP giữ nguyên khi tắt whitelist (bật lại là dùng lại); lý do ngoại
 * lệ chỉ gửi khi tắt.
 */
export const toUpdateSecurityDto = (
  values: PartnerSecurityFormValues,
  version: number
): UpdatePartnerSecurityDto => ({
  version,
  ipWhitelistEnabled: values.ipWhitelistEnabled,
  allowedIps: parseWhitelistInput(values.allowedIps).entries,
  ipWhitelistNote: values.ipWhitelistEnabled ? null : blankToNull(values.ipWhitelistNote),
  rateLimitPerMinute: values.rateLimitPerMinute ?? null
});

/** Câu xác nhận khoá kết nối (nguyên văn theo yêu cầu nghiệp vụ). */
export const partnerLockImpactText = (pendingOrderCount: number) =>
  `Mọi server từ chối request Partner API của đại lý chậm nhất sau 60 giây (thường ngay lập tức). Vé/đơn đã thanh toán KHÔNG bị huỷ, không hoàn tiền tự động. Hiện có ${pendingOrderCount} đơn đang giữ ghế: nếu khoá, đại lý không xác nhận được và các đơn này sẽ hết hạn theo thời gian giữ ghế. Khuyến nghị: Tạm dừng bán vé mới trước, chờ hết thời gian giữ ghế rồi mới khoá (trừ trường hợp khẩn cấp).`;

/* ---------- Hướng dẫn kết nối ---------- */

export const PARTNER_UNAVAILABLE_MESSAGE: Record<PartnerUnavailableReason, string> = {
  DISABLED:
    "Partner API đang tắt trên máy chủ này (PARTNER_API_V2_ENABLED): đại lý chưa gọi được API.",
  ENVIRONMENT_NOT_SET:
    "Máy chủ chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT): chưa cấp được API Key, đại lý chưa gọi được API.",
  ENCRYPTION_KEYS_INVALID:
    "Máy chủ thiếu hoặc sai khoá mã hoá Secret Key (PARTNER_SECRET_ENCRYPTION_KEYS): chưa cấp được API Key, đại lý chưa gọi được API.",
  TRUSTED_PROXIES_INVALID:
    "Cấu hình proxy tin cậy của máy chủ không hợp lệ (PARTNER_TRUSTED_PROXIES): Partner API từ chối mọi request cho tới khi sửa."
};

export const getUnavailableMessage = (reason: string | null | undefined) =>
  (reason && PARTNER_UNAVAILABLE_MESSAGE[reason as PartnerUnavailableReason]) ||
  "Partner API chưa sẵn sàng trên máy chủ này: đại lý chưa gọi được API.";

/* ---------- Lỗi API ---------- */

export const PARTNER_ERROR_CODES = {
  permission: "PARTNER_PERMISSION_DENIED",
  notFound: "PARTNER_NOT_FOUND",
  credentialNotFound: "PARTNER_CREDENTIAL_NOT_FOUND",
  codeExists: "PARTNER_CODE_EXISTS",
  nameExists: "PARTNER_NAME_EXISTS",
  codeReserved: "PARTNER_CODE_RESERVED",
  nameReserved: "PARTNER_NAME_RESERVED",
  versionConflict: "PARTNER_VERSION_CONFLICT",
  invalidTransition: "PARTNER_STATUS_TRANSITION_INVALID",
  credentialLimit: "PARTNER_CREDENTIAL_LIMIT",
  credentialRevoked: "PARTNER_CREDENTIAL_REVOKED",
  credentialNotUsable: "PARTNER_CREDENTIAL_NOT_USABLE",
  environmentMismatch: "PARTNER_CREDENTIAL_ENVIRONMENT_MISMATCH",
  ipWhitelistInvalid: "PARTNER_IP_WHITELIST_INVALID",
  licensedDomainsInvalid: "PARTNER_LICENSED_DOMAINS_INVALID",
  alreadyLocked: "PARTNER_ALREADY_LOCKED",
  notLocked: "PARTNER_NOT_LOCKED",
  environmentNotConfigured: "PARTNER_ENVIRONMENT_NOT_CONFIGURED",
  encryptionNotConfigured: "PARTNER_ENCRYPTION_NOT_CONFIGURED",
  securityCacheUnavailable: "PARTNER_SECURITY_CACHE_UNAVAILABLE",
  schemaMissing: "PARTNER_SCHEMA_MISSING",
  validation: "VALIDATION_ERROR"
} as const;

export type PartnerErrorKind =
  | keyof typeof PARTNER_ERROR_CODES
  | "sessionExpired"
  | "unsupported"
  | "network"
  | "other";

/** Trường form nhận lỗi ngay dưới ô nhập. */
export type PartnerFormField =
  | "code"
  | "name"
  | "licensedDomains"
  | "redistributionNote"
  | "allowedIps"
  | "ipWhitelistNote"
  | "expiresAt"
  | "reason";

export interface PartnerError {
  kind: PartnerErrorKind;
  message: string;
  field?: PartnerFormField;
  /** Mục bị backend từ chối (`PARTNER_IP_WHITELIST_INVALID`, `PARTNER_LICENSED_DOMAINS_INVALID`). */
  entries?: string[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const isPermissionAction = (value: unknown): value is PermissionAction =>
  typeof value === "string" && value in PERMISSION_ACTION_LABELS;

/** "Bạn không có quyền “Thêm” của mục “Bảo mật kết nối đại lý”." theo `details` của 403. */
const permissionMessage = (details: Record<string, unknown>) => {
  const key = typeof details.permissionKey === "string" ? details.permissionKey : null;
  const label = PERMISSION_CATALOG.find((item) => item.key === key)?.label;
  const action = isPermissionAction(details.action)
    ? PERMISSION_ACTION_LABELS[details.action]
    : null;
  if (!label || !action) return "Bạn không có quyền thực hiện thao tác này.";
  return `Bạn không có quyền “${action}” của mục “${label}”. Liên hệ quản trị viên nếu cần.`;
};

const ENVIRONMENT_NAME: Record<string, string> = { SANDBOX: "Sandbox", PRODUCTION: "Production" };

const NETWORK_ERROR_HINT = "Không kết nối được máy chủ, vui lòng kiểm tra mạng rồi thử lại.";

const detailEntries = (details: Record<string, unknown>) =>
  Array.isArray(details.entries)
    ? details.entries.filter((entry): entry is string => typeof entry === "string")
    : [];

/** Mục có ký tự điều khiển / trống vẫn đọc được trong thông báo. */
const displayEntry = (entry: string) =>
  entry.trim() ? `“${entry.replace(CONTROL_CHARACTERS, "�")}”` : "(mục trống)";

const TOO_MANY_ENTRIES = /^more than \d+ entries$/;

const ipWhitelistMessage = (entries: string[]) => {
  const invalid = entries.filter((entry) => !TOO_MANY_ENTRIES.test(entry));
  const parts = [
    invalid.length ? `IP không hợp lệ: ${invalid.join(", ")}.` : "",
    invalid.length < entries.length ? `Tối đa ${MAX_ALLOWED_IPS} mục.` : ""
  ].filter(Boolean);
  return parts.length
    ? `${parts.join(" ")} Chấp nhận ${WHITELIST_RULE_TEXT}.`
    : "Danh sách IP có mục không hợp lệ.";
};

/** `VALIDATION_ERROR` có `details.field`: báo đúng ô nhập. */
const VALIDATION_FIELD_MESSAGE: Partial<Record<PartnerFormField, string>> = {
  redistributionNote:
    "Vui lòng nhập căn cứ phê duyệt phân phối lại (bắt buộc khi cho phép phân phối lại).",
  ipWhitelistNote:
    "Vui lòng nhập lý do ngoại lệ được NCC phê duyệt (bắt buộc khi tắt IP Whitelist).",
  expiresAt: `Ngày hết hạn phải sau thời điểm hiện tại và không quá ${MAX_CREDENTIAL_LIFETIME_DAYS} ngày.`,
  reason: "Vui lòng nhập lý do."
};

const validationError = (
  error: unknown,
  details: Record<string, unknown>,
  fallback: string
): PartnerError => {
  const field = details.field as PartnerFormField;
  const message = typeof field === "string" ? VALIDATION_FIELD_MESSAGE[field] : undefined;
  if (message) return { kind: "validation", field, message };
  return {
    kind: "validation",
    message: `Dữ liệu không hợp lệ: ${getSafeApiErrorMessage(error, fallback)}`
  };
};

/** Thông báo tiếng Việt theo `code` ổn định của backend (không phụ thuộc HTTP status). */
const fromCode = (
  code: string | undefined,
  details: Record<string, unknown>
): PartnerError | null => {
  switch (code) {
    case PARTNER_ERROR_CODES.permission:
      return { kind: "permission", message: permissionMessage(details) };
    case PARTNER_ERROR_CODES.notFound:
      return { kind: "notFound", message: "Đại lý không còn tồn tại." };
    case PARTNER_ERROR_CODES.credentialNotFound:
      return {
        kind: "credentialNotFound",
        message: "API Key không còn tồn tại. Danh sách đã được tải lại."
      };
    case PARTNER_ERROR_CODES.codeExists:
      return { kind: "codeExists", field: "code", message: "Mã đại lý đã tồn tại." };
    case PARTNER_ERROR_CODES.nameExists:
      return { kind: "nameExists", field: "name", message: "Tên đại lý đã tồn tại." };
    case PARTNER_ERROR_CODES.codeReserved:
      return {
        kind: "codeReserved",
        field: "code",
        message: "Mã này dành riêng cho một kênh bán đã có, vui lòng chọn mã khác."
      };
    case PARTNER_ERROR_CODES.nameReserved:
      return {
        kind: "nameReserved",
        field: "name",
        message:
          "Tên này trùng nhãn của một kênh bán đã có trên báo cáo (ví dụ “Đại lý MoMo”), vui lòng chọn tên khác."
      };
    case PARTNER_ERROR_CODES.versionConflict:
      return {
        kind: "versionConflict",
        message:
          "Đại lý vừa được người khác thay đổi. Vui lòng tải lại để xem bản mới nhất rồi thao tác lại."
      };
    case PARTNER_ERROR_CODES.invalidTransition:
      return {
        kind: "invalidTransition",
        message:
          "Không thể chuyển sang trạng thái này: trạng thái đại lý đã thay đổi. Vui lòng tải lại."
      };
    case PARTNER_ERROR_CODES.credentialLimit:
      return {
        kind: "credentialLimit",
        message: `Môi trường này đã có ${MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} API Key còn hiệu lực: thu hồi bớt một API Key trước.`
      };
    case PARTNER_ERROR_CODES.credentialRevoked:
      return { kind: "credentialRevoked", message: "API Key này đã bị thu hồi." };
    case PARTNER_ERROR_CODES.credentialNotUsable:
      return {
        kind: "credentialNotUsable",
        message: "API Key đã bị thu hồi, đã được thay hoặc đã hết hạn: không thay được nữa."
      };
    case PARTNER_ERROR_CODES.environmentMismatch: {
      const environment = ENVIRONMENT_NAME[String(details.environment)] ?? "khác";
      return {
        kind: "environmentMismatch",
        message: `API Key thuộc môi trường ${environment}: hãy thao tác trên máy chủ của môi trường đó.`
      };
    }
    case PARTNER_ERROR_CODES.ipWhitelistInvalid: {
      const entries = detailEntries(details);
      return {
        kind: "ipWhitelistInvalid",
        field: "allowedIps",
        entries,
        message: ipWhitelistMessage(entries)
      };
    }
    case PARTNER_ERROR_CODES.licensedDomainsInvalid: {
      const entries = detailEntries(details);
      return {
        kind: "licensedDomainsInvalid",
        field: "licensedDomains",
        entries,
        message: entries.length
          ? `Mục không hợp lệ: ${entries.map(displayEntry).join(", ")}.`
          : "Danh sách tên miền / ứng dụng có mục không hợp lệ."
      };
    }
    case PARTNER_ERROR_CODES.alreadyLocked:
      return {
        kind: "alreadyLocked",
        message: "Kết nối của đại lý đã bị khoá trước đó (có thể do người khác vừa khoá)."
      };
    case PARTNER_ERROR_CODES.notLocked:
      return {
        kind: "notLocked",
        message: "Kết nối của đại lý đang không bị khoá (có thể do người khác vừa mở khoá)."
      };
    case PARTNER_ERROR_CODES.environmentNotConfigured:
      return {
        kind: "environmentNotConfigured",
        message:
          "Máy chủ chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT) nên chưa cấp được API Key. Liên hệ quản trị hệ thống."
      };
    case PARTNER_ERROR_CODES.encryptionNotConfigured:
      return {
        kind: "encryptionNotConfigured",
        message:
          "Máy chủ thiếu hoặc sai khoá mã hoá Secret Key (PARTNER_SECRET_ENCRYPTION_KEYS) nên chưa cấp được API Key. Liên hệ quản trị hệ thống."
      };
    case PARTNER_ERROR_CODES.securityCacheUnavailable:
      return {
        kind: "securityCacheUnavailable",
        message:
          "Chưa lưu: máy chủ không kết nối được bộ nhớ đệm dùng chung (Redis) nên chưa áp dụng thay đổi nào. Vui lòng thử lại sau hoặc báo quản trị hệ thống."
      };
    case PARTNER_ERROR_CODES.schemaMissing:
      return {
        kind: "schemaMissing",
        message:
          "Cơ sở dữ liệu của máy chủ chưa cài bảng Quản lý đại lý (migration 20261210_01). Liên hệ quản trị hệ thống."
      };
  }
  return null;
};

/** Thông báo tiếng Việt theo `code` ổn định của backend; lỗi không mã dùng câu chung, không lộ lỗi máy chủ. */
export const classifyPartnerError = (error: unknown, fallback: string): PartnerError => {
  if (axios.isAxiosError(error) && !error.response)
    return { kind: "network", message: `${fallback}. ${NETWORK_ERROR_HINT}` };

  const status = getApiErrorStatus(error);
  const code = getApiErrorCode(error);
  const details = asRecord(getApiErrorDetails(error));

  const known = fromCode(code, details);
  if (known) return known;
  if (code === PARTNER_ERROR_CODES.validation || status === 422)
    return validationError(error, details, fallback);
  if (status === 401)
    return {
      kind: "sessionExpired",
      message: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
    };
  if (status === 403)
    return { kind: "permission", message: "Bạn không có quyền thực hiện thao tác này." };
  if (status === 404)
    return {
      kind: "unsupported",
      message:
        "Máy chủ đang kết nối chưa có chức năng Quản lý đại lý (backend chưa cập nhật). Liên hệ quản trị hệ thống."
    };
  return { kind: "other", message: getSafeApiErrorMessage(error, fallback) };
};

export const getPartnerErrorMessage = (error: unknown, fallback: string) =>
  classifyPartnerError(error, fallback).message;

/** Lỗi do dữ liệu trên màn đã cũ: báo kèm "đã tải lại" (mutation đã làm mới query). */
export const isStalePartnerError = (error: PartnerError) =>
  [
    "versionConflict",
    "invalidTransition",
    "notFound",
    "credentialNotFound",
    "credentialRevoked",
    "credentialNotUsable",
    "credentialLimit",
    "alreadyLocked",
    "notLocked"
  ].includes(error.kind);
