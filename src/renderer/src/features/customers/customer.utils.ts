import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorMessage,
  getApiErrorStatus,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import { formatMoney, formatNumber } from "@renderer/lib/utils";
import type {
  CreateMemberCustomerDto,
  CustomerOrderChannel,
  CustomerResyncResult,
  CustomerSync,
  CustomerSyncLogItem,
  CustomerSyncState,
  CustomerTier,
  CustomerVoucherItem,
  MemberCustomer,
  MemberCustomerProfile,
  PermissionAction,
  U22Notice,
  UpdateMemberCustomerDto
} from "@shared/types";
import axios from "axios";
import dayjs, { type Dayjs } from "dayjs";

/* ---------- Đường dẫn + quyền ---------- */

export const CUSTOMERS_ROUTE = "/customers";
export const U22_REQUESTS_ROUTE = `${CUSTOMERS_ROUTE}/u22-requests`;
export const DELETED_CUSTOMERS_ROUTE = `${CUSTOMERS_ROUTE}/deleted`;
export const customerDetailPath = (id: number) => `${CUSTOMERS_ROUTE}/${id}`;

export const CUSTOMER_PERMISSION_KEY = "customers";
export const CUSTOMER_U22_PERMISSION_KEY = "customer_u22";
export const CUSTOMER_SYNC_PERMISSION_KEY = "customer_sync";
export const CUSTOMER_LOCK_PERMISSION_KEY = "customer_lock";
export const CUSTOMER_DELETE_PERMISSION_KEY = "customer_delete";
export const CUSTOMER_PASSWORD_PERMISSION_KEY = "customer_password";

export interface CustomerPermissions {
  canList: boolean;
  canView: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canListU22: boolean;
  canApproveU22: boolean;
  canViewSync: boolean;
  canResync: boolean;
  canLock: boolean;
  canDelete: boolean;
  canListDeleted: boolean;
  canRestore: boolean;
  canResetPassword: boolean;
}

/** Cùng quy tắc với backend: mỗi thao tác cần đúng quyền của nó, thiếu khoá thì không có quyền. */
export const resolveCustomerPermissions = (
  can: (permissionKey: string, action: PermissionAction) => boolean
): CustomerPermissions => ({
  canList: can(CUSTOMER_PERMISSION_KEY, "list"),
  canView: can(CUSTOMER_PERMISSION_KEY, "view"),
  canCreate: can(CUSTOMER_PERMISSION_KEY, "create"),
  canUpdate: can(CUSTOMER_PERMISSION_KEY, "update"),
  canListU22: can(CUSTOMER_U22_PERMISSION_KEY, "list"),
  canApproveU22: can(CUSTOMER_U22_PERMISSION_KEY, "approve"),
  canViewSync: can(CUSTOMER_SYNC_PERMISSION_KEY, "view"),
  canResync: can(CUSTOMER_SYNC_PERMISSION_KEY, "update"),
  canLock: can(CUSTOMER_LOCK_PERMISSION_KEY, "update"),
  canDelete: can(CUSTOMER_DELETE_PERMISSION_KEY, "delete"),
  canListDeleted: can(CUSTOMER_DELETE_PERMISSION_KEY, "list"),
  canRestore: can(CUSTOMER_DELETE_PERMISSION_KEY, "update"),
  canResetPassword: can(CUSTOMER_PASSWORD_PERMISSION_KEY, "update")
});

/* ---------- Nhãn ---------- */

export const EMPTY = "—";

export const TIER_COLOR: Record<CustomerTier, string> = {
  MEMBER: "default",
  U22: "blue",
  VIP: "gold",
  VVIP: "magenta"
};

/** Thẻ, bộ lọc và chi tiết đều đọc trạng thái qua đây. */
export const syncStateOf = ({ state, status }: Pick<CustomerSync, "state" | "status">) =>
  state ?? status;

export const SYNC_STATUS_LABEL: Record<CustomerSyncState, string> = {
  NOT_SYNCED: "Chưa đồng bộ",
  WAITING: "Chờ đồng bộ",
  RETRYING: "Đang thử lại",
  SYNCED: "Đã đồng bộ",
  NEEDS_ATTENTION: "Cần xử lý",
  INCOMPLETE: "Thiếu thông tin",
  NOT_APPLICABLE: "Không thuộc diện đồng bộ"
};

export const SYNC_STATUS_COLOR: Record<CustomerSyncState, string> = {
  NOT_SYNCED: "default",
  WAITING: "processing",
  RETRYING: "warning",
  SYNCED: "success",
  NEEDS_ATTENTION: "error",
  INCOMPLETE: "orange",
  NOT_APPLICABLE: "default"
};

export const ORDER_CHANNEL_LABEL: Record<CustomerOrderChannel, string> = {
  POS: "Tại quầy",
  KIOSK: "Kiosk",
  WEBSITE: "Website",
  APP: "Ứng dụng",
  ONLINE: "Online",
  PARTNER: "Đại lý"
};

export const VOUCHER_STATUS_LABEL: Record<CustomerVoucherItem["status"], string> = {
  UNUSED: "Chưa dùng",
  USED: "Đã dùng",
  EXPIRED: "Hết hạn",
  REVOKED: "Đã thu hồi"
};

export const VOUCHER_STATUS_COLOR: Record<CustomerVoucherItem["status"], string> = {
  UNUSED: "success",
  USED: "default",
  EXPIRED: "default",
  REVOKED: "error"
};

export const formatVoucherValue = ({ valueType, value, rewardText }: CustomerVoucherItem) => {
  if (valueType === "PERCENT") return `Giảm ${formatNumber(value ?? 0)}%`;
  if (valueType === "AMOUNT") return `Giảm ${formatMoney(value ?? 0)}`;
  if (valueType === "FREE_TICKET") return `${formatNumber(value ?? 1)} vé miễn phí`;
  return rewardText?.trim() || "Quà tặng";
};

export const formatPoints = (points: number) => `${points > 0 ? "+" : ""}${formatNumber(points)}`;

/* ---------- Ngày giờ ---------- */

/** `2005-06-15` → `15/06/2005`. */
export const formatDay = (value: string | null | undefined) =>
  value ? dayjs(value.slice(0, 10)).format("DD/MM/YYYY") : EMPTY;

const HAS_OFFSET = /(?:Z|[+-]\d{2}:\d{2})$/;

/** Backend trả giờ UTC (có `Z`) hoặc giờ treo tường của rạp (không có múi giờ): cả hai hiện theo giờ rạp. */
export const formatDateTime = (value: string | null | undefined) => {
  if (!value) return EMPTY;
  const time = HAS_OFFSET.test(value) ? dayjs(value).tz("Asia/Ho_Chi_Minh") : dayjs(value);
  return time.isValid() ? time.format("HH:mm DD/MM/YYYY") : EMPTY;
};

/* ---------- Đồng bộ CRM ---------- */

const FIELD_LABEL: Record<string, string> = {
  phone: "số điện thoại",
  email: "email",
  fullName: "họ và tên",
  birthDay: "ngày sinh",
  citizenId: "số CCCD",
  studentIdCard: "mã HSSV",
  address: "địa chỉ",
  cardCode: "mã thẻ"
};

const describeSyncCode = (code: string, field: string | null): string => {
  switch (code) {
    case "PHONE_IN_USE":
      return "Số điện thoại đang thuộc khách hàng khác trên CRM.";
    case "EMAIL_IN_USE":
      return "Email đang thuộc khách hàng khác trên CRM.";
    case "EMAIL_REQUIRED":
      return "CRM hiện chưa nhận khách hàng không có email.";
    case "MISSING_PHONE":
      return "Chưa có số điện thoại nên chưa gửi được sang CRM.";
    case "CRM_UNREACHABLE":
      return "Chưa kết nối được CRM. Hệ thống tự gửi lại.";
    case "CRM_UNAUTHORIZED":
      return "CRM từ chối kết nối của hệ thống. Vui lòng báo bộ phận kỹ thuật.";
    case "CRM_ERROR":
    case "INTERNAL_ERROR":
      return "CRM gặp lỗi khi nhận khách hàng này. Hệ thống tự gửi lại.";
    case "CARD_CODE_MISMATCH":
      return "Mã thẻ trên CRM khác mã thẻ tại NCC.";
    case "CARD_CODE_IN_USE":
      return "Mã thẻ này đang thuộc khách hàng khác trên CRM.";
    case "REQUIRED":
    case "TOO_LONG":
    case "INVALID_DATE":
      return `CRM không nhận ${FIELD_LABEL[field ?? ""] ?? "một thông tin"} của khách hàng này.`;
    default:
      return "CRM chưa nhận khách hàng này.";
  }
};

/** Việc cần làm của một khách hàng chưa đồng bộ xong; `null` khi không có gì cần nói. */
export const describeSync = (sync: CustomerSync): string | null => {
  const code = sync.errorCode ?? sync.warning;
  if (code) return describeSyncCode(code, sync.errorField);
  const state = syncStateOf(sync);
  if (state === "NOT_SYNCED")
    return "Khách hàng chưa có trên CRM. Hệ thống tự gửi khi hồ sơ có thay đổi.";
  if (state === "NOT_APPLICABLE") return "Chưa có hạng nên chưa gửi sang CRM. Không cần xử lý.";
  return null;
};

const SYNC_OUTCOME_LABEL: Record<string, string> = {
  CREATED: "Tạo mới trên CRM",
  UPDATED: "Cập nhật trên CRM",
  UNCHANGED: "CRM đã có thông tin này",
  RESTORED: "Khôi phục trên CRM",
  DELETED: "Đánh dấu đã xóa trên CRM",
  CONFLICT: "CRM chưa nhận",
  INVALID: "CRM chưa nhận",
  ERROR: "CRM gặp lỗi",
  RETRY: "Chưa gửi được",
  REQUESTED: "Yêu cầu đồng bộ lại",
  TIER_CHANGED: "Đổi hạng theo CRM",
  TIER_WOULD_CHANGE: "Hạng sẽ đổi khi bật đồng bộ hạng",
  TIER_MISMATCH: "Chưa cập nhật được hạng"
};

/** Vì sao hạng của CRM chưa được áp dụng: chỉ khi dữ liệu không tin được (hạng luôn theo CRM). */
const TIER_HOLD_REASON: Record<string, string> = {
  CARD_CODE_DIFFERS: "Mã thẻ trên CRM khác NCC",
  UNKNOWN_TIER: "CRM dùng hạng chưa hỗ trợ",
  UNKNOWN_LEVEL: "Hạng tại NCC chưa hỗ trợ"
};

/** Các tab của chi tiết khách hàng, theo thứ tự hiện. */
export const CUSTOMER_TAB_LABELS = {
  profile: "Hồ sơ và thẻ",
  tiers: "Lịch sử hạng",
  points: "Lịch sử điểm",
  orders: "Lịch sử mua vé",
  vouchers: "Voucher",
  locks: "Lịch sử khóa",
  sync: "Đồng bộ CRM"
} as const;
export type CustomerTabKey = keyof typeof CUSTOMER_TAB_LABELS;

const SYNC_CODE = /^[A-Z][A-Z0-9_]+$/;

/** Kết quả và chi tiết của một dòng lịch sử, không để lộ mã kỹ thuật. */
export const describeSyncLog = ({ outcome, detail }: CustomerSyncLogItem) => {
  const label = SYNC_OUTCOME_LABEL[outcome] ?? "Đồng bộ";
  if (!detail) return { label, detail: "" };
  if (outcome.startsWith("TIER_")) {
    const [, reason, rest] = detail.match(/^([A-Z0-9_]+): (.*)$/) ?? [null, null, detail];
    // Backend ghi "chưa có thẻ" cho khách chưa có hạng
    const text = rest.replaceAll("chưa có thẻ", "Chưa có hạng");
    const why = reason ? TIER_HOLD_REASON[reason] : undefined;
    return { label, detail: why ? `${why}. ${text}` : text };
  }
  const [code, ...fields] = detail.split(" ");
  if (!SYNC_CODE.test(code)) return { label, detail };
  return { label, detail: describeSyncCode(code, fields[0] ?? null) };
};

/* ---------- Đồng bộ lại ---------- */

export const RESYNC_RUNNING = "Đang đồng bộ dữ liệu khách hàng.";
const CRM_DOWN = "Không thể kết nối CRM. Vui lòng thử lại.";

const resyncProfileText = ({ profile, profileErrorCode }: CustomerResyncResult): string => {
  switch (profile) {
    case "SYNCED":
      return "Đã đồng bộ thông tin khách hàng.";
    case "IN_PROGRESS":
      return RESYNC_RUNNING;
    case "FAILED":
      return profileErrorCode === "CRM_UNAUTHORIZED"
        ? describeSyncCode(profileErrorCode, null)
        : CRM_DOWN;
    default:
      return profileErrorCode
        ? describeSyncCode(profileErrorCode, null)
        : "CRM chưa nhận thông tin khách hàng này.";
  }
};

const resyncLoyaltyText = ({ loyalty, crmTierCode }: CustomerResyncResult): string => {
  const tier = crmTierCode ?? "";
  switch (loyalty) {
    case "UPDATED":
      return `Đã đồng bộ hạng thành viên ${tier}.`;
    case "AGREED":
      return `Hạng thành viên ${tier} đã khớp với CRM.`;
    case "SHADOW":
      return "Hệ thống đang chạy thử đồng bộ hạng, chưa cập nhật hạng thành viên theo CRM.";
    case "MISMATCH":
      return "Chưa cập nhật được hạng thành viên vì thông tin khách trên CRM cần kiểm tra lại.";
    case "RESENT":
      return "Đã gửi lại quyền U22 sang CRM, hạng thành viên sẽ được cập nhật sau.";
    case "OFF":
      return "Hệ thống chưa bật đồng bộ hạng thành viên từ CRM.";
    case "NOT_READY":
      return "CRM chưa sẵn sàng đồng bộ hạng thành viên.";
    case "NOT_IN_CRM":
      return "CRM chưa có khách hàng này nên chưa đọc được hạng thành viên.";
    case "BUSY":
      return RESYNC_RUNNING;
    default:
      return CRM_DOWN;
  }
};

export interface ResyncNotice {
  type: "success" | "info" | "warning" | "error";
  content: string;
}

/**
 * Thông báo sau "Đồng bộ lại": mỗi chiều một câu, câu trùng chỉ nói một lần. Chỉ báo thành công khi hồ sơ đã sang CRM
 * và hạng đã đọc về xong; còn chiều nào đang chạy thì chỉ báo đang đồng bộ.
 */
export const describeResync = (
  result: CustomerResyncResult | undefined,
  fullName?: string
): ResyncNotice => {
  const prefix = fullName ? `${fullName}: ` : "";
  if (!result) return { type: "info", content: `${prefix}Đã gửi yêu cầu đồng bộ lại.` };
  const content =
    prefix + [...new Set([resyncProfileText(result), resyncLoyaltyText(result)])].join(" ");
  if (!result.completed) return { type: "info", content };
  const isTierDone = result.loyalty === "UPDATED" || result.loyalty === "AGREED";
  if (result.profile === "SYNCED" && isTierDone) return { type: "success", content };
  if (result.profile === "FAILED" && result.loyalty === "FAILED") return { type: "error", content };
  return { type: "warning", content };
};

/* ---------- U22 ---------- */

export const U22_NOTICE_LABEL: Record<U22Notice, string> = {
  MISSING_BIRTHDAY: "Chưa có ngày sinh",
  MISSING_ID_CARD: "Chưa có số CCCD",
  OVER_AGE: "Đã đủ 22 tuổi",
  ID_CARD_IN_USE: "CCCD đã có thẻ U22",
  NEAR_AGE_LIMIT: "Sắp đủ 22 tuổi",
  SAME_ID_CARD: "Trùng CCCD",
  SPENDING_TIER: "Giữ hạng hiện tại"
};

/** Thiếu điều kiện: backend từ chối duyệt, chỉ còn cách bổ sung hồ sơ hoặc từ chối. */
const U22_BLOCKING: ReadonlySet<U22Notice> = new Set([
  "MISSING_BIRTHDAY",
  "MISSING_ID_CARD",
  "OVER_AGE",
  "ID_CARD_IN_USE"
]);
export const isU22Blocking = (notice: U22Notice) => U22_BLOCKING.has(notice);
export const u22NoticeColor = (notice: U22Notice) => {
  if (isU22Blocking(notice)) return "error";
  return notice === "SPENDING_TIER" ? "default" : "warning";
};

export const REASON_MAX_LENGTH = 500;

/* ---------- Mật khẩu khách hàng (đặt lại tại quầy) ---------- */

/** Cùng quy tắc với Website, App và máy chủ: 6–128 ký tự, không chỉ gồm khoảng trắng. */
export const CUSTOMER_PASSWORD_MIN_LENGTH = 6;
export const CUSTOMER_PASSWORD_MAX_LENGTH = 128;

export const customerPasswordProblem = (password: string): string | null => {
  if (password.length < CUSTOMER_PASSWORD_MIN_LENGTH)
    return `Mật khẩu phải có ít nhất ${CUSTOMER_PASSWORD_MIN_LENGTH} ký tự.`;
  if (password.length > CUSTOMER_PASSWORD_MAX_LENGTH)
    return `Mật khẩu tối đa ${CUSTOMER_PASSWORD_MAX_LENGTH} ký tự.`;
  if (password.trim().length === 0) return "Mật khẩu không được chỉ gồm khoảng trắng.";
  return null;
};

export type PasswordStrength = "weak" | "medium" | "strong";

/**
 * Chỉ để gợi ý cho nhân viên, không chặn lưu: quy tắc bắt buộc là `customerPasswordProblem`. Mạnh = từ 10 ký tự và có
 * ít nhất 3 trong 4 loại (chữ thường, chữ hoa, số, ký tự đặc biệt).
 */
export const passwordStrength = (password: string): PasswordStrength => {
  const kinds = [/[a-z]/, /[A-Z]/, /\d/, /[^a-zA-Z\d]/].filter((pattern) =>
    pattern.test(password)
  ).length;
  if (password.length >= 10 && kinds >= 3) return "strong";
  if (password.length >= 8 && kinds >= 2) return "medium";
  return "weak";
};

export const PASSWORD_STRENGTH_LABEL: Record<PasswordStrength, string> = {
  weak: "Yếu",
  medium: "Trung bình",
  strong: "Mạnh"
};
/** Gợi ý để nhân viên chọn nhanh, vẫn sửa được. */
export const U22_REJECT_SUGGESTIONS = [
  "Thông tin không khớp giấy tờ",
  "Giấy tờ đã hết hạn",
  "Không xuất trình được giấy tờ",
  "Đã đủ 22 tuổi"
];

/* ---------- Form hồ sơ ---------- */

export interface CustomerFormValues {
  fullName: string;
  phone: string;
  email: string;
  birthDay: Dayjs | null;
  sex: boolean | null;
  idCard: string;
  studentIdCard: string;
  address: string;
}

export const CUSTOMER_FORM_FIELDS = [
  "fullName",
  "phone",
  "email",
  "birthDay",
  "sex",
  "idCard",
  "studentIdCard",
  "address"
] as const;
export type CustomerFormField = (typeof CUSTOMER_FORM_FIELDS)[number];

export const isCustomerFormField = (value: unknown): value is CustomerFormField =>
  (CUSTOMER_FORM_FIELDS as readonly unknown[]).includes(value);

export const toCustomerFormValues = (
  customer?: MemberCustomerProfile | null
): CustomerFormValues => ({
  fullName: customer?.fullName ?? "",
  phone: standardPhone(customer?.phone) ?? "",
  email: customer?.email ?? "",
  birthDay: customer?.birthDay ? dayjs(customer.birthDay) : null,
  // Thêm mới chọn sẵn Nam; khách cũ chưa khai giới tính thì để trống, không tự đoán
  sex: customer ? (customer.sex ?? null) : true,
  idCard: customer?.idCard ?? "",
  studentIdCard: customer?.studentIdCard ?? "",
  address: customer?.address ?? ""
});

const textOrNull = (value: string | null | undefined) => value?.trim() || null;

const toCreateDto = (values: CustomerFormValues): Required<CreateMemberCustomerDto> => ({
  fullName: values.fullName.trim(),
  phone: values.phone.trim(),
  email: textOrNull(values.email),
  birthDay: values.birthDay?.format("YYYY-MM-DD") ?? null,
  sex: values.sex ?? null,
  idCard: textOrNull(values.idCard),
  studentIdCard: textOrNull(values.studentIdCard),
  address: textOrNull(values.address)
});

export const toCreateCustomerDto = (values: CustomerFormValues): CreateMemberCustomerDto =>
  toCreateDto(values);

/**
 * Chỉ gửi ô nhân viên đã sửa: dữ liệu cũ chưa đúng định dạng ở ô khác không chặn việc lưu. SĐT so với giá trị đang lưu:
 * số cũ thiếu số 0 đầu hoặc viết kiểu 84 được gửi lại đúng như form đang hiện.
 */
export const toUpdateCustomerDto = (
  values: CustomerFormValues,
  baseline: MemberCustomer
): UpdateMemberCustomerDto => {
  const next = { ...toCreateDto(values), phone: standardPhone(values.phone.trim()) ?? "" };
  const before = {
    ...toCreateDto(toCustomerFormValues(baseline)),
    phone: baseline.phone?.trim() ?? ""
  };
  const changed = CUSTOMER_FORM_FIELDS.filter((field) => next[field] !== before[field]);
  return {
    revision: baseline.revision,
    ...Object.fromEntries(changed.map((field) => [field, next[field]]))
  };
};

export const hasCustomerChanges = (dto: UpdateMemberCustomerDto) => Object.keys(dto).length > 1;

/** Cùng quy tắc với backend: bỏ dấu cách, `+84`/`84` thành `0`. */
export const normalizePhone = (value: string) => {
  const digits = value.replace(/[\s.\-()]/g, "");
  if (digits.startsWith("+84")) return `0${digits.slice(3)}`;
  if (/^84\d{9}$/.test(digits)) return `0${digits.slice(2)}`;
  return /^[35789]\d{8}$/.test(digits) ? `0${digits}` : digits;
};

export const isValidPhone = (value: string) => /^0\d{9,10}$/.test(normalizePhone(value));

/** SĐT hiện trên màn hình: dữ liệu cũ thiếu số 0 đầu hoặc viết kiểu 84 thì hiện dạng chuẩn, số lạ giữ nguyên. */
export const standardPhone = (value: string | null | undefined) =>
  value && isValidPhone(value) ? normalizePhone(value) : (value ?? null);

export const isValidEmail = (value: string) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value.trim());
export const isValidIdCard = (value: string) =>
  /^[a-z0-9]{8,20}$/i.test(value.replace(/[\s.-]/g, ""));

/* ---------- Lỗi ---------- */

export type CustomerErrorKind =
  | "permission"
  | "notFound"
  | "invalid"
  | "changed"
  | "contactInUse"
  | "u22Handled"
  | "u22NotEligible"
  | "u22IdCardInUse"
  | "lockChanged"
  | "notApplicable"
  | "restoreConflict"
  | "restoreUnavailable"
  | "notReady"
  | "unsupported"
  | "network"
  | "other";

export interface CustomerError {
  kind: CustomerErrorKind;
  message: string;
  field?: CustomerFormField;
  /** Khách hàng đang dùng SĐT, email hoặc CCCD này. */
  customerId?: number;
}

const KIND_BY_CODE: Record<string, CustomerErrorKind> = {
  CUSTOMER_PERMISSION_DENIED: "permission",
  CUSTOMER_NOT_FOUND: "notFound",
  CUSTOMER_INVALID: "invalid",
  CUSTOMER_CHANGED: "changed",
  CUSTOMER_PHONE_IN_USE: "contactInUse",
  CUSTOMER_EMAIL_IN_USE: "contactInUse",
  CUSTOMER_U22_REQUEST_NOT_FOUND: "u22Handled",
  CUSTOMER_U22_NOT_ELIGIBLE: "u22NotEligible",
  CUSTOMER_U22_ID_CARD_IN_USE: "u22IdCardInUse",
  CUSTOMER_LOCK_UNCHANGED: "lockChanged",
  CUSTOMER_ACTION_NOT_APPLICABLE: "notApplicable",
  CUSTOMER_RESTORE_CONFLICT: "restoreConflict",
  CUSTOMER_RESTORE_UNAVAILABLE: "restoreUnavailable",
  CUSTOMER_MANAGEMENT_NOT_READY: "notReady",
  CUSTOMER_ACTION_NOT_READY: "notReady"
};

const readDetails = (error: unknown): { field?: CustomerFormField; customerId?: number } => {
  const details = getApiErrorDetails(error);
  if (!details || typeof details !== "object") return {};
  const { field, customerId } = details as Record<string, unknown>;
  return {
    field: isCustomerFormField(field) ? field : undefined,
    customerId: typeof customerId === "number" ? customerId : undefined
  };
};

/** Lỗi có mã `CUSTOMER_*` đã có câu tiếng Việt cho nhân viên; lỗi khác dùng câu chung, không hiện lỗi máy chủ. */
export const classifyCustomerError = (error: unknown, fallback: string): CustomerError => {
  if (axios.isAxiosError(error) && !error.response)
    return {
      kind: "network",
      message: `${fallback}. Không kết nối được máy chủ, vui lòng thử lại.`
    };

  const code = getApiErrorCode(error) ?? "";
  if (code.startsWith("CUSTOMER_"))
    return {
      kind: KIND_BY_CODE[code] ?? "other",
      message: getApiErrorMessage(error, fallback),
      ...readDetails(error)
    };

  const status = getApiErrorStatus(error);
  if (status === 403)
    return { kind: "permission", message: "Bạn không có quyền thực hiện thao tác này." };
  if (status === 404)
    return {
      kind: "unsupported",
      message: "Máy chủ đang kết nối chưa có chức năng Quản lý khách hàng."
    };
  if (status === 422)
    return { kind: "invalid", message: "Có thông tin chưa hợp lệ. Vui lòng kiểm tra lại." };
  return { kind: "other", message: getSafeApiErrorMessage(error, fallback) };
};

export const getCustomerErrorMessage = (error: unknown, fallback: string) =>
  classifyCustomerError(error, fallback).message;
