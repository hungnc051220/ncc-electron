// Dòng "giá đã gồm phụ thu" dưới giá cơ bản ở bảng giá mới (Giá vé thường → Giá mặc định). CHỈ để tham khảo: giá chính
// thức của suất chiếu do backend tính (plan-pricing). Quy tắc lấy đúng theo backend
// `ticket-surcharge/utils/ticket-surcharge-pricing.ts`; đổi ở backend thì phải đổi theo ở đây.
import type { TicketSurchargeConfig } from "@shared/types";
import { COUPLE_SEAT_TICKETS } from "../components/surcharge/surchargeSettings";

type SeatSurchargeKind = "NORMAL" | "VIP" | "COUPLE";

/** Theo mã ghế (backend `SEAT_KIND_BY_POSITION_CODE`), không theo tên. Mã khác (Hạng A–D…) không có phụ thu. */
const SEAT_KIND_BY_POSITION_CODE: Record<string, SeatSurchargeKind | undefined> = {
  T: "NORMAL",
  V: "VIP",
  D: "COUPLE"
};

const normalizeCode = (code?: string | null) => (code ?? "").trim().toUpperCase();

export const getSurchargeSeatKind = (code?: string | null) =>
  SEAT_KIND_BY_POSITION_CODE[normalizeCode(code)];

/** Phụ thu ghế của MỘT vé: ghế đôi cấu hình theo cặp, mỗi vé chịu một nửa. */
const seatSurchargeOf = (kind: SeatSurchargeKind, config: TicketSurchargeConfig) => {
  if (kind === "VIP") return config.vipSeatSurcharge;
  if (kind === "COUPLE") return config.coupleSeatSurcharge / COUPLE_SEAT_TICKETS;
  return config.normalSeatSurcharge;
};

/** Chỉ phim 3D có phụ thu phiên bản, theo nhóm giá của khung giờ; `null` khi không rõ nhóm ngày (backend báo lỗi). */
const versionSurchargeOf = (
  versionCode: string,
  dateTypeId: number,
  config: TicketSurchargeConfig
): number | null => {
  if (normalizeCode(versionCode) !== "3D") return 0;
  if (dateTypeId === 1) return config.normal3DSurcharge;
  if (dateTypeId === 2) return config.holiday3DSurcharge;
  return null;
};

/**
 * Giá một vé = giá cơ bản + phụ thu loại ghế + phụ thu phiên bản phim (chưa gồm phim dài vì chưa biết phim). `null`:
 * không hiển thị dòng này (loại ghế không có phụ thu, chưa có cấu hình, hoặc không tính được chắc chắn).
 */
export const getSurchargedPrice = (params: {
  basePrice: number;
  positionCode?: string | null;
  versionCode: string;
  dateTypeId: number;
  config?: TicketSurchargeConfig | null;
}): number | null => {
  const { config } = params;
  const kind = getSurchargeSeatKind(params.positionCode);
  if (!config || !kind) return null;
  const versionSurcharge = versionSurchargeOf(params.versionCode, params.dateTypeId, config);
  if (versionSurcharge === null) return null;
  const total =
    Math.round(Number(params.basePrice)) + seatSurchargeOf(kind, config) + versionSurcharge;
  return Number.isFinite(total) ? total : null;
};

/** Phụ thu đã lưu đang có hiệu lực: bật và có ngày bắt đầu (`undefined` = backend chưa có cột ngày). */
export const isSurchargeActive = (config: TicketSurchargeConfig) =>
  config.isEnabled && config.effectiveFrom !== null;
