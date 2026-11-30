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

/** Giá trị một lần lưu "Cấu hình phụ thu vé": hai công tắc độc lập + giá vé gốc. */
export interface SurchargeConfigValues {
  enabled: boolean;
  baseTicketPrice: number | null;
  u22SurchargeEnabled: boolean;
}

export interface SurchargeConfigChange {
  key: keyof SurchargeConfigValues;
  label: string;
  before: string;
  after: string;
  /** Đổi giá bán (U22) ngay khi lưu, khác với báo cáo. */
  affectsSellingPrice: boolean;
}

export const SURCHARGE_CONFIG_LABELS: Record<keyof SurchargeConfigValues, string> = {
  enabled: "Phân chia doanh thu phụ thu",
  baseTicketPrice: "Giá vé gốc",
  u22SurchargeEnabled: "Phụ thu phim dài cho vé U22"
};

const formatSwitch = (value: boolean) => (value ? "Bật" : "Tắt");
const formatPrice = (value: number | null) =>
  value === null ? "Chưa thiết lập" : `${value.toLocaleString("vi-VN")}đ`;

/** Các trường thay đổi so với cấu hình đang áp dụng, theo thứ tự hiển thị (rỗng = không có gì để lưu). */
export const getConfigChanges = (
  saved: SurchargeConfigValues,
  draft: SurchargeConfigValues
): SurchargeConfigChange[] => {
  const changes: SurchargeConfigChange[] = [];
  const add = (key: keyof SurchargeConfigValues, before: string, after: string) =>
    changes.push({
      key,
      label: SURCHARGE_CONFIG_LABELS[key],
      before,
      after,
      affectsSellingPrice: key === "u22SurchargeEnabled"
    });
  if (saved.enabled !== draft.enabled)
    add("enabled", formatSwitch(saved.enabled), formatSwitch(draft.enabled));
  if ((saved.baseTicketPrice ?? null) !== (draft.baseTicketPrice ?? null))
    add("baseTicketPrice", formatPrice(saved.baseTicketPrice), formatPrice(draft.baseTicketPrice));
  if (saved.u22SurchargeEnabled !== draft.u22SurchargeEnabled)
    add(
      "u22SurchargeEnabled",
      formatSwitch(saved.u22SurchargeEnabled),
      formatSwitch(draft.u22SurchargeEnabled)
    );
  return changes;
};

export const isConfigChanged = (saved: SurchargeConfigValues, draft: SurchargeConfigValues) =>
  getConfigChanges(saved, draft).length > 0;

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
