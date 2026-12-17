import type { MissingInvoice } from "@shared/types";

/** Backend giới hạn 92 ngày một lần xem. */
export const MISSING_INVOICES_MAX_DAYS = 92;

export const getSalesChannelLabel = ({ platform, isOnline }: MissingInvoice) => {
  if (platform === "pos") return "Quầy";
  if (platform === "kiosk") return "Kiosk";
  return isOnline ? "Online" : "Quầy";
};

/** Mã HTTP trơ trọi (vd "400") không giúp được kế toán: nói rõ lỗi đến từ đâu. */
export const getMissingReason = ({ errorMessage, hasManualInvoice, isQueued }: MissingInvoice) => {
  if (hasManualInvoice) return "Có đánh dấu xuất hóa đơn nhưng không có thông tin người mua";
  if (errorMessage) {
    return /^\d{3}$/.test(errorMessage.trim())
      ? `Dịch vụ hóa đơn báo lỗi ${errorMessage.trim()}`
      : errorMessage;
  }
  return isQueued ? "Đang chờ xuất" : "Không ghi nhận lý do";
};

/** Hóa đơn khách lẻ đã thử xuất và bị lỗi (tab "Xuất lỗi"). */
export const isFailedWalkIn = ({ errorMessage, hasManualInvoice }: MissingInvoice) =>
  Boolean(errorMessage) && !hasManualInvoice;
