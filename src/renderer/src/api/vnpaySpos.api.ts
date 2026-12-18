import { api } from "@renderer/api/client";
import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorStatus,
  isRetryableApiError
} from "@renderer/lib/apiError";
import type {
  VnpaySposCancelPaymentDto,
  VnpaySposClientUnavailableReason,
  VnpaySposCreatePaymentRequestDto,
  VnpaySposOrderPaymentStatus,
  VnpaySposPosConfig,
  VnpaySposPosConfigResult,
  VnpaySposCounter,
  VnpaySposTerminal,
  VnpaySposUpsertTerminalDto
} from "@shared/types";

const VNPAY_SPOS_BASE_PATH = "/api/pos/vnpay/spos";

/** Chu kỳ polling mặc định khi backend không trả `pollIntervalSeconds` hợp lệ (§9). */
export const VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS = 3;

const SERVER_UNAVAILABLE_REASONS: VnpaySposClientUnavailableReason[] = [
  "PROVIDER_NOT_CONFIGURED",
  "POS_NOT_MAPPED",
  "TERMINAL_DISABLED"
];

const createUnavailableConfig = (
  posShortName: string,
  unavailableReason: VnpaySposClientUnavailableReason
): VnpaySposPosConfigResult => ({
  providerReady: false,
  available: false,
  posShortName,
  terminal: null,
  unavailableReason,
  pollIntervalSeconds: VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS,
  serverTime: null
});

/** Lý do khi `pos-config` trả 404: backend cũ chưa có route, trừ khi body mang mã lý do đã biết. */
const resolveNotFoundReason = (error: unknown): VnpaySposClientUnavailableReason => {
  const code = getApiErrorCode(error) as VnpaySposClientUnavailableReason | undefined;
  return code && SERVER_UNAVAILABLE_REASONS.includes(code) ? code : "BACKEND_UNSUPPORTED";
};

export interface VnpaySposApiErrorInfo {
  /** `response.data.code` (vd. `TERMINAL_BUSY`); `undefined` khi không có phản hồi. */
  code?: string;
  status?: number;
  details?: unknown;
  /** Mất mạng/timeout/5xx: request có thể đã được xử lý, gọi lại an toàn. */
  retryable: boolean;
}

/** Thông tin lỗi theo format `{ statusCode, code, message, details? }`; client chỉ dựa vào `code`. */
export const getVnpaySposErrorInfo = (error: unknown): VnpaySposApiErrorInfo => ({
  code: getApiErrorCode(error),
  status: getApiErrorStatus(error),
  details: getApiErrorDetails(error),
  retryable: isRetryableApiError(error)
});

export const vnpaySposApi = {
  /** E1. Backend cũ (404) → `available: false`, `unavailableReason: "BACKEND_UNSUPPORTED"`. */
  getPosConfig: async (posShortName: string): Promise<VnpaySposPosConfigResult> => {
    try {
      const res = await api.get<VnpaySposPosConfig>(`${VNPAY_SPOS_BASE_PATH}/pos-config`, {
        params: { posShortName }
      });
      return res.data;
    } catch (error) {
      if (getApiErrorStatus(error) !== 404) throw error;
      return createUnavailableConfig(posShortName, resolveNotFoundReason(error));
    }
  },

  /**
   * E2. Thu đơn trên SmartPOS của quầy: backend lưu bill rồi gọi VNPay `merchantorder` (QR hoặc thẻ), VNPay đẩy
   * yêu cầu xuống máy. Gọi lại cho cùng đơn khi bill còn chờ trả lại cùng bill (không tạo giao dịch VNPay thứ hai).
   * Không gửi số tiền: backend lấy từ đơn.
   */
  createPaymentRequest: async (
    dto: VnpaySposCreatePaymentRequestDto
  ): Promise<VnpaySposOrderPaymentStatus> => {
    const res = await api.post<VnpaySposOrderPaymentStatus>(
      `${VNPAY_SPOS_BASE_PATH}/payment-requests`,
      {
        orderId: dto.orderId,
        posShortName: dto.posShortName,
        paymentType: dto.paymentType
      }
    );
    return res.data;
  },

  /** E3. Trạng thái thanh toán của đơn (nguồn sự thật cho polling/socket). */
  getOrderStatus: async (orderId: number): Promise<VnpaySposOrderPaymentStatus> => {
    const res = await api.get<VnpaySposOrderPaymentStatus>(
      `${VNPAY_SPOS_BASE_PATH}/orders/${encodeURIComponent(orderId)}/status`
    );
    return res.data;
  },

  /**
   * E4. Hủy yêu cầu thanh toán (không hủy đơn). Backend gửi `merchantcancelorder` khi được bật; VNPay chưa xác
   * nhận → `CANCEL_REQUESTED` (giao dịch vẫn có thể thu tiền).
   */
  cancelPayment: async (
    orderId: number,
    dto: VnpaySposCancelPaymentDto
  ): Promise<VnpaySposOrderPaymentStatus> => {
    const reason = dto.reason?.trim();
    const res = await api.post<VnpaySposOrderPaymentStatus>(
      `${VNPAY_SPOS_BASE_PATH}/orders/${encodeURIComponent(orderId)}/cancel-payment`,
      reason ? { posShortName: dto.posShortName, reason } : { posShortName: dto.posShortName }
    );
    return res.data;
  },

  /**
   * Quản trị (§5.3): danh sách SmartPOS và quầy được gán. Chỉ role admin/super_admin; tài khoản khác
   * nhận 403 (Electron dùng chính kết quả này để biết có được sửa liên kết hay không).
   */
  listTerminals: async (): Promise<VnpaySposTerminal[]> => {
    const res = await api.get<VnpaySposTerminal[]>(`${VNPAY_SPOS_BASE_PATH}/terminals`);
    return res.data;
  },

  /** Quản trị: quầy có thể gán cho SmartPOS (tên quầy, máy đang dùng). */
  listCounters: async (): Promise<VnpaySposCounter[]> => {
    const res = await api.get<VnpaySposCounter[]>(`${VNPAY_SPOS_BASE_PATH}/terminals/counters`);
    return res.data;
  },

  /**
   * Quản trị (§5.3): tạo/sửa SmartPOS và danh sách quầy dùng chung. Quầy thuộc máy khác chưa xác nhận chuyển → 409
   * `POS_ALREADY_MAPPED`; máy đang thanh toán không tắt, không đổi mã VNPay, không bỏ quầy đang thanh toán → 409
   * `TERMINAL_BUSY`.
   */
  upsertTerminal: async (
    terminalCode: string,
    dto: VnpaySposUpsertTerminalDto
  ): Promise<VnpaySposTerminal> => {
    const res = await api.put<VnpaySposTerminal>(
      `${VNPAY_SPOS_BASE_PATH}/terminals/${encodeURIComponent(terminalCode)}`,
      dto
    );
    return res.data;
  }
};
