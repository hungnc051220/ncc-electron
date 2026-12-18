import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from "@renderer/lib/apiError";
import type {
  VnpaySposCounter,
  VnpaySposPaymentType,
  VnpaySposTerminal,
  VnpaySposTerminalState
} from "@shared/types";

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

export const TERMINAL_STATE_LABEL: Record<VnpaySposTerminalState, string> = {
  READY: "Sẵn sàng",
  BUSY: "Đang thanh toán",
  INACTIVE: "Không hoạt động"
};

export type TerminalFilter = "all" | "unassigned" | "inactive";

export const TERMINAL_FILTER_LABEL: Record<TerminalFilter, string> = {
  all: "Tất cả",
  unassigned: "Chưa gắn máy bán vé",
  inactive: "Không hoạt động"
};

/** Các quầy dùng chung máy (backend trước bản dùng chung chỉ trả `posShortName`). */
export const getTerminalCounters = (terminal: VnpaySposTerminal): string[] =>
  terminal.posShortNames ?? (terminal.posShortName ? [terminal.posShortName] : []);

export const getTerminalState = (terminal: VnpaySposTerminal): VnpaySposTerminalState =>
  terminal.status ?? (terminal.isActive ? "READY" : "INACTIVE");

/** "Quầy 1" khi có tên quầy, ngược lại mã quầy. */
export const getCounterLabel = (posShortName: string, posName?: string | null) =>
  posName?.trim() || posShortName;

/** Quầy đang thanh toán trên máy (khi máy bận), ví dụ "Quầy 2". */
export const getBusyCounterLabel = (terminal: VnpaySposTerminal): string | null =>
  terminal.busyPosShortName
    ? getCounterLabel(terminal.busyPosShortName, terminal.busyPosName)
    : null;

/** Quầy đã chọn đang thuộc SmartPOS khác (sẽ phải xác nhận chuyển). */
export const findCountersOfOtherTerminals = (
  selected: string[],
  counters: VnpaySposCounter[],
  terminalCode: string
): VnpaySposCounter[] =>
  counters.filter(
    (counter) =>
      selected.includes(counter.posShortName) &&
      !!counter.terminalCode &&
      counter.terminalCode !== terminalCode
  );

const matchesFilter = (terminal: VnpaySposTerminal, filter: TerminalFilter) => {
  if (filter === "unassigned") return getTerminalCounters(terminal).length === 0;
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
    return [terminal.terminalCode, terminal.terminalName, ...getTerminalCounters(terminal)].some(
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
      return "Có quầy vừa được gán cho SmartPOS khác. Tải lại danh sách rồi lưu lại.";
    case "TERMINAL_BUSY":
      // Backend nêu rõ quầy đang thanh toán và thao tác bị chặn.
      return getApiErrorMessage(
        error,
        "Máy SmartPOS đang có giao dịch, chưa thể đổi. Thử lại khi giao dịch kết thúc."
      );
    case "TERMINAL_MAPPING_CHANGED":
      return "Danh sách quầy vừa được thay đổi ở nơi khác. Tải lại danh sách rồi lưu lại.";
    case "POS_LIST_REQUIRED":
      return "Máy đang dùng chung nhiều quầy. Cập nhật POS lên bản mới nhất để sửa.";
    case "TERMINAL_NOT_FOUND":
      return "Máy SmartPOS không còn tồn tại, hãy tải lại danh sách.";
    default:
      return getApiErrorMessage(error, fallback);
  }
};
