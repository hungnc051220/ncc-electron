import type {
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentState,
  VnpaySposRequestStatus
} from "@shared/types";

export type SmartPosPaymentTone = "waiting" | "success" | "error" | "unknown" | "warning";

export interface SmartPosPaymentStateView {
  tone: SmartPosPaymentTone;
  /** Không còn gì để chờ: dừng polling (§9). */
  isFinal: boolean;
  /** Được gọi `cancel-payment` (hủy yêu cầu/bill, không hủy đơn). */
  canCancel: boolean;
  /** Bill mới nhất kết thúc không thu tiền nhưng yêu cầu còn `ACTIVE`: khách thử lại trên máy. */
  canRetryOnDevice: boolean;
  /** Chưa giao / yêu cầu đã kết thúc: được giao lại cho SmartPOS (`payment-requests`). */
  canRequestAgain: boolean;
}

const view = (
  tone: SmartPosPaymentTone,
  isFinal: boolean,
  flags: Partial<Pick<SmartPosPaymentStateView, "canCancel" | "canRetryOnDevice">> = {}
): SmartPosPaymentStateView => ({
  tone,
  isFinal,
  canCancel: flags.canCancel ?? false,
  canRetryOnDevice: flags.canRetryOnDevice ?? false,
  canRequestAgain: false
});

/**
 * Cách hiển thị/thao tác cho `paymentState` (§6.2). `UNKNOWN` không phải thất bại; `FAILED`/
 * `CANCELLED`/`EXPIRED` chỉ kết thúc khi yêu cầu không còn `ACTIVE` (máy còn có thể tạo bill mới).
 */
export const getSmartPosPaymentStateView = (
  paymentState: VnpaySposPaymentState,
  requestStatus?: VnpaySposRequestStatus | null
): SmartPosPaymentStateView => {
  const requestActive = requestStatus === "ACTIVE";

  switch (paymentState) {
    case "PAID":
      return view("success", true);
    case "ORDER_CLOSED":
      return view("error", true);
    case "RECONCILE_REQUIRED":
      return view("warning", true);
    case "WAITING_DEVICE":
    case "WAITING_PAYMENT":
    case "PROCESSING":
      return view("waiting", false, { canCancel: true });
    case "CANCEL_REQUESTED":
      return view("waiting", false);
    case "UNKNOWN":
      return view("unknown", false, { canCancel: true });
    case "FAILED":
    case "CANCELLED":
    case "EXPIRED":
      return {
        ...view("error", !requestActive, {
          canCancel: requestActive,
          canRetryOnDevice: requestActive
        }),
        canRequestAgain: !requestActive
      };
    case "NOT_REQUESTED":
      return { ...view("warning", true), canRequestAgain: true };
    default:
      // Giá trị mới backend thêm sau: coi như chưa xác định, tiếp tục chờ.
      return view("unknown", false);
  }
};

export const getSmartPosStatusView = (
  status: Pick<VnpaySposOrderPaymentStatus, "paymentState" | "request">
) => getSmartPosPaymentStateView(status.paymentState, status.request?.requestStatus);

export const isSmartPosStatusFinal = (
  status: Pick<VnpaySposOrderPaymentStatus, "paymentState" | "request">
) => getSmartPosStatusView(status).isFinal;

/** Chỉ thành công khi backend xác nhận đơn đã thanh toán; không bao giờ suy ra từ payload socket. */
export const isSmartPosStatusPaid = (
  status: Pick<VnpaySposOrderPaymentStatus, "paymentState" | "isPaid">
) => status.paymentState === "PAID" && status.isPaid === true;
