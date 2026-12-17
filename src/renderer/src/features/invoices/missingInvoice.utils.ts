import type { MissingInvoice } from "@shared/types";
import { describeInvoiceError } from "./invoiceError.utils";

/** Backend giới hạn 92 ngày một lần xem. */
export const MISSING_INVOICES_MAX_DAYS = 92;

export const getSalesChannelLabel = ({ platform, isOnline }: MissingInvoice) => {
  if (platform === "pos") return "Quầy";
  if (platform === "kiosk") return "Kiosk";
  return isOnline ? "Online" : "Quầy";
};

export const getMissingReason = ({ errorMessage, hasManualInvoice, isQueued }: MissingInvoice) => {
  if (hasManualInvoice) return "Có đánh dấu xuất hóa đơn nhưng không có thông tin người mua";
  if (errorMessage) return describeInvoiceError(errorMessage);
  return isQueued ? "Đang chờ xuất" : "Không ghi nhận lý do";
};

/** Hóa đơn khách lẻ đã thử xuất và bị lỗi (tab "Xuất lỗi"). */
export const isFailedWalkIn = ({ errorMessage, hasManualInvoice }: MissingInvoice) =>
  Boolean(errorMessage) && !hasManualInvoice;
