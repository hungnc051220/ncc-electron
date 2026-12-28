// Giá vé của suất chiếu: đọc ô giá đã lưu ("T:80000") và dựng ô giá gửi lên khi lưu suất.
import type { PlanScreeningDto } from "@renderer/api/planScreenings.api";
import type {
  PlanPricingProps,
  PlanScreeningDetailProps,
  PlanScreeningPriceMode
} from "@shared/types";

export const SEAT_LABELS: Record<string, string> = { T: "Thường", V: "VIP", D: "Đôi" };
/** Thứ tự hiển thị các loại ghế. */
export const SEAT_ORDER = ["T", "V", "D"];

export type PriceCells = Pick<
  PlanScreeningDto,
  "priceOfPosition1" | "priceOfPosition2" | "priceOfPosition3" | "priceOfPosition4"
>;
export type SeatPrices = Record<string, number | undefined>;
export type PriceOptions = {
  priceMode?: PlanScreeningPriceMode;
  uniformPrice?: number;
  manualPrices?: SeatPrices;
};

export const parsePrice = (cell?: string | null) => {
  const [code, amount] = (cell ?? "").split(":");
  return code?.trim() && amount?.trim() ? { code: code.trim(), amount: Number(amount) } : null;
};

/** Giá đã lưu của suất theo thứ tự thường, VIP, đôi. */
export const pricesOf = (raw: PriceCells) =>
  [raw.priceOfPosition2, raw.priceOfPosition3, raw.priceOfPosition1]
    .map(parsePrice)
    .filter((cell): cell is { code: string; amount: number } => cell !== null);

const seatCell = (
  pricing: PlanPricingProps,
  match: (code: string) => boolean,
  options: PriceOptions
) => {
  const code = Object.keys(pricing.pricings).find(match);
  if (!code) return "";
  const price =
    options.priceMode === "UNIFORM"
      ? options.uniformPrice
      : options.priceMode === "MANUAL"
        ? (options.manualPrices?.[code] ?? pricing.pricings[code])
        : pricing.pricings[code];
  return `${code}:${price}`;
};

/** Bốn ô giá theo đúng thứ tự backend đang lưu: đôi (D…), thường (T), VIP (V). */
export const buildPriceCells = (
  pricing: PlanPricingProps,
  options: PriceOptions = {}
): PriceCells => ({
  priceOfPosition1: seatCell(pricing, (code) => code.startsWith("D"), options),
  priceOfPosition2: seatCell(pricing, (code) => code === "T", options),
  priceOfPosition3: seatCell(pricing, (code) => code === "V", options),
  priceOfPosition4: ""
});

/** Có giá của ít nhất một loại ghế mà màn hình lưu được. */
export const hasSeatPrices = (pricing?: PlanPricingProps | null) =>
  Boolean(pricing?.pricings && pricesOf(buildPriceCells(pricing)).length > 0);

const isSamePrices = (left: PriceCells, right: PriceCells) =>
  JSON.stringify(pricesOf(left)) === JSON.stringify(pricesOf(right));

const PRICE_MODES: PlanScreeningPriceMode[] = ["LIST", "MANUAL", "UNIFORM"];
/** Nguồn giá backend đang lưu; `null` với suất cũ chưa ghi nguồn giá. */
export const storedPriceModeOf = (
  raw: Pick<PlanScreeningDetailProps, "u22Policy">
): PlanScreeningPriceMode | null =>
  PRICE_MODES.find((mode) => mode === raw.u22Policy?.priceMode) ?? null;

/**
 * Nguồn giá của suất cũ chưa ghi nguồn giá, suy từ giá bảng tại đúng vị trí đang lưu: khớp thì là giá bảng, khác hoặc
 * không tra được thì coi là nhập tay để không âm thầm đổi giá vé.
 */
export const inferPriceMode = (
  raw: PriceCells,
  listPricing: PlanPricingProps | null
): PlanScreeningPriceMode =>
  listPricing && isSamePrices(raw, buildPriceCells(listPricing)) ? "LIST" : "MANUAL";
