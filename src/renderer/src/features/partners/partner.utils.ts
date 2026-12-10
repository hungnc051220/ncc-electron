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
  PartnerEnvironment,
  PartnerOrderStatus,
  PartnerStatus,
  PartnerTargetStatus,
  PartnerTransactionQuery,
  PermissionAction,
  SavePartnerInfoDto,
  UpdatePartnerDto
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
  /** Sửa tên, người liên hệ, ghi chú (mã không đổi được). */
  canUpdate: boolean;
  /** "Duyệt": kích hoạt, tạm dừng, cho hoạt động lại. */
  canApprove: boolean;
  credentials: {
    canView: boolean;
    /** `create`: cấp thông tin kết nối. */
    canIssue: boolean;
    /** `update`: thay (xoay vòng) và sửa danh sách IP. */
    canUpdate: boolean;
    /** `delete`: thu hồi một thông tin kết nối và dừng khẩn cấp. */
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

/* ---------- Nhãn ---------- */

export const PARTNER_STATUS_LABEL: Record<PartnerStatus, string> = {
  PENDING_INTEGRATION: "Chờ tích hợp",
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm dừng"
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
  /** Tạm dừng bắt buộc ghi lý do (lưu trong lịch sử); kích hoạt/cho hoạt động lại thì tùy chọn. */
  reasonRequired: boolean;
}

const STATUS_CHANGES: Record<PartnerStatus, PartnerStatusChange[]> = {
  PENDING_INTEGRATION: [
    { kind: "activate", target: "ACTIVE", label: "Kích hoạt", reasonRequired: false }
  ],
  ACTIVE: [{ kind: "suspend", target: "SUSPENDED", label: "Tạm dừng", reasonRequired: true }],
  SUSPENDED: [
    { kind: "resume", target: "ACTIVE", label: "Cho hoạt động lại", reasonRequired: false }
  ]
};

export const getPartnerStatusChanges = (status: PartnerStatus): PartnerStatusChange[] =>
  STATUS_CHANGES[status] ?? [];

/* ---------- Thông tin đại lý (cùng quy tắc với backend) ---------- */

/** Mã cố định: chữ in hoa, số, `_`; bắt đầu bằng chữ; 2–30 ký tự (CK_Partner_Code). */
export const PARTNER_CODE_PATTERN = /^[A-Z][A-Z0-9_]{1,29}$/;
export const PARTNER_PHONE_PATTERN = /^[0-9+().\s-]{6,30}$/;
export const PARTNER_NAME_MAX_LENGTH = 100;
export const PARTNER_CONTACT_NAME_MAX_LENGTH = 200;
export const PARTNER_CONTACT_EMAIL_MAX_LENGTH = 200;
export const PARTNER_NOTE_MAX_LENGTH = 1000;
/** Lý do đổi trạng thái, ghi chú credential, lý do thu hồi. */
export const PARTNER_REASON_MAX_LENGTH = 500;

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

export interface PartnerFormValues {
  code?: string;
  name: string;
  contactName?: string | null;
  contactEmail?: string | null;
  contactPhone?: string | null;
  note?: string | null;
}

const blankToNull = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Đủ 5 trường: backend ghi đè cả trường bị bỏ trống (gửi `null`). */
export const toSavePartnerInfo = (values: PartnerFormValues): SavePartnerInfoDto => ({
  name: values.name.trim(),
  contactName: blankToNull(values.contactName),
  contactEmail: blankToNull(values.contactEmail),
  contactPhone: blankToNull(values.contactPhone),
  note: blankToNull(values.note)
});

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

/* ---------- Credential ---------- */

export const MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT = 2;
export const MAX_CREDENTIAL_GRACE_HOURS = 168;
export const DEFAULT_CREDENTIAL_GRACE_HOURS = 24;
export const MAX_ALLOWED_IPS = 20;

export type PartnerCredentialState = "active" | "grace" | "expired" | "revoked";

export const CREDENTIAL_STATE_LABEL: Record<PartnerCredentialState, string> = {
  active: "Hiệu lực",
  grace: "Đang chuyển tiếp",
  expired: "Hết hạn",
  revoked: "Đã thu hồi"
};

export const CREDENTIAL_STATE_COLOR: Record<PartnerCredentialState, string> = {
  active: "success",
  grace: "gold",
  expired: "default",
  revoked: "error"
};

/** Hiệu lực / đang chuyển tiếp (đã thay, bản cũ còn dùng đến `expiresAt`) / hết hạn / đã thu hồi. */
export const getCredentialState = (
  credential: Pick<PartnerCredential, "status" | "usable" | "replacedById" | "expiresAt">
): PartnerCredentialState => {
  if (credential.status === "REVOKED") return "revoked";
  if (!credential.usable) return "expired";
  if (credential.replacedById !== null || credential.expiresAt) return "grace";
  return "active";
};

export interface CredentialActions {
  /** Thay: chỉ credential đang hiệu lực, chưa bị thay, thuộc môi trường của máy chủ này. */
  canRotate: boolean;
  /** Sửa IP: credential còn dùng được (backend từ chối khi đã thu hồi). */
  canEditIps: boolean;
  canRevoke: boolean;
}

export const getCredentialActions = (
  credential: PartnerCredential,
  serverEnvironment: PartnerEnvironment | null
): CredentialActions => {
  const state = getCredentialState(credential);
  return {
    canRotate: state === "active" && credential.environment === serverEnvironment,
    canEditIps: state === "active" || state === "grace",
    canRevoke: credential.status === "ACTIVE"
  };
};

/** Số credential còn dùng được của một môi trường (giới hạn 2 / môi trường). */
export const countUsableCredentials = (
  credentials: PartnerCredential[],
  environment: PartnerEnvironment | null
) =>
  environment
    ? credentials.filter((item) => item.environment === environment && item.usable).length
    : 0;

/** Secret chỉ hiện 4 ký tự cuối. */
export const maskSecretHint = (hint: string) => `••••${hint}`;

/* ---------- Danh sách IP (cùng quy tắc với backend `parseAllowlist`) ---------- */

const IPV4_PATTERN = /^(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)(\.(25[0-5]|2[0-4]\d|1\d\d|[1-9]?\d)){3}$/;

const isIpv6 = (value: string) => {
  if (!value.includes(":") || !/^[0-9a-fA-F:.]+$/.test(value)) return false;
  try {
    new URL(`http://[${value}]/`);
    return true;
  } catch {
    return false;
  }
};

/** IPv4, IPv4 CIDR /8–/32 hoặc IPv6 (không CIDR). */
export const isValidAllowlistEntry = (entry: string) => {
  const [address, prefix, ...rest] = entry.trim().split("/");
  if (rest.length > 0) return false;
  if (prefix === undefined) return IPV4_PATTERN.test(address) || isIpv6(address);
  const bits = Number(prefix);
  return IPV4_PATTERN.test(address) && /^\d{1,2}$/.test(prefix) && bits >= 8 && bits <= 32;
};

export interface ParsedAllowlist {
  entries: string[];
  invalid: string[];
  tooMany: boolean;
}

/** Ô nhập: mỗi dòng một mục (chấp nhận cả dấu phẩy, chấm phẩy, khoảng trắng); bỏ trùng. */
export const parseAllowlistInput = (value: string | undefined): ParsedAllowlist => {
  const entries = [
    ...new Set(
      (value ?? "")
        .split(/[\s,;]+/)
        .map((item) => item.trim().toLowerCase())
        .filter(Boolean)
    )
  ];
  return {
    entries,
    invalid: entries.filter((entry) => !isValidAllowlistEntry(entry)),
    tooMany: entries.length > MAX_ALLOWED_IPS
  };
};

export const validateAllowlistInput = (value: string | undefined): string | null => {
  const parsed = parseAllowlistInput(value);
  if (parsed.invalid.length)
    return `Không hợp lệ: ${parsed.invalid.join(", ")}. Mỗi dòng một IPv4, IPv4 CIDR (/8–/32) hoặc IPv6.`;
  if (parsed.tooMany) return `Tối đa ${MAX_ALLOWED_IPS} địa chỉ IP`;
  return null;
};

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

/** `3600` → `60 phút`; giá trị không chia hết cho 60 giữ đơn vị giây. */
export const formatTokenTtl = (seconds: number | null) => {
  if (seconds === null || seconds === undefined) return "—";
  if (seconds >= 60 && seconds % 60 === 0) return `${seconds / 60} phút`;
  return `${seconds} giây`;
};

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
  allowedIpsInvalid: "PARTNER_ALLOWED_IPS_INVALID",
  environmentNotConfigured: "PARTNER_ENVIRONMENT_NOT_CONFIGURED",
  schemaMissing: "PARTNER_SCHEMA_MISSING",
  validation: "VALIDATION_ERROR"
} as const;

export type PartnerErrorKind =
  | "permission"
  | "notFound"
  | "credentialNotFound"
  | "codeExists"
  | "nameExists"
  | "codeReserved"
  | "nameReserved"
  | "versionConflict"
  | "invalidTransition"
  | "credentialLimit"
  | "credentialRevoked"
  | "credentialNotUsable"
  | "environmentMismatch"
  | "allowedIpsInvalid"
  | "environmentNotConfigured"
  | "schemaMissing"
  | "validation"
  | "sessionExpired"
  | "unsupported"
  | "network"
  | "other";

export interface PartnerError {
  kind: PartnerErrorKind;
  message: string;
  /** Trường form nhận lỗi (mã / tên trùng hoặc dành riêng). */
  field?: "code" | "name";
  /** Mục IP không hợp lệ (`PARTNER_ALLOWED_IPS_INVALID`). */
  entries?: string[];
}

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const isPermissionAction = (value: unknown): value is PermissionAction =>
  typeof value === "string" && value in PERMISSION_ACTION_LABELS;

/** "Bạn không có quyền “Thêm” của mục “Thông tin kết nối đại lý”." theo `details` của 403. */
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

/** Thông báo tiếng Việt theo `code` ổn định của backend; lỗi không mã dùng câu chung, không lộ lỗi máy chủ. */
export const classifyPartnerError = (error: unknown, fallback: string): PartnerError => {
  if (axios.isAxiosError(error) && !error.response)
    return { kind: "network", message: `${fallback}. ${NETWORK_ERROR_HINT}` };

  const status = getApiErrorStatus(error);
  const code = getApiErrorCode(error);
  const details = asRecord(getApiErrorDetails(error));

  switch (code) {
    case PARTNER_ERROR_CODES.permission:
      return { kind: "permission", message: permissionMessage(details) };
    case PARTNER_ERROR_CODES.notFound:
      return { kind: "notFound", message: "Đại lý không còn tồn tại." };
    case PARTNER_ERROR_CODES.credentialNotFound:
      return {
        kind: "credentialNotFound",
        message: "Thông tin kết nối không còn tồn tại. Danh sách đã được tải lại."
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
        message: `Môi trường này đã có ${MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} thông tin kết nối còn hiệu lực: thu hồi bớt một thông tin kết nối trước.`
      };
    case PARTNER_ERROR_CODES.credentialRevoked:
      return { kind: "credentialRevoked", message: "Thông tin kết nối này đã bị thu hồi." };
    case PARTNER_ERROR_CODES.credentialNotUsable:
      return {
        kind: "credentialNotUsable",
        message:
          "Thông tin kết nối đã bị thu hồi, đã được thay hoặc đã hết thời gian chuyển tiếp: không thay được nữa."
      };
    case PARTNER_ERROR_CODES.environmentMismatch: {
      const environment = ENVIRONMENT_NAME[String(details.environment)] ?? "khác";
      return {
        kind: "environmentMismatch",
        message: `Thông tin kết nối thuộc môi trường ${environment}: hãy thao tác trên máy chủ của môi trường đó.`
      };
    }
    case PARTNER_ERROR_CODES.allowedIpsInvalid: {
      const entries = Array.isArray(details.entries)
        ? details.entries.filter((entry): entry is string => typeof entry === "string")
        : [];
      return {
        kind: "allowedIpsInvalid",
        entries,
        message: entries.length
          ? `Danh sách IP có mục không hợp lệ: ${entries.join(", ")}.`
          : "Danh sách IP có mục không hợp lệ."
      };
    }
    case PARTNER_ERROR_CODES.environmentNotConfigured:
      return {
        kind: "environmentNotConfigured",
        message:
          "Máy chủ chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT) nên chưa cấp được thông tin kết nối. Liên hệ quản trị hệ thống."
      };
    case PARTNER_ERROR_CODES.schemaMissing:
      return {
        kind: "schemaMissing",
        message:
          "Cơ sở dữ liệu của máy chủ chưa cài bảng Quản lý đại lý (migration 20261210_01). Liên hệ quản trị hệ thống."
      };
    case PARTNER_ERROR_CODES.validation:
      return {
        kind: "validation",
        message: `Dữ liệu không hợp lệ: ${getSafeApiErrorMessage(error, fallback)}`
      };
  }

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
  if (status === 422)
    return {
      kind: "validation",
      message: `Dữ liệu không hợp lệ: ${getSafeApiErrorMessage(error, fallback)}`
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
    "credentialLimit"
  ].includes(error.kind);
