// Quy tắc tách doanh thu theo giá vé gốc (bản hiển thị; số liệu báo cáo do backend tính cho từng vé).
// Vé bán đúng giá niêm yết: giá ghế = giá vé - phụ thu phim dài; phần giá ghế vượt giá gốc là phụ thu ghế;
// doanh thu tính chia = phần còn lại (không bao giờ âm); chủ phim = doanh thu tính chia x tỷ lệ; NCC = phần còn lại.

export interface TicketSplitInput {
  seatPrice: number;
  filmSurcharge: number;
  baseTicketPrice: number;
  rate: number;
}

export interface TicketSplit {
  customerPays: number;
  shareable: number;
  seatSurcharge: number;
  filmSurcharge: number;
  totalSurcharge: number;
  nccRevenue: number;
  ownerRevenue: number;
}

export const splitTicket = ({
  seatPrice,
  filmSurcharge,
  baseTicketPrice,
  rate
}: TicketSplitInput): TicketSplit => {
  const seatSurcharge = Math.max(0, seatPrice - baseTicketPrice);
  const shareable = seatPrice - seatSurcharge;
  const ownerRevenue = shareable * rate;
  const customerPays = seatPrice + filmSurcharge;
  return {
    customerPays,
    shareable,
    seatSurcharge,
    filmSurcharge,
    totalSurcharge: seatSurcharge + filmSurcharge,
    nccRevenue: customerPays - ownerRevenue,
    ownerRevenue
  };
};

export interface BaseTicketPriceLimits {
  min: number;
  max: number;
  step: number;
}

export const DEFAULT_BASE_TICKET_PRICE_LIMITS: BaseTicketPriceLimits = {
  min: 1000,
  max: 1_000_000,
  step: 1000
};

/** Lỗi nhập (null = hợp lệ). Khi tắt, ô giá được phép trống nhưng nếu có nhập thì vẫn phải hợp lệ. */
export const validateBaseTicketPrice = (
  value: number | null | undefined,
  enabled: boolean,
  limits: BaseTicketPriceLimits = DEFAULT_BASE_TICKET_PRICE_LIMITS
): string | null => {
  if (value === null || value === undefined)
    return enabled ? "Nhập giá vé gốc trước khi bật." : null;
  if (!Number.isInteger(value) || value < limits.min || value > limits.max) {
    return `Giá vé gốc từ ${limits.min.toLocaleString("vi-VN")}đ đến ${limits.max.toLocaleString("vi-VN")}đ.`;
  }
  if (value % limits.step !== 0)
    return `Giá vé gốc phải là bội số của ${limits.step.toLocaleString("vi-VN")}đ.`;
  return null;
};

/** Giá trị đang sửa của "Cấu hình phân chia doanh thu": phân chia doanh thu (+ ngày bắt đầu) và công tắc U22. */
export interface SurchargeConfigValues {
  enabled: boolean;
  baseTicketPrice: number | null;
  /** YYYY-MM-DD; null = hôm nay. */
  effectiveDate: string | null;
  u22SurchargeEnabled: boolean;
}

type SplitValues = { enabled: boolean; baseTicketPrice: number | null };

/** Bối cảnh từ backend: hôm nay, phân chia đang áp dụng và chờ áp dụng. */
export interface SurchargeConfigContext {
  today: string;
  active: SplitValues | null;
  pending: (SplitValues & { effectiveDate: string }) | null;
}

export type ScheduleAction = "APPLY_NOW" | "SCHEDULE" | "RESCHEDULE" | "CANCEL_PENDING";

export const SCHEDULE_ACTION_LABELS: Record<ScheduleAction, string> = {
  APPLY_NOW: "Áp dụng ngay",
  SCHEDULE: "Lên lịch áp dụng",
  RESCHEDULE: "Thay đổi lịch áp dụng",
  CANCEL_PENDING: "Hủy lịch chờ áp dụng"
};

export interface SurchargeConfigChange {
  key: keyof SurchargeConfigValues | "scheduleAction";
  label: string;
  before: string;
  after: string;
  /** Đổi giá bán (U22) ngay khi lưu, khác với báo cáo. */
  affectsSellingPrice: boolean;
}

export const SURCHARGE_CONFIG_LABELS: Record<
  keyof SurchargeConfigValues | "scheduleAction",
  string
> = {
  enabled: "Phân chia doanh thu phụ thu",
  baseTicketPrice: "Giá vé gốc",
  effectiveDate: "Ngày bắt đầu áp dụng",
  u22SurchargeEnabled: "Phụ thu cho vé U22",
  scheduleAction: "Thao tác"
};

const OFF: SplitValues = { enabled: false, baseTicketPrice: null };
const sameSplit = (left: SplitValues, right: SplitValues) =>
  left.enabled === right.enabled &&
  (left.baseTicketPrice ?? null) === (right.baseTicketPrice ?? null);
const formatSwitch = (value: boolean) => (value ? "Bật" : "Tắt");
const formatPrice = (value: number | null) =>
  value === null ? "Chưa thiết lập" : `${value.toLocaleString("vi-VN")}đ`;
export const formatDay = (value: string | null) =>
  value ? value.split("-").reverse().join("/") : "Chưa thiết lập";

/** Kết quả lưu phần phân chia doanh thu (cùng quy tắc với backend `planSplitSave`). */
export const planSplitDraft = (draft: SurchargeConfigValues, context: SurchargeConfigContext) => {
  const active = context.active ?? OFF;
  const { pending, today } = context;
  if (sameSplit(draft, active) || (!draft.enabled && !active.enabled)) {
    const changed = !!pending || !sameSplit(draft, active);
    return { changed, effectiveDate: today, action: pending ? ("CANCEL_PENDING" as const) : null };
  }
  const start = draft.effectiveDate && draft.effectiveDate > today ? draft.effectiveDate : today;
  if (pending && sameSplit(draft, pending) && pending.effectiveDate === start) {
    return { changed: false, effectiveDate: start, action: null };
  }
  const action: ScheduleAction =
    start === today ? "APPLY_NOW" : pending ? "RESCHEDULE" : "SCHEDULE";
  return { changed: true, effectiveDate: start, action };
};

/** Các thay đổi sẽ lưu (rỗng = không có gì để lưu), so với kế hoạch đang sửa `saved`. */
export const getConfigChanges = (
  saved: SurchargeConfigValues,
  draft: SurchargeConfigValues,
  context: SurchargeConfigContext
): SurchargeConfigChange[] => {
  const changes: SurchargeConfigChange[] = [];
  const add = (key: SurchargeConfigChange["key"], before: string, after: string) =>
    before !== after &&
    changes.push({
      key,
      label: SURCHARGE_CONFIG_LABELS[key],
      before,
      after,
      affectsSellingPrice: key === "u22SurchargeEnabled"
    });
  const split = planSplitDraft(draft, context);
  if (split.changed) {
    add("enabled", formatSwitch(saved.enabled), formatSwitch(draft.enabled));
    add("baseTicketPrice", formatPrice(saved.baseTicketPrice), formatPrice(draft.baseTicketPrice));
    add("effectiveDate", formatDay(saved.effectiveDate), formatDay(split.effectiveDate));
    if (split.action) add("scheduleAction", "", SCHEDULE_ACTION_LABELS[split.action]);
  }
  add(
    "u22SurchargeEnabled",
    formatSwitch(saved.u22SurchargeEnabled),
    formatSwitch(draft.u22SurchargeEnabled)
  );
  return changes;
};

export const isConfigChanged = (
  saved: SurchargeConfigValues,
  draft: SurchargeConfigValues,
  context: SurchargeConfigContext
) => getConfigChanges(saved, draft, context).length > 0;

/** Nhãn của lý do vé giữ cách chia cũ (mã từ backend). */
export const UNALLOCATED_REASON_LABELS: Record<string, string> = {
  POLICY_DISCOUNT: "Vé giảm giá chính sách tại quầy (trẻ em, người cao tuổi, người khuyết tật...)",
  OTHER_DISCOUNT: "Vé giảm giá khác (voucher, khuyến mại...)",
  UNIFORM_PRICE: "Suất đồng giá",
  UNVERIFIED_PRICE: "Suất có giá chưa được xác minh (tạo trước khi áp dụng)",
  NO_SURCHARGE_SNAPSHOT: "Suất chưa có dữ liệu định giá",
  STALE_SURCHARGE_SNAPSHOT: "Suất bị sửa giá/phim ngoài hệ thống sau khi định giá",
  U22_MULTI_TICKET: "Đơn U22 nhiều vé",
  NO_LIST_PRICE: "Vé không có giá niêm yết",
  SURCHARGE_ABOVE_PRICE: "Giá vé không khớp dữ liệu định giá suất"
};

/** Trường tách doanh thu của một dòng báo cáo; backend cũ (chưa có trường) = chia toàn bộ doanh thu. */
export interface SharingSplitFields {
  shareableRevenue: number;
  seatSurcharge: number;
  filmSurcharge: number;
  totalSurcharge: number;
  unallocatedRevenue: number;
  unallocatedTickets: number;
}

export const toSharingSplitFields = (row: {
  totalRevenue: number;
  shareableRevenue?: number | null;
  seatSurcharge?: number | null;
  filmSurcharge?: number | null;
  unallocatedRevenue?: number | null;
  unallocatedTickets?: number | null;
}): SharingSplitFields => {
  const seatSurcharge = Number(row.seatSurcharge ?? 0);
  const filmSurcharge = Number(row.filmSurcharge ?? 0);
  return {
    shareableRevenue: Number(row.shareableRevenue ?? row.totalRevenue ?? 0),
    seatSurcharge,
    filmSurcharge,
    totalSurcharge: seatSurcharge + filmSurcharge,
    unallocatedRevenue: Number(row.unallocatedRevenue ?? 0),
    unallocatedTickets: Number(row.unallocatedTickets ?? 0)
  };
};

export const addSharingSplitFields = (
  left: SharingSplitFields,
  right: SharingSplitFields
): SharingSplitFields => ({
  shareableRevenue: left.shareableRevenue + right.shareableRevenue,
  seatSurcharge: left.seatSurcharge + right.seatSurcharge,
  filmSurcharge: left.filmSurcharge + right.filmSurcharge,
  totalSurcharge: left.totalSurcharge + right.totalSurcharge,
  unallocatedRevenue: left.unallocatedRevenue + right.unallocatedRevenue,
  unallocatedTickets: left.unallocatedTickets + right.unallocatedTickets
});
