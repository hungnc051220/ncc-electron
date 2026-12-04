export const POINT_REDEMPTION_STEP = 1000;

export const roundPointRedemptionLimitDown = (points: number) =>
  Math.floor(Math.max(points, 0) / POINT_REDEMPTION_STEP) * POINT_REDEMPTION_STEP;

export const roundPointRedemptionLimitUp = (points: number) =>
  Math.ceil(Math.max(points, 0) / POINT_REDEMPTION_STEP) * POINT_REDEMPTION_STEP;

/** Chuẩn hóa `maxDiscountPercent` từ point-config: thiếu, không hợp lệ hoặc >= 100 → không giới hạn. */
export const normalizeMaxDiscountPercent = (percent?: number | null) =>
  typeof percent === "number" && Number.isFinite(percent) && percent > 0 && percent < 100
    ? percent
    : null;

/** Số tiền tối đa được trừ bằng điểm theo `maxDiscountPercent` của giá trị đơn. */
export const getMaxPointRedemptionAmount = (totalAmount: number, percent?: number | null) => {
  const safeTotal = Math.max(totalAmount, 0);
  const normalizedPercent = normalizeMaxDiscountPercent(percent);

  return normalizedPercent === null ? safeTotal : Math.floor((safeTotal * normalizedPercent) / 100);
};

export const isValidPointRedemptionIncrement = (points: number) =>
  Number.isInteger(points) && points % POINT_REDEMPTION_STEP === 0;
