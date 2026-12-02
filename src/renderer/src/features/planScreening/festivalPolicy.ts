import type { OrderDto } from "@renderer/api/orders.api";
import axios from "axios";
import { getApiErrorCode, getApiErrorMessage } from "@renderer/lib/apiError";

/** Mã trạng thái phim Liên hoan phim (`Film.StatusCode`). */
export const FESTIVAL_FILM_STATUS_CODE = "FESTIVAL";

/** Backend từ chối mọi ưu đãi trên suất Liên hoan phim (HTTP 400). */
export const FESTIVAL_PROMOTION_NOT_ALLOWED = "FESTIVAL_PROMOTION_NOT_ALLOWED";

export const FESTIVAL_PROMOTION_NOTICE =
  "Vé Liên hoan phim không áp dụng các chương trình giảm giá, voucher, tích điểm và đổi điểm thành viên.";

export const FESTIVAL_SWAP_BLOCKED_MESSAGE =
  "Không thể đổi vé giữa suất chiếu thường và suất Liên hoan phim.";

/** Suất chiếu phim Liên hoan phim: bán đúng giá cấu hình, không ưu đãi. */
export const isFestivalFilm = (statusCode?: string | null) =>
  typeof statusCode === "string" && statusCode.trim().toUpperCase() === FESTIVAL_FILM_STATUS_CODE;

/**
 * Bỏ mọi trường ưu đãi khỏi body đơn của suất Liên hoan phim (giảm giá theo ghế, voucher CRM, U22,
 * đổi/tích điểm, voucher giấy). Giữ `customerId`/`memberCardCode`: thẻ thành viên chỉ để nhận diện khách.
 */
export const stripFestivalPromotions = <T extends Partial<OrderDto>>(body: T): T => {
  const sanitized = { ...body };
  delete sanitized.discountGroups;
  delete sanitized.discountId;
  delete sanitized.voucherCode;
  delete sanitized.expectedU22Price;
  delete sanitized.pointCard;
  delete sanitized.pointReward;
  delete sanitized.paperVouchers;
  delete sanitized.paperVoucherRequestId;
  delete sanitized.paperVoucherQuoteHash;
  delete sanitized.expectedRemainingPayable;
  return sanitized;
};

export const isFestivalPromotionError = (error: unknown) =>
  getApiErrorCode(error) === FESTIVAL_PROMOTION_NOT_ALLOWED;

/**
 * Thông báo cho lỗi `FESTIVAL_PROMOTION_NOT_ALLOWED`: nguyên văn `message` của backend; backend không
 * gửi nội dung thì dùng thông báo chuẩn (không hiện câu kỹ thuật của Axios).
 */
export const getFestivalPromotionErrorMessage = (error: unknown) => {
  const responseMessage = axios.isAxiosError<{ message?: unknown }>(error)
    ? error.response?.data?.message
    : undefined;
  const hasBackendMessage =
    (typeof responseMessage === "string" && responseMessage.trim().length > 0) ||
    (Array.isArray(responseMessage) &&
      responseMessage.some((item) => typeof item === "string" && item.trim().length > 0));

  return hasBackendMessage
    ? getApiErrorMessage(error, FESTIVAL_PROMOTION_NOTICE)
    : FESTIVAL_PROMOTION_NOTICE;
};
