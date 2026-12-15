// Logic thuần của tab "Cấu hình phụ thu vé" (Danh sách giá vé): giá trị form, so sánh thay đổi, kiểm tra hợp lệ.
// Không tính giá suất chiếu ở FE: giá cuối do backend (plan-pricing) quyết định.
import type { TicketSurchargeConfig, TicketSurchargeValues } from "@shared/types";

/** Cùng giới hạn với backend và CHECK constraint của migration 20261214_01. */
export const SURCHARGE_MAX_AMOUNT = 1_000_000;
export const LONG_FILM_MIN_DURATION_MIN = 1;
export const LONG_FILM_MIN_DURATION_MAX = 600;
/** Ghế đôi bán thành 2 vé: phụ thu cả cặp chia đều cho 2 vé. */
export const COUPLE_SEAT_TICKETS = 2;

export const SURCHARGE_AMOUNT_FIELDS = [
  "normalSeatSurcharge",
  "vipSeatSurcharge",
  "coupleSeatSurcharge",
  "normal3DSurcharge",
  "holiday3DSurcharge",
  "longFilmSurcharge"
] as const;

export const SURCHARGE_VALUE_FIELDS: (keyof TicketSurchargeValues)[] = [
  "isEnabled",
  ...SURCHARGE_AMOUNT_FIELDS,
  "longFilmMinDuration"
];

/** Trường của form: các giá trị + ngày bắt đầu áp dụng (backend có cột EffectiveFrom, migration 20261215_04). */
export type SurchargeField = keyof TicketSurchargeValues | "effectiveFrom";

export const SURCHARGE_FIELD_LABELS: Record<SurchargeField, string> = {
  isEnabled: "Tự động cộng phụ thu",
  effectiveFrom: "Ngày bắt đầu áp dụng",
  normalSeatSurcharge: "Phụ thu ghế thường",
  vipSeatSurcharge: "Phụ thu ghế VIP",
  coupleSeatSurcharge: "Phụ thu ghế đôi (cặp 2 vé)",
  normal3DSurcharge: "Phụ thu 3D ngày thường",
  holiday3DSurcharge: "Phụ thu 3D cuối tuần/ngày lễ",
  longFilmMinDuration: "Phim dài từ",
  longFilmSurcharge: "Phụ thu phim dài"
};

/**
 * Bản nháp của form: ô số có thể đang trống (`null`) khi người dùng xóa. `effectiveFrom`: YYYY-MM-DD, `null` khi chưa
 * chọn, `undefined` khi backend chưa hỗ trợ ngày bắt đầu áp dụng (khi đó form giữ hành vi cũ).
 */
export type SurchargeDraft = {
  isEnabled: boolean;
  effectiveFrom?: string | null;
} & Record<Exclude<keyof TicketSurchargeValues, "isEnabled">, number | null>;

export const toSurchargeDraft = (config: TicketSurchargeConfig): SurchargeDraft => ({
  isEnabled: config.isEnabled,
  effectiveFrom: config.effectiveFrom,
  normalSeatSurcharge: config.normalSeatSurcharge,
  vipSeatSurcharge: config.vipSeatSurcharge,
  coupleSeatSurcharge: config.coupleSeatSurcharge,
  normal3DSurcharge: config.normal3DSurcharge,
  holiday3DSurcharge: config.holiday3DSurcharge,
  longFilmMinDuration: config.longFilmMinDuration,
  longFilmSurcharge: config.longFilmSurcharge
});

/** Các trường khác giá trị đã lưu (thứ tự hiển thị). */
export const getChangedSurchargeFields = (
  saved: TicketSurchargeConfig,
  draft: SurchargeDraft
): SurchargeField[] => {
  const changed: SurchargeField[] = SURCHARGE_VALUE_FIELDS.filter(
    (field) => saved[field] !== draft[field]
  );
  if (draft.effectiveFrom !== undefined && (saved.effectiveFrom ?? null) !== draft.effectiveFrom) {
    changed.splice(1, 0, "effectiveFrom");
  }
  return changed;
};

const isWholeNumber = (value: unknown): value is number =>
  typeof value === "number" && Number.isInteger(value);

/** Thông báo lỗi của một ô, `null` khi hợp lệ. Cùng quy tắc với backend (400 `TICKET_SURCHARGE_INVALID_CONFIG`). */
export const validateSurchargeField = (
  field: Exclude<keyof TicketSurchargeValues, "isEnabled">,
  value: number | null | undefined
): string | null => {
  if (field === "longFilmMinDuration") {
    if (!isWholeNumber(value)) return "Nhập số phút";
    if (value < LONG_FILM_MIN_DURATION_MIN || value > LONG_FILM_MIN_DURATION_MAX) {
      return `Từ ${LONG_FILM_MIN_DURATION_MIN} đến ${LONG_FILM_MIN_DURATION_MAX} phút`;
    }
    return null;
  }
  if (!isWholeNumber(value)) return "Nhập mức phụ thu (có thể là 0)";
  if (value < 0) return "Không được âm";
  if (value > SURCHARGE_MAX_AMOUNT) return "Tối đa 1.000.000đ";
  if (field === "coupleSeatSurcharge" && value % COUPLE_SEAT_TICKETS !== 0) {
    return "Phải chia đều được cho 2 vé (số chẵn)";
  }
  return null;
};

export const getSurchargeErrors = (draft: SurchargeDraft) => {
  const errors = SURCHARGE_VALUE_FIELDS.filter((field) => field !== "isEnabled").reduce<
    Partial<Record<SurchargeField, string>>
  >((result, field) => {
    const message = validateSurchargeField(
      field as Exclude<keyof TicketSurchargeValues, "isEnabled">,
      draft[field] as number | null
    );
    if (message) result[field] = message;
    return result;
  }, {});
  // Bật phụ thu phải có ngày suất chiếu đầu tiên áp dụng (cùng quy tắc với backend).
  if (draft.effectiveFrom !== undefined && draft.isEnabled && !draft.effectiveFrom) {
    errors.effectiveFrom = "Chọn ngày bắt đầu áp dụng";
  }
  return errors;
};

/** Body PUT (chỉ gọi khi đã hợp lệ). */
export const toSurchargeUpdateDto = (draft: SurchargeDraft, version: number) => ({
  isEnabled: draft.isEnabled,
  normalSeatSurcharge: Number(draft.normalSeatSurcharge),
  vipSeatSurcharge: Number(draft.vipSeatSurcharge),
  coupleSeatSurcharge: Number(draft.coupleSeatSurcharge),
  normal3DSurcharge: Number(draft.normal3DSurcharge),
  holiday3DSurcharge: Number(draft.holiday3DSurcharge),
  longFilmMinDuration: Number(draft.longFilmMinDuration),
  longFilmSurcharge: Number(draft.longFilmSurcharge),
  ...(draft.effectiveFrom !== undefined ? { effectiveFrom: draft.effectiveFrom } : {}),
  version
});

/** 70000 → "70.000đ" (định dạng tiền của màn Danh sách giá vé). */
export const formatVnd = (value: number | null | undefined) =>
  value === null || value === undefined || Number.isNaN(value)
    ? "—"
    : `${Number(value).toLocaleString("vi-VN")}đ`;

/** "2027-01-01" → "01/01/2027". */
export const formatSurchargeDate = (value: string | null | undefined) =>
  value ? value.split("-").reverse().join("/") : "Chưa đặt";

export const formatSurchargeValue = (field: SurchargeField, value: unknown) => {
  if (field === "isEnabled") return value ? "Bật" : "Tắt";
  if (field === "effectiveFrom") return formatSurchargeDate(value as string | null);
  if (field === "longFilmMinDuration") return `${value ?? "—"} phút`;
  return formatVnd(value as number | null);
};

/** Phụ thu ghế đôi mỗi vé (để hiển thị gợi ý), `null` khi ô chưa hợp lệ. */
export const coupleSurchargePerTicket = (pairAmount: number | null | undefined) =>
  isWholeNumber(pairAmount) && pairAmount >= 0 && pairAmount % COUPLE_SEAT_TICKETS === 0
    ? pairAmount / COUPLE_SEAT_TICKETS
    : null;
