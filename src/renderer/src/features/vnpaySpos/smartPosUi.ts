import type {
  VnpaySposClientUnavailableReason,
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentType
} from "@shared/types";
import dayjs from "dayjs";
import { getSmartPosStatusView } from "./smartPosPaymentState";

/**
 * Nội dung hiển thị SmartPOS theo UI preview đã duyệt (`docs/previews/vnpay-smartpos-preview.html`).
 * Màu theo semantic color: success = thành công; error = thất bại / đã hủy / hết hạn; warning = mất kết
 * nối, chưa xác định, cần đối soát, chờ xác nhận hủy; info = đang chờ / đang kiểm tra; neutral = cấu hình.
 * Mất kết nối và UNKNOWN không bao giờ là error.
 */
export type SmartPosTone = "success" | "info" | "warning" | "error" | "neutral";

export type SmartPosStatusIcon =
  | "loader"
  | "card"
  | "qr"
  | "hourglass"
  | "help"
  | "check"
  | "x"
  | "ban"
  | "clock"
  | "scale";

/** Màn hình minh họa của máy SmartPOS bên phải modal. */
export type SmartPosDeviceScreen =
  | "connecting"
  | "pay"
  | "payQr"
  | "processing"
  | "cancelling"
  | "success"
  | "failed"
  | "unknown"
  | "idle";

/** Bộ nút bên phải modal chờ. */
export type SmartPosActionSet =
  /** Kiểm tra lại + Hủy yêu cầu. */
  | "waiting"
  /** Kiểm tra lại + "Đã gửi yêu cầu hủy" (khóa). */
  | "cancelRequested"
  /** Kiểm tra lại + "Đóng, chờ quản lý xử lý". */
  | "unknown"
  /** Thử lại trên SmartPOS (gửi yêu cầu VNPay mới) + Hủy yêu cầu (bill lỗi, yêu cầu còn hiệu lực). */
  | "failedActive"
  /** Thử lại trên SmartPOS (gửi yêu cầu VNPay mới) + Đóng (yêu cầu đã kết thúc). */
  | "failedFinal"
  /** Đóng (kết thúc đơn, trả ghế). */
  | "closed"
  /** Đang in vé / Đóng. */
  | "paid";

export interface SmartPosStatusContent {
  tone: SmartPosTone;
  tag: string;
  icon: SmartPosStatusIcon;
  spin: boolean;
  title: string;
  description: string;
  device: SmartPosDeviceScreen;
  actions: SmartPosActionSet;
  /** Có hiện đồng hồ "Đã chờ" hay không. */
  showTimer: boolean;
  timerLabel: string;
  /** Mã lỗi VNPay hiển thị dưới mô tả (thất bại đã xác nhận). */
  failureCode?: string | null;
  /** UNKNOWN: các bước hướng dẫn. */
  steps?: string[];
}

export const SMART_POS_PAYMENT_TYPE_LABEL: Record<VnpaySposPaymentType, string> = {
  VNPAY_QRCODE: "QR",
  VNPAY_SPOS_CARD: "Thẻ"
};

const formatTime = (value?: string | null) => (value ? dayjs(value).format("HH:mm") : null);

interface ContentContext {
  status: VnpaySposOrderPaymentStatus | null;
  /** Hình thức thu ngân đã chọn (trước khi có trạng thái từ backend). */
  paymentType?: VnpaySposPaymentType | null;
  terminalCode?: string | null;
  /** Đang gửi yêu cầu (`payment-requests`) lần đầu. */
  isStarting?: boolean;
  /** Thu ngân bấm "Kiểm tra lại" và request đang chạy. */
  isChecking?: boolean;
}

export const getSmartPosPaymentType = (
  status: VnpaySposOrderPaymentStatus | null,
  fallback?: VnpaySposPaymentType | null
): VnpaySposPaymentType | null =>
  status?.bill?.paymentType ?? status?.request?.paymentType ?? fallback ?? null;

/**
 * VNPay đã nhận yêu cầu (`merchantorder` thành công) và đẩy xuống máy: chỉ nói vậy, không khẳng định máy đã hiện
 * (VNPay không xác nhận điều đó). Không phải đã thanh toán.
 */
const waitingPayment = (
  paymentType: VnpaySposPaymentType | null,
  terminal: string,
  expiresAt: string | null
): Pick<SmartPosStatusContent, "icon" | "title" | "description" | "device"> => {
  const expiry = expiresAt ? ` Yêu cầu hết hạn lúc ${expiresAt}.` : "";
  if (paymentType === "VNPAY_QRCODE") {
    return {
      icon: "qr",
      title: "Mời khách quét mã QR trên máy SmartPOS",
      description: `VNPay đã nhận yêu cầu và gửi mã QR tới ${terminal} (không hiện trên máy tính).${expiry}`,
      device: "payQr"
    };
  }
  return {
    icon: "card",
    title: "Mời khách thanh toán thẻ trên máy SmartPOS",
    description: `VNPay đã nhận yêu cầu và gửi tới ${terminal}: khách chạm, quẹt hoặc cắm thẻ.${expiry}`,
    device: "pay"
  };
};

/** UNKNOWN vì `merchantorder` không có phản hồi rõ (timeout, lỗi hệ thống VNPay), khác với hết hạn chưa có IPN. */
const isInitUnknown = (status: VnpaySposOrderPaymentStatus) =>
  status.bill?.failureSource === "PROVIDER_INIT" ||
  !!status.bill?.failureCode?.startsWith("MERCHANTORDER_");

const waitingDevice = (paymentType: VnpaySposPaymentType | null): SmartPosDeviceScreen =>
  paymentType === "VNPAY_QRCODE" ? "payQr" : "pay";

/** Nội dung hộp trạng thái, tag tiêu đề, màn hình máy và bộ nút cho trạng thái hiện tại. */
export const getSmartPosStatusContent = ({
  status,
  paymentType: selectedPaymentType,
  terminalCode,
  isStarting,
  isChecking
}: ContentContext): SmartPosStatusContent => {
  const terminal = status?.request?.terminalCode ?? terminalCode ?? "máy SmartPOS";
  const paymentType = getSmartPosPaymentType(status, selectedPaymentType);
  const expiresAt = formatTime(status?.bill?.expiresAt ?? status?.request?.expiresAt);
  const base = {
    spin: false,
    showTimer: true,
    timerLabel: "Đã chờ"
  };

  if (!status) {
    return {
      ...base,
      tone: "info",
      tag: "Đang gửi yêu cầu",
      icon: "loader",
      spin: true,
      title: isStarting
        ? "Đang gửi yêu cầu thanh toán sang VNPay"
        : "Đang tải trạng thái giao dịch",
      description: `Cho ${terminal}. Không thu tiền bằng hình thức khác.`,
      device: "connecting",
      actions: "waiting"
    };
  }

  const view = getSmartPosStatusView(status);
  const isWaiting = view.tone === "waiting" && status.paymentState !== "CANCEL_REQUESTED";
  if (isChecking && isWaiting) {
    return {
      ...base,
      tone: "info",
      tag: "Đang kiểm tra",
      icon: "loader",
      spin: true,
      title: "Đang kiểm tra giao dịch với VNPay…",
      description: "Kết quả cập nhật ngay khi VNPay trả lời. Không thu tiền bằng hình thức khác.",
      device: status.paymentState === "PROCESSING" ? "processing" : waitingDevice(paymentType),
      actions: "waiting"
    };
  }

  switch (status.paymentState) {
    case "PAID":
      return {
        ...base,
        tone: "success",
        tag: "Đã thanh toán",
        icon: "check",
        title: "Thanh toán thành công",
        description: "VNPay đã xác nhận giao dịch.",
        device: "success",
        actions: "paid",
        showTimer: false
      };
    case "WAITING_DEVICE":
      return {
        ...base,
        tone: "info",
        tag: "Đang gửi yêu cầu",
        icon: "loader",
        spin: true,
        title: "Đang gửi yêu cầu thanh toán sang VNPay",
        description: `VNPay chưa xác nhận yêu cầu cho ${terminal}. Không thu tiền bằng hình thức khác.`,
        device: "connecting",
        actions: "waiting"
      };
    case "WAITING_PAYMENT":
      return {
        ...base,
        tone: "info",
        tag: "Chờ thanh toán",
        spin: false,
        ...waitingPayment(paymentType, terminal, expiresAt),
        actions: "waiting"
      };
    case "PROCESSING":
      return {
        ...base,
        tone: "info",
        tag: "Đang xử lý",
        icon: "loader",
        spin: true,
        title: "VNPay đang xử lý giao dịch",
        description: "Đang chờ VNPay xác nhận. Không thu tiền bằng hình thức khác.",
        device: "processing",
        actions: "waiting"
      };
    case "CANCEL_REQUESTED":
      return {
        ...base,
        tone: "warning",
        tag: "Đang chờ xác nhận hủy",
        icon: "hourglass",
        title: "Đã gửi yêu cầu hủy — chờ VNPay xác nhận",
        description:
          "Chưa trả ghế. Nếu khách đã thanh toán, tiền vẫn có thể về và đơn chuyển sang thành công. Không thu tiền bằng hình thức khác cho tới khi có kết quả.",
        device: "cancelling",
        actions: "cancelRequested",
        timerLabel: "Đã gửi hủy"
      };
    case "UNKNOWN":
      return {
        ...base,
        tone: "warning",
        tag: "Chưa xác định",
        icon: "help",
        title: "Chưa xác định kết quả thanh toán",
        description: `${isInitUnknown(status) ? "VNPay chưa phản hồi rõ khi khởi tạo giao dịch; yêu cầu có thể đã được tạo." : "Đã quá thời gian chờ nhưng VNPay chưa trả kết quả."} Đây không phải thất bại.`,
        device: "unknown",
        actions: "unknown",
        steps: [
          `Xem màn hình máy ${terminal}: thành công hay không?`,
          "Bấm Kiểm tra lại. Không thu tiền bằng hình thức khác.",
          "Vẫn chưa rõ: gọi quản lý ca."
        ]
      };
    case "RECONCILE_REQUIRED":
      return {
        ...base,
        tone: "warning",
        tag: "Cần đối soát",
        icon: "scale",
        title: "Cần đối soát — không in vé",
        description:
          "VNPay báo đã nhận tiền nhưng đơn không thể hoàn tất. Báo quản lý để đối soát hoặc hoàn tiền.",
        device: "unknown",
        actions: "closed",
        showTimer: false
      };
    case "ORDER_CLOSED":
      return {
        ...base,
        tone: "error",
        tag: "Đơn đã kết thúc",
        icon: "ban",
        title: "Đơn đã bị hủy hoặc kết thúc",
        description: "Đơn không còn chờ thanh toán. Không in vé cho đơn này.",
        device: "idle",
        actions: "closed",
        showTimer: false
      };
    case "FAILED":
      return {
        ...base,
        tone: "error",
        tag: "Thất bại",
        icon: "x",
        title: "Thanh toán không thành công",
        description: status.bill?.failureReason ?? "VNPay báo giao dịch không thành công.",
        failureCode: status.bill?.failureCode ?? null,
        device: "failed",
        actions: view.canRetryOnDevice ? "failedActive" : "failedFinal",
        showTimer: false
      };
    case "CANCELLED":
      return {
        ...base,
        tone: "error",
        tag: "Đã hủy",
        icon: "ban",
        title: "Đã hủy yêu cầu thanh toán",
        description: view.canRetryOnDevice
          ? "VNPay xác nhận giao dịch đã hủy. Bấm Thử lại để gửi yêu cầu mới sang máy, hoặc hủy yêu cầu."
          : "VNPay xác nhận không có giao dịch. Bấm Đóng để trả ghế, rồi bán lại hoặc chọn phương thức khác.",
        device: "idle",
        actions: view.canRetryOnDevice ? "failedActive" : "closed",
        showTimer: false
      };
    case "EXPIRED":
      return {
        ...base,
        tone: "error",
        tag: "Hết hạn",
        icon: "clock",
        title: "Yêu cầu thanh toán đã hết hạn",
        description: view.canRetryOnDevice
          ? "Yêu cầu trên máy đã hết hạn, chưa thu tiền. Bấm Thử lại để gửi yêu cầu mới, hoặc hủy yêu cầu."
          : "Khách chưa thanh toán trong thời gian cho phép; VNPay xác nhận không có giao dịch. Bấm Đóng để trả ghế.",
        device: "idle",
        actions: view.canRetryOnDevice ? "failedActive" : "closed",
        showTimer: false
      };
    case "NOT_REQUESTED":
      return {
        ...base,
        tone: "error",
        tag: "Đã hủy",
        icon: "ban",
        title: "Yêu cầu thanh toán đã kết thúc",
        description:
          "Không có giao dịch nào đang chờ trên máy. Gửi lại sang SmartPOS hoặc bấm Đóng để trả ghế.",
        device: "idle",
        actions: "failedFinal",
        showTimer: false
      };
    default:
      // Giá trị mới backend thêm sau: coi như chưa xác định, tiếp tục chờ (không phải thất bại).
      return {
        ...base,
        tone: "warning",
        tag: "Chưa xác định",
        icon: "help",
        title: "Chưa xác định kết quả thanh toán",
        description: "Trạng thái chưa được hỗ trợ trên máy tính. Đây không phải thất bại.",
        device: "unknown",
        actions: "unknown"
      };
  }
};

/** Lý do radio SmartPOS bị khóa (tooltip), theo `unavailableReason` của `pos-config`. */
export const getSmartPosUnavailableMessage = (
  reason: VnpaySposClientUnavailableReason | null | undefined,
  terminalCode?: string | null,
  posShortName?: string | null
) => {
  switch (reason) {
    case "PROVIDER_NOT_CONFIGURED":
      return "Rạp chưa cấu hình kết nối VNPay SmartPOS. Chọn phương thức khác và báo quản trị.";
    case "POS_NOT_MAPPED":
      return `Máy bán vé ${posShortName?.trim() || "này"} chưa được gán máy SmartPOS. Báo quản trị viên gán ở Hệ thống › Quản lý SmartPOS.`;
    case "TERMINAL_DISABLED":
      return `Máy SmartPOS${terminalCode ? ` ${terminalCode}` : ""} đang tạm tắt. Báo quản trị viên bật lại ở Hệ thống › Quản lý SmartPOS.`;
    case "BACKEND_UNSUPPORTED":
    default:
      return "SmartPOS chưa được hỗ trợ";
  }
};

export const SMART_POS_PAPER_VOUCHER_MESSAGE =
  "Đơn có voucher giấy chỉ thu phần còn lại bằng tiền mặt, VietQR hoặc VNPayQR.";
export const SMART_POS_ZERO_AMOUNT_MESSAGE = "Đơn không cần thanh toán qua SmartPOS.";

/** `details` của 409 TERMINAL_BUSY: quầy đang dùng máy (máy dùng chung nhiều quầy). */
interface SmartPosBusyDetails {
  busyPosShortName?: string | null;
  busyPosName?: string | null;
  orderId?: number;
}

/**
 * Máy SmartPOS đang thanh toán cho quầy khác (hoặc một đơn khác của quầy này). Không có hàng đợi: thu ngân thử lại
 * khi máy rảnh hoặc chọn phương thức khác.
 */
export const getSmartPosBusyMessage = (details?: unknown, posShortName?: string | null): string => {
  const busy = (details ?? {}) as SmartPosBusyDetails;
  if (busy.busyPosShortName && busy.busyPosShortName === posShortName) {
    return busy.orderId
      ? `Máy SmartPOS đang thanh toán Đơn #${busy.orderId} của quầy này. Hoàn tất hoặc hủy đơn đó trước.`
      : "Máy SmartPOS đang thanh toán một đơn khác của quầy này. Hoàn tất hoặc hủy đơn đó trước.";
  }
  const counter =
    busy.busyPosName?.trim() || (busy.busyPosShortName ? `quầy ${busy.busyPosShortName}` : null);
  return counter
    ? `Máy SmartPOS đang được sử dụng tại ${counter}. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác.`
    : "Máy SmartPOS đang được sử dụng. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác.";
};

/** Lỗi khi gửi yêu cầu sang SmartPOS (E2) đã được backend trả lời: khách chưa bị trừ tiền. */
export interface SmartPosSendErrorContent {
  title: string;
  description: string;
  /** Gửi lại cùng đơn có ý nghĩa (vd. máy bận) hay phải chọn phương thức khác. */
  canResend: boolean;
}

export const getSmartPosSendErrorContent = (
  code: string | null | undefined,
  {
    terminal,
    details,
    posShortName
  }: { terminal: string; details?: unknown; posShortName?: string | null }
): SmartPosSendErrorContent => {
  switch (code) {
    case "BILL_IN_PROGRESS":
      return {
        title: "Giao dịch SmartPOS trước chưa có kết quả",
        description:
          "Đơn còn một giao dịch VNPay có thể thu tiền. Không tạo giao dịch mới, không thu tiền bằng hình thức khác. Chờ kết quả hoặc gọi quản lý ca kiểm tra trên cổng VNPay.",
        canResend: false
      };
    case "PAYMENT_TYPE_MISMATCH":
      return {
        title: "Đơn đang chờ thanh toán bằng hình thức khác",
        description:
          "Đơn đã được gửi sang máy với hình thức khác (QR/thẻ). Hủy yêu cầu đó trước khi đổi hình thức.",
        canResend: false
      };
    case "TERMINAL_BUSY":
      return {
        title: "Máy SmartPOS đang được sử dụng",
        description: `${getSmartPosBusyMessage(details, posShortName)} Chưa gửi gì tới ${terminal}. Máy rảnh thì bấm "Gửi lại".`,
        canResend: true
      };
    case "TERMINAL_MAPPING_CHANGED":
      return {
        title: "Máy SmartPOS của quầy vừa thay đổi",
        description:
          'Quản trị vừa đổi máy SmartPOS của quầy nên chưa gửi gì. Bấm "Gửi lại" để gửi sang máy hiện tại của quầy.',
        canResend: true
      };
    case "TERMINAL_DISABLED":
      return {
        title: "Máy SmartPOS đang tắt",
        description: getSmartPosUnavailableMessage("TERMINAL_DISABLED"),
        canResend: false
      };
    case "REQUEST_OWNED_BY_OTHER_STAFF":
      return {
        title: "Đơn do nhân viên khác gửi sang máy",
        description:
          "Chỉ người đã gửi đơn này hoặc quản lý được gửi lại. Liên hệ người gửi hoặc quản lý.",
        canResend: false
      };
    case "ORDER_STATUS_CHANGED":
      return {
        title: "Đơn vừa đổi trạng thái",
        description:
          "Đơn vừa bị hủy hoặc đổi trạng thái tại quầy. Tải lại đơn trước khi thao tác tiếp.",
        canResend: false
      };
    case "PAYMENT_TYPE_NOT_SUPPORTED":
      return {
        title: "Máy không hỗ trợ hình thức đã chọn",
        description: `${terminal} không hỗ trợ hình thức này. Đóng và chọn hình thức hoặc phương thức khác.`,
        canResend: false
      };
    case "POS_NOT_MAPPED":
      return {
        title: "Quầy chưa được gán máy SmartPOS",
        description: getSmartPosUnavailableMessage("POS_NOT_MAPPED", null, posShortName),
        canResend: false
      };
    case "SPOS_PROVIDER_NOT_CONFIGURED":
      return {
        title: "Chưa cấu hình kết nối VNPay SmartPOS",
        description: getSmartPosUnavailableMessage("PROVIDER_NOT_CONFIGURED"),
        canResend: false
      };
    case "ORDER_POS_MISMATCH":
    case "ORDER_ASSIGNED_TO_OTHER_TERMINAL":
      return {
        title: "Đơn thuộc quầy hoặc máy SmartPOS khác",
        description: "Không gửi được đơn này sang máy của quầy hiện tại.",
        canResend: false
      };
    default:
      return {
        title: "Chưa gửi được yêu cầu sang SmartPOS",
        description: "Hệ thống từ chối yêu cầu. Đóng và chọn phương thức thanh toán khác.",
        canResend: false
      };
  }
};

/** Lỗi `cancel-payment` (E4). */
export const getSmartPosCancelErrorMessage = (code: string | null | undefined) => {
  switch (code) {
    case "REQUEST_OWNED_BY_OTHER_STAFF":
      return "Yêu cầu do nhân viên khác gửi. Chỉ người gửi hoặc quản lý được hủy.";
    case "PROVIDER_UNAVAILABLE":
      return "VNPay chưa phản hồi yêu cầu hủy. Giao dịch giữ nguyên, thử hủy lại sau.";
    case "ORDER_POS_MISMATCH":
      return "Yêu cầu thanh toán thuộc quầy khác.";
    default:
      return "Chưa hủy được yêu cầu thanh toán. Thử lại sau.";
  }
};
