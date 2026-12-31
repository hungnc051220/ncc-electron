/** Khách hàng thành viên của `GET/POST/PATCH /api/pos/customers`. `CustomerPosProps` là hồ sơ dùng khi quẹt thẻ bán vé. */

export const CUSTOMER_TIERS = ["MEMBER", "U22", "VIP", "VVIP"] as const;
export type CustomerTier = (typeof CUSTOMER_TIERS)[number];

export type CustomerSyncStatus =
  | "NOT_SYNCED"
  | "WAITING"
  | "RETRYING"
  | "SYNCED"
  | "NEEDS_ATTENTION"
  | "INCOMPLETE";
/** `NOT_APPLICABLE`: chưa là thành viên và chưa từng gửi sang CRM, không có gì phải làm. */
export type CustomerSyncState = CustomerSyncStatus | "NOT_APPLICABLE";

/** Quyền U22 tách khỏi hạng: khách VIP vẫn có thể `ACTIVE`. */
export type CustomerU22Status = "NONE" | "PENDING" | "ACTIVE" | "EXPIRED";

export interface CustomerU22 {
  status: CustomerU22Status;
  /** Sinh nhật 22 tuổi (`YYYY-MM-DD`): ngày đầu tiên không còn quyền. */
  validUntil: string | null;
}

export interface CustomerSync {
  status: CustomerSyncStatus;
  /** CRM đã có hồ sơ chưa; tư cách thành viên xem ở `tier`. Backend cũ chỉ trả `status`. */
  state?: CustomerSyncState;
  errorCode: string | null;
  errorField: string | null;
  warning: string | null;
  /** Khách đang dùng cùng SĐT/email trên CRM. */
  conflictCustomerId: number | null;
  lastSyncedAt: string | null;
}

export interface MemberCustomerListItem {
  id: number;
  fullName: string;
  phone: string | null;
  email: string | null;
  birthDay: string | null;
  idCardMasked: string | null;
  studentIdCardMasked: string | null;
  cardCode: string | null;
  /** `null`: chưa là thành viên, dù có thể đã có mã thẻ. */
  tier: CustomerTier | null;
  tierName: string | null;
  u22: CustomerU22;
  /** Điểm CRM; `null`: chưa đọc được. */
  points: number | null;
  cardIssuedOn: string | null;
  active: boolean;
  /** Nhân viên đã khóa: không đăng nhập, không mua vé bằng tài khoản này. Khác `active` của dữ liệu cũ. */
  locked: boolean;
  sync: CustomerSync;
}

export type U22Notice =
  | "MISSING_BIRTHDAY"
  | "MISSING_ID_CARD"
  | "OVER_AGE"
  /** CCCD này đã được duyệt U22 ở khách hàng khác. */
  | "ID_CARD_IN_USE"
  | "NEAR_AGE_LIMIT"
  | "SAME_ID_CARD"
  | "SPENDING_TIER";

export interface U22RequestInfo {
  age: number | null;
  submittedAt: string | null;
  notices: U22Notice[];
  sameIdCardCustomerId: number | null;
}

/** Hồ sơ đầy đủ (CCCD/HSSV không che) chung cho chi tiết và yêu cầu U22. */
export interface MemberCustomerProfile extends MemberCustomerListItem {
  sex: boolean | null;
  idCard: string | null;
  studentIdCard: string | null;
  address: string | null;
  /** Gửi lại khi lưu hoặc duyệt: hồ sơ đã đổi thì backend trả 409. */
  revision: string;
}

export interface U22Request extends MemberCustomerProfile {
  u22Request: U22RequestInfo;
}

export interface CustomerU22Review {
  id: number;
  status: "PENDING" | "APPROVED" | "REJECTED";
  /** LEGACY: đã giữ hạng U22 từ trước khi có lịch sử duyệt. */
  source: "FORM" | "LEGACY";
  submittedAt: string | null;
  validUntil: string | null;
  reason: string | null;
  reviewedAt: string | null;
  reviewedByName: string | null;
}

/** Một lần khóa; `unlockedAt` là `null` khi tài khoản vẫn đang khóa. */
export interface CustomerLock {
  id: number;
  lockReason: string;
  lockedAt: string;
  lockedByName: string;
  unlockReason: string | null;
  unlockedAt: string | null;
  unlockedByName: string | null;
}

export interface MemberCustomer extends MemberCustomerProfile {
  lastActivityAt: string | null;
  cardIssuedAt: string | null;
  tierChangedAt: string | null;
  /** Mã thẻ trên CRM khi khác mã của NCC. */
  crmCardCode: string | null;
  legacyPointReward: number;
  legacyPointCard: number;
  u22Reviews: CustomerU22Review[];
  /** Mới nhất trước. */
  locks: CustomerLock[];
  u22Request: U22RequestInfo | null;
  nextSyncAttemptAt: string | null;
}

/** Chiều NCC → CRM của "Đồng bộ lại". */
export type CustomerProfileResync = "SYNCED" | "IN_PROGRESS" | "REJECTED" | "INCOMPLETE" | "FAILED";

/** Chiều CRM → NCC: hạng đọc lại theo đúng quy tắc của đồng bộ tự động. */
export type CustomerLoyaltyResync =
  | "UPDATED"
  | "AGREED"
  | "SHADOW"
  | "MISMATCH"
  | "RESENT"
  | "OFF"
  | "NOT_READY"
  | "NOT_IN_CRM"
  | "BUSY"
  | "FAILED";

/** Kết quả riêng của từng chiều; `completed` là `false` khi còn một chiều đang chạy. */
export interface CustomerResyncResult {
  profile: CustomerProfileResync;
  profileErrorCode: string | null;
  loyalty: CustomerLoyaltyResync;
  crmTierCode: string | null;
  completed: boolean;
}

/** Backend cũ chỉ trả chi tiết khách hàng, không có `resync`. */
export interface MemberCustomerResync extends MemberCustomer {
  resync?: CustomerResyncResult;
}

export interface CustomerPage<T> {
  data: T[];
  total: number;
  current: number;
  pageSize: number;
  pageCount: number;
}

export interface CustomerPageQuery {
  current: number;
  pageSize: number;
}

export type CustomerSort =
  | "id.desc"
  | "fullName.asc"
  | "fullName.desc"
  | "cardIssuedAt.desc"
  | "cardIssuedAt.asc";

export interface CustomerListQuery extends CustomerPageQuery {
  keyword?: string;
  tier?: CustomerTier | "NONE";
  active?: boolean;
  locked?: boolean;
  syncStatus?: CustomerSyncState;
  sort?: CustomerSort;
}

export interface U22RequestQuery extends CustomerPageQuery {
  keyword?: string;
}

export interface CustomerSummary {
  u22Pending: number | null;
  needsAttention: number | null;
}

export interface CustomerDuplicateQuery {
  phone?: string;
  email?: string;
  idCard?: string;
  exceptId?: number;
}

export interface CustomerDuplicate {
  field: "phone" | "email" | "idCard";
  id: number;
  fullName: string;
  cardCode: string | null;
  tier: CustomerTier | null;
}

export interface CreateMemberCustomerDto {
  fullName: string;
  phone: string;
  email?: string | null;
  birthDay?: string | null;
  sex?: boolean | null;
  idCard?: string | null;
  studentIdCard?: string | null;
  address?: string | null;
}

export interface UpdateMemberCustomerDto extends Partial<CreateMemberCustomerDto> {
  revision: string;
}

export interface CustomerLoyalty {
  /** SAVED: chưa đọc được CRM, đây là số liệu lúc `readAt`. */
  source: "CRM" | "SAVED";
  readAt: string | null;
  tierCode: string | null;
  points: number | null;
  spendingYear: number | null;
  yearSpending: number | null;
  nextTierName: string | null;
  nextTierThreshold: number | null;
  remainingToNextTier: number | null;
  /** Ngày cuối được giữ hạng dù chi tiêu không đủ, do NCC duyệt. Backend cũ không trả trường này. */
  tierHeldUntil?: string | null;
}

export interface CustomerTierHistoryItem {
  id: number;
  oldTierCode: string | null;
  tierCode: string;
  changedAt: string;
  reason: string | null;
  yearSpending: number;
  reverted: boolean;
}

export interface CustomerPointItem {
  id: number;
  points: number;
  balance: number;
  reason: string | null;
  orderId: number | null;
  status: "PENDING" | "APPROVED" | "REJECTED";
  createdAt: string;
}

export type CustomerOrderChannel = "POS" | "KIOSK" | "WEBSITE" | "APP" | "ONLINE" | "PARTNER";

export interface CustomerOrderItem {
  id: number;
  barCode: string | null;
  boughtAt: string | null;
  filmName: string | null;
  roomName: string | null;
  showTime: string | null;
  seats: string | null;
  orderTotal: number;
  orderDiscount: number;
  voucherCode: string | null;
  status: "COMPLETED" | "CANCELLED";
  channel: CustomerOrderChannel;
}

export interface CustomerVoucherItem {
  id: number;
  codeMasked: string;
  name: string;
  valueType: "PERCENT" | "AMOUNT" | "FREE_TICKET" | "GIFT";
  value: number | null;
  rewardText: string | null;
  status: "UNUSED" | "USED" | "EXPIRED" | "REVOKED";
  assignedAt: string;
  expiresAt: string | null;
  usedAt: string | null;
  usedOrderId: number | null;
}

export interface CustomerSyncLogItem {
  id: number;
  direction: "TO_CRM" | "FROM_CRM";
  outcome: string;
  detail: string | null;
  attempt: number | null;
  actorName: string | null;
  createdAt: string;
}

/** Các bảng lịch sử phân trang trong chi tiết khách hàng. */
export interface CustomerHistoryItems {
  tierHistory: CustomerTierHistoryItem;
  points: CustomerPointItem;
  orders: CustomerOrderItem;
  vouchers: CustomerVoucherItem;
  syncLogs: CustomerSyncLogItem;
}
export type CustomerHistoryKind = keyof CustomerHistoryItems;

/* ---------- Xóa khách hàng, đặt lại mật khẩu (quyền customer_delete, customer_password) ---------- */

export type CustomerDeleteWarningCode =
  | "PENDING_ORDER"
  | "REFUND_PENDING"
  | "UPCOMING_TICKET"
  | "CRM_UNAVAILABLE"
  | "POINTS"
  | "VOUCHER"
  | "TIER"
  | "U22"
  | "U22_PENDING";

/** Điều nhân viên cần biết trước khi xóa (không chặn xóa); câu tiếng Việt của máy chủ hiện nguyên văn. */
export interface CustomerDeleteWarning {
  code: CustomerDeleteWarningCode | string;
  message: string;
}

export interface CustomerDeleteCheck {
  customerId: number;
  fullName: string;
  cardCode: string | null;
  /** Gửi lại khi xóa: hồ sơ vừa đổi ở nơi khác thì máy chủ từ chối. */
  revision: string;
  warnings: CustomerDeleteWarning[];
  checkedAt: string;
}

export interface CustomerDeleted {
  id: number;
  deletedAt: string;
  /** Cảnh báo lúc xóa, đã lưu vào lịch sử hoạt động. */
  warnings: CustomerDeleteWarning[];
}

export interface DeleteMemberCustomerDto {
  reason: string;
  revision: string;
}

/** Mật khẩu chỉ đi trong body tới máy chủ, không lưu ở đâu trên máy POS. */
export interface ResetCustomerPasswordDto {
  password: string;
  confirmPassword: string;
  reason: string;
  revision: string;
}

/* ---------- Khách hàng đã xóa (quyền customer_delete: list = xem, update = khôi phục) ---------- */

export type DeletedCustomerStatus = "DELETED" | "RESTORED" | "ALL";

export interface DeletedCustomerQuery extends CustomerPageQuery {
  keyword?: string;
  status?: DeletedCustomerStatus;
}

/** Một lần xóa có cảnh báo. SĐT, email, tên đăng nhập là giá trị trước khi xóa (khôi phục sẽ trả lại). */
export interface DeletedCustomer {
  deletionId: number;
  customerId: number;
  fullName: string | null;
  cardCode: string | null;
  oldPhone: string | null;
  oldEmail: string | null;
  oldUsername: string | null;
  reason: string;
  warnings: CustomerDeleteWarning[];
  deletedAt: string;
  deletedByName: string;
  restoredAt: string | null;
  restoredByName: string | null;
  restoreReason: string | null;
  /** Còn đang xóa và là lần xóa mới nhất của khách. */
  restorable: boolean;
}

export interface CustomerRestoreConflict {
  field: "phone" | "email" | "username" | "idCard" | "cardCode" | string;
  customerId: number;
  message: string;
}

export interface CustomerRestoreCheck extends DeletedCustomer {
  conflicts: CustomerRestoreConflict[];
  canRestore: boolean;
}
