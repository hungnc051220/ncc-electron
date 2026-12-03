import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from "@renderer/lib/apiError";
import type { VnpaySposPaymentType, VnpaySposTerminal } from "@shared/types";

/** Mã SmartPOS do NCC đặt (backend `VNPAY_SPOS_TERMINAL_CODE_PATTERN`). */
export const NCC_TERMINAL_CODE_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;
/** Merchant Code / TerminalCode VNPay (backend `UpsertVnpaySposTerminalDto`). */
export const VNPAY_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,50}$/;
/** Mã quầy Electron (`posShortName`, backend `VNPAY_SPOS_POS_SHORT_NAME_PATTERN`). */
export const POS_SHORT_NAME_PATTERN = /^[A-Za-z0-9_-]{1,50}$/;

export const PAYMENT_TYPE_ORDER: VnpaySposPaymentType[] = ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"];
export const PAYMENT_TYPE_LABEL: Record<VnpaySposPaymentType, string> = {
  VNPAY_QRCODE: "QR VNPay",
  VNPAY_SPOS_CARD: "Thẻ"
};

export type TerminalFilter = "all" | "unassigned" | "noKey" | "inactive";

export const TERMINAL_FILTER_LABEL: Record<TerminalFilter, string> = {
  all: "Tất cả",
  unassigned: "Chưa gắn máy bán vé",
  noKey: "Chưa cấp khóa",
  inactive: "Đã tắt"
};

const matchesFilter = (terminal: VnpaySposTerminal, filter: TerminalFilter) => {
  if (filter === "unassigned") return !terminal.posShortName;
  if (filter === "noKey") return !terminal.deviceKeyIssuedAt;
  if (filter === "inactive") return !terminal.isActive;
  return true;
};

/** Lọc theo nhóm và tìm theo mã, tên, quầy (không phân biệt hoa thường). */
export const filterTerminals = (
  terminals: VnpaySposTerminal[],
  filter: TerminalFilter,
  keyword: string
): VnpaySposTerminal[] => {
  const search = keyword.trim().toLowerCase();
  return terminals.filter((terminal) => {
    if (!matchesFilter(terminal, filter)) return false;
    if (!search) return true;
    return [terminal.terminalCode, terminal.terminalName, terminal.posShortName ?? ""].some(
      (value) => value.toLowerCase().includes(search)
    );
  });
};

/** Lỗi chung của API quản trị SmartPOS (403 = không thuộc nhóm Administrator ở backend). */
export const getSmartPosAdminErrorMessage = (error: unknown, fallback: string): string => {
  const status = getApiErrorStatus(error);
  if (status === 401) return "Phiên đăng nhập hết hạn, vui lòng đăng nhập lại.";
  if (status === 403) return "Bạn không có quyền quản lý SmartPOS (cần nhóm Administrator).";
  switch (getApiErrorCode(error)) {
    case "POS_ALREADY_MAPPED":
      return "Máy bán vé này đã gắn với một SmartPOS khác. Gỡ SmartPOS đó trước.";
    case "TERMINAL_BUSY":
      return "Máy SmartPOS đang có yêu cầu thanh toán, chưa thể đổi. Thử lại khi giao dịch kết thúc.";
    case "TERMINAL_NOT_FOUND":
      return "Máy SmartPOS không còn tồn tại, hãy tải lại danh sách.";
    default:
      return getApiErrorMessage(error, fallback);
  }
};

/** Cấp khóa lỗi mạng / 5xx: không biết khóa mới đã được cấp hay chưa, không tự thử lại. */
export const isDeviceKeyOutcomeUnknown = (error: unknown): boolean => {
  const status = getApiErrorStatus(error);
  return status === undefined || status >= 500;
};
