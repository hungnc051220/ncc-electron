// Giá khi thêm ca chiếu (V3.2): lý do giá theo cấu hình từng ngày, lỗi tra giá rõ ràng (không bao giờ dùng 0đ),
// trạng thái sẵn sàng lưu, và xử lý 409 `PRICING_STALE`.
import {
  getApiErrorCode,
  getApiErrorDetails,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import { formatNumber } from "@renderer/lib/utils";
import type { PlanPricingProps, PlanScreeningPriceMode, PricingStaleDetails } from "@shared/types";

const BASE_TYPE_LABELS: Record<number, string> = { 1: "Ngày thường", 2: "Cuối tuần" };

/**
 * Loại ngày và lý do giá từ plan-pricing (contract V3.2 mục 3), vd. "Ngày lễ: Ngày văn hóa — áp dụng giá ngày lễ"
 * hoặc "Ngày lễ: Phụ nữ Việt Nam — theo giá ngày thường". Backend cũ (không có `pricingReason`) → `null`: không khẳng
 * định điều backend chưa xác nhận.
 */
const getPlanDayReason = (pricing: PlanPricingProps): string | null => {
  if (!pricing.pricingReason) return null;
  const baseLabel = BASE_TYPE_LABELS[pricing.baseDateTypeId ?? 0] ?? "Phân loại gốc";
  const holidayName = pricing.holidayName?.trim() ? `: ${pricing.holidayName.trim()}` : "";
  if (pricing.pricingReason === "HOLIDAY") return `Ngày lễ${holidayName} — áp dụng giá ngày lễ`;
  if (pricing.isHoliday) return `Ngày lễ${holidayName} — theo giá ${baseLabel.toLowerCase()}`;
  return `${baseLabel} — giá theo phân loại ngày`;
};

/** Thông báo cho các lỗi tra giá nghiệp vụ (400/503 của plan-pricing); không fallback giá 0đ. */
const PLAN_PRICING_ERROR_MESSAGES: Record<string, string> = {
  PRICING_DAY_PART_AMBIGUOUS:
    "Có nhiều khung giờ cùng chứa giờ chiếu này. Cần sửa cấu hình khung giờ trước khi lập suất.",
  PRICING_DAY_PART_NOT_CONFIGURED: "Chưa có khung giờ nào chứa giờ chiếu này.",
  PRICING_DATE_NOT_CONFIGURED: "Ngày chiếu chưa có trong Danh sách ngày.",
  PRICE_NOT_CONFIGURED: "Phòng/phiên bản này chưa có giá vé cho khung giờ đã chọn.",
  PRICING_TIME_INVALID: "Giờ chiếu không hợp lệ.",
  HOLIDAY_PRICE_MODE_UNAVAILABLE:
    "Không đọc được giá vé áp dụng của ngày lễ này (cơ sở dữ liệu chưa được cập nhật cấu trúc V3.2 hoặc lỗi đọc).",
  TICKET_SURCHARGE_CONFIG_UNAVAILABLE:
    "Không đọc được Cấu hình phụ thu vé nên chưa tính được giá (không dùng giá thiếu phụ thu).",
  TICKET_SURCHARGE_DAY_GROUP_UNKNOWN:
    "Không xác định được nhóm ngày để tính phụ thu phim 3D. Kiểm tra Lịch áp giá của ngày chiếu."
};

const SEAT_KIND_LABELS: Record<string, string> = {
  NORMAL: "Ghế thường",
  VIP: "Ghế VIP",
  COUPLE: "Ghế đôi"
};
const SEAT_KIND_ORDER = ["NORMAL", "VIP", "COUPLE"];

export type PlanPriceBreakdownRow = {
  code: string;
  label: string;
  basePrice: number;
  seatSurcharge: number;
  versionSurcharge: number;
  durationSurcharge: number;
  finalPrice: number;
  /** Ghế đôi: giá cả cặp 2 vé (chỉ để hiển thị). */
  pairPrice: number | null;
  surchargeApplicable: boolean;
};

/**
 * Dòng chi tiết giá theo loại ghế từ `priceBreakdown` của plan-pricing (chỉ khi backend tính theo Cấu hình phụ thu
 * vé). FE chỉ hiển thị số backend trả về, không tự cộng. Backend cũ / cơ chế cũ → mảng rỗng.
 */
export const getPlanPriceBreakdownRows = (
  pricing?: PlanPricingProps | null
): PlanPriceBreakdownRow[] => {
  if (pricing?.surchargeMode !== "CONFIG" || !pricing.priceBreakdown) return [];
  return Object.entries(pricing.priceBreakdown)
    .map(([code, item]) => ({
      code,
      label: (item.seatKind && SEAT_KIND_LABELS[item.seatKind]) || `Loại ghế ${code}`,
      basePrice: item.basePrice,
      seatSurcharge: item.seatSurcharge,
      versionSurcharge: item.versionSurcharge,
      durationSurcharge: item.durationSurcharge,
      finalPrice: item.finalPrice,
      pairPrice: item.seatKind === "COUPLE" ? item.finalPrice * 2 : null,
      surchargeApplicable: item.surchargeApplicable
    }))
    .sort((left, right) => {
      const leftKind = pricing.priceBreakdown?.[left.code]?.seatKind ?? "";
      const rightKind = pricing.priceBreakdown?.[right.code]?.seatKind ?? "";
      const leftIndex = SEAT_KIND_ORDER.indexOf(leftKind);
      const rightIndex = SEAT_KIND_ORDER.indexOf(rightKind);
      return (
        (leftIndex < 0 ? 99 : leftIndex) - (rightIndex < 0 ? 99 : rightIndex) ||
        left.code.localeCompare(right.code)
      );
    });
};

/**
 * Lỗi bảng giá theo ngày hiệu lực: thông báo của backend đã nêu tên bảng giá, ngày chiếu, loại ghế thiếu hoặc ngày
 * áp dụng phụ thu lệch, nên giữ nguyên.
 */
const PRICE_TABLE_ERROR_CODES = new Set([
  "PRICING_POLICY_INCOMPATIBLE",
  "PRICING_VERSION_INCOMPLETE",
  "PRICING_VERSION_UNAVAILABLE"
]);

/** Thông báo lỗi khi tra giá cho ca chiếu: ưu tiên mã nghiệp vụ, kèm "chưa thể lưu ca chiếu". */
export const getPlanPricingErrorMessage = (error: unknown) => {
  const code = getApiErrorCode(error);
  if (code && PRICE_TABLE_ERROR_CODES.has(code)) {
    return `${getSafeApiErrorMessage(error, "Bảng giá của ngày chiếu chưa tính được giá.")} Chưa thể lưu ca chiếu.`;
  }
  const known = code ? PLAN_PRICING_ERROR_MESSAGES[code] : undefined;
  return known
    ? `${known} Chưa thể lưu ca chiếu.`
    : getSafeApiErrorMessage(error, "Lấy giá vé theo kế hoạch thất bại");
};

const formatDay = (date: string | null | undefined) =>
  date ? date.split("-").reverse().join("/") : "";

/** Phạm vi áp dụng của bảng giá: bảng giá mới "Áp dụng từ …", bảng giá cũ "Áp dụng đến hết …". */
export const getPlanPriceTableRange = (table: PlanPricingProps["priceTable"]): string | null => {
  if (!table) return null;
  if (table.priceMechanism === "CONFIG" && table.effectiveFrom) {
    return `Áp dụng từ ${formatDay(table.effectiveFrom)}`;
  }
  return table.effectiveTo ? `Áp dụng đến hết ${formatDay(table.effectiveTo)}` : null;
};

/** Cách tính giá của dòng bảng giá; bảng giá cũ nêu giá cộng thêm của phim mà backend đã cộng vào mọi giá. */
const getPlanPriceMechanismText = (pricing: PlanPricingProps): string => {
  if (pricing.priceTable?.priceMechanism === "CONFIG") return "Giá cơ bản + phụ thu";
  const addOn = Number(pricing.legacyFilmAddOn ?? 0);
  if (addOn > 0)
    return `Giá cũ: giá bảng + giá cộng thêm của phim ${addOn.toLocaleString("vi-VN")}đ`;
  return "Giá cũ (không phụ thu)";
};

export type PlanPriceFact = {
  key: "day" | "slot" | "table" | "mechanism";
  label: string;
  value: string;
};

/**
 * Căn cứ của giá đang hiển thị, theo từng dòng nhãn và giá trị: loại ngày, khung giờ, bảng giá, cách tính. Không hiện tên
 * phiên bản bảng giá. Điều backend chưa trả thì bỏ dòng đó. Lý do không áp U22 nằm ở ô chọn Ưu đãi U22.
 */
export const getPlanPriceFacts = (pricing?: PlanPricingProps | null): PlanPriceFact[] => {
  if (!pricing) return [];
  const day = getPlanDayReason(pricing);
  const table = pricing.priceTable;
  const range = getPlanPriceTableRange(table);
  return [
    ...(day ? [{ key: "day" as const, label: "Loại ngày", value: day }] : []),
    ...(day && pricing.dayPartName
      ? [{ key: "slot" as const, label: "Khung giờ", value: pricing.dayPartName }]
      : []),
    ...(table
      ? [
          {
            key: "table" as const,
            label: "Bảng giá",
            value: `${table.priceMechanism === "CONFIG" ? "Mới" : "Cũ"}${range ? `, ${range.toLowerCase()}` : ""}`
          },
          {
            key: "mechanism" as const,
            label: "Cách tính",
            value: getPlanPriceMechanismText(pricing)
          }
        ]
      : [])
  ];
};

/** Có được phép lưu theo giá đang hiển thị không (không lưu giá đang tải, giá cũ giữ chỗ, giá lỗi). */
export const isPlanPricingReady = ({
  isQueryEnabled,
  isFetching,
  isPlaceholderData,
  isError,
  hasPricing
}: {
  isQueryEnabled: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  isError: boolean;
  hasPricing: boolean;
}) => isQueryEnabled && !isFetching && !isPlaceholderData && !isError && hasPricing;

/** Lý do chặn nút Lưu, để hiển thị cho người dùng; `null` khi đã sẵn sàng. */
export const getPricingBlockReason = (state: {
  isQueryEnabled: boolean;
  isFetching: boolean;
  isPlaceholderData: boolean;
  isError: boolean;
  hasPricing: boolean;
  /** Thông báo lỗi tra giá cụ thể (vd. khung giờ trùng nhau); thiếu thì dùng câu chung. */
  errorMessage?: string | null;
}): string | null => {
  if (!state.isQueryEnabled) return "Chọn phim, giờ chiếu, ngày chiếu và phòng để tải giá vé.";
  if (state.isFetching || state.isPlaceholderData) return "Đang tải giá vé…";
  if (state.isError) return state.errorMessage || "Chưa lấy được giá vé, chưa thể lưu ca chiếu.";
  if (!state.hasPricing) return "Phòng/phiên bản này chưa có giá vé, chưa thể lưu ca chiếu.";
  return null;
};

type PriceFields = {
  priceOfPosition1?: number;
  priceOfPosition2?: number;
  priceOfPosition3?: number;
};
type ListPriceMap = Partial<
  Record<keyof PriceFields, { seatType: string; price: number } | undefined>
>;

/**
 * Nguồn giá gửi lên: Đồng giá → `UNIFORM` (chế độ giá, không suy ra từ giá bằng nhau); giữ `MANUAL` khi người
 * dùng đã sửa ô giá; ở `LIST` mà giá trong form khác giá bảng (phòng hờ) thì cũng gửi `MANUAL` để backend không
 * coi là lỗi giá cũ.
 */
export const resolvePriceMode = (
  mode: PlanScreeningPriceMode,
  values: PriceFields,
  listPrices: ListPriceMap,
  isUniform = false
): PlanScreeningPriceMode => {
  if (isUniform || mode === "UNIFORM") return "UNIFORM";
  if (mode === "MANUAL") return "MANUAL";
  const fields: (keyof PriceFields)[] = [
    "priceOfPosition1",
    "priceOfPosition2",
    "priceOfPosition3"
  ];
  const differs = fields.some((field) => {
    const list = listPrices[field];
    if (!list) return false;
    return Number(values[field]) !== list.price;
  });
  return differs ? "MANUAL" : "LIST";
};

/** `details` của 409 `PRICING_STALE`, hoặc `null` nếu lỗi khác. */
export const getPricingStaleDetails = (error: unknown): PricingStaleDetails | null => {
  if (getApiErrorCode(error) !== "PRICING_STALE") return null;
  const details = getApiErrorDetails(error);
  return details && typeof details === "object" ? (details as PricingStaleDetails) : {};
};

export type StaleComparisonRow = {
  seatType: string;
  requested: string;
  current: string;
  changed: boolean;
};

const parseCell = (value?: string) => {
  const [seatType, amount] = (value ?? "").split(":");
  return seatType && amount !== undefined ? { seatType, amount: Number(amount) } : null;
};

/** So sánh giá FE đã gửi với giá bảng hiện tại theo từng mã ghế. */
export const buildStaleComparisonRows = (
  requested: Pick<
    NonNullable<PricingStaleDetails["requested"]>,
    "priceOfPosition1" | "priceOfPosition2" | "priceOfPosition3" | "priceOfPosition4"
  >,
  current?: PlanPricingProps | null
): StaleComparisonRow[] => {
  const requestedCells = [
    requested.priceOfPosition1,
    requested.priceOfPosition2,
    requested.priceOfPosition3,
    requested.priceOfPosition4
  ]
    .map(parseCell)
    .filter((cell): cell is { seatType: string; amount: number } => cell !== null);
  const currentPricings = current?.pricings ?? {};
  const seatTypes = Array.from(
    new Set([...requestedCells.map((cell) => cell.seatType), ...Object.keys(currentPricings)])
  );
  return seatTypes.map((seatType) => {
    const requestedCell = requestedCells.find((cell) => cell.seatType === seatType);
    const currentPrice = currentPricings[seatType];
    const requestedText = requestedCell ? formatNumber(requestedCell.amount) : "—";
    const currentText = currentPrice !== undefined ? formatNumber(currentPrice) : "—";
    return {
      seatType,
      requested: requestedText,
      current: currentText,
      changed: requestedText !== currentText
    };
  });
};
