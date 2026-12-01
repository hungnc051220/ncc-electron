import type {
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentState,
  VnpaySposRequestStatus
} from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  getSmartPosCancelErrorMessage,
  getSmartPosSendErrorContent,
  getSmartPosStatusContent,
  getSmartPosUnavailableMessage
} from "./smartPosUi";

const status = (
  paymentState: VnpaySposPaymentState,
  requestStatus: VnpaySposRequestStatus = "ACTIVE"
): VnpaySposOrderPaymentStatus => ({
  orderId: 1,
  orderStatusId: 10,
  paymentStatusId: 10,
  isPaid: paymentState === "PAID",
  paymentState,
  reconcileRequired: false,
  request: {
    requestId: "r",
    terminalCode: "SPOS-Q3",
    terminalName: "SmartPOS Quầy 3",
    posShortName: "M3",
    requestStatus,
    paymentType: "VNPAY_QRCODE",
    createdAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2026-12-01T10:15:00.000Z"
  },
  bill: null,
  serverTime: "2026-12-01T10:00:05.000Z"
});

describe("getSmartPosStatusContent (semantic color đã duyệt)", () => {
  it.each<[VnpaySposPaymentState, VnpaySposRequestStatus, string]>([
    ["PAID", "COMPLETED", "success"],
    ["FAILED", "ACTIVE", "error"],
    ["CANCELLED", "CANCELLED", "error"],
    ["EXPIRED", "EXPIRED", "error"],
    ["UNKNOWN", "ACTIVE", "warning"],
    ["RECONCILE_REQUIRED", "COMPLETED", "warning"],
    ["CANCEL_REQUESTED", "ACTIVE", "warning"],
    ["WAITING_DEVICE", "ACTIVE", "info"],
    ["WAITING_PAYMENT", "ACTIVE", "info"],
    ["PROCESSING", "ACTIVE", "info"]
  ])("%s → %s", (paymentState, requestStatus, tone) => {
    expect(getSmartPosStatusContent({ status: status(paymentState, requestStatus) }).tone).toBe(
      tone
    );
  });

  it("UNKNOWN không phải thất bại: không có nút thử lại, cho đóng chạy nền", () => {
    const content = getSmartPosStatusContent({ status: status("UNKNOWN") });
    expect(content.actions).toBe("unknown");
    expect(content.title).not.toMatch(/không thành công|thất bại/i);
    expect(content.steps).toHaveLength(3);
  });

  it("đang kiểm tra giao dịch: info, không đổi nghĩa trạng thái", () => {
    const content = getSmartPosStatusContent({
      status: status("WAITING_PAYMENT"),
      isChecking: true
    });
    expect(content.tone).toBe("info");
    expect(content.title).toBe("Đang kiểm tra giao dịch với VNPay…");
  });

  it("hình thức QR / thẻ quyết định nội dung chờ thanh toán", () => {
    const qr = getSmartPosStatusContent({ status: status("WAITING_PAYMENT") });
    expect(qr.title).toBe("Mời khách quét mã QR trên máy SmartPOS");
    expect(qr.device).toBe("payQr");
    const card = getSmartPosStatusContent({
      status: {
        ...status("WAITING_PAYMENT"),
        request: { ...status("WAITING_PAYMENT").request!, paymentType: "VNPAY_SPOS_CARD" }
      }
    });
    expect(card.title).toBe("Mời khách thanh toán thẻ trên máy SmartPOS");
    expect(card.device).toBe("pay");
  });

  it("bill lỗi khi yêu cầu còn hiệu lực: thử lại + hủy; yêu cầu đã kết thúc: chỉ đóng", () => {
    expect(getSmartPosStatusContent({ status: status("FAILED", "ACTIVE") }).actions).toBe(
      "failedActive"
    );
    expect(getSmartPosStatusContent({ status: status("CANCELLED", "CANCELLED") }).actions).toBe(
      "closed"
    );
    expect(getSmartPosStatusContent({ status: status("EXPIRED", "EXPIRED") }).actions).toBe(
      "closed"
    );
  });

  it("chưa có trạng thái từ backend: đang gửi (info)", () => {
    const content = getSmartPosStatusContent({ status: null, isStarting: true });
    expect(content.tone).toBe("info");
    expect(content.title).toBe("Đang gửi yêu cầu sang máy SmartPOS");
  });
});

describe("thông điệp SmartPOS", () => {
  it("lý do khóa radio theo pos-config", () => {
    expect(getSmartPosUnavailableMessage("BACKEND_UNSUPPORTED")).toBe("SmartPOS chưa được hỗ trợ");
    expect(getSmartPosUnavailableMessage("FEATURE_DISABLED")).toMatch(/đang tắt/);
    expect(getSmartPosUnavailableMessage("POS_NOT_MAPPED")).toMatch(/chưa được gán máy SmartPOS/);
    expect(getSmartPosUnavailableMessage("TERMINAL_DISABLED", "SPOS-Q3")).toMatch(/SPOS-Q3/);
  });

  it("máy bận cho gửi lại; lỗi cấu hình thì không", () => {
    const busy = getSmartPosSendErrorContent("TERMINAL_BUSY", {
      terminal: "SPOS-Q3",
      details: { orderId: 412300 }
    });
    expect(busy.canResend).toBe(true);
    expect(busy.description).toMatch(/Đơn #412300/);
    expect(getSmartPosSendErrorContent("SPOS_DISABLED", { terminal: "x" }).canResend).toBe(false);
    expect(
      getSmartPosSendErrorContent("REQUEST_OWNED_BY_OTHER_STAFF", { terminal: "x" }).canResend
    ).toBe(false);
  });

  it("lỗi hủy yêu cầu", () => {
    expect(getSmartPosCancelErrorMessage("PROVIDER_UNAVAILABLE")).toMatch(/giữ nguyên/);
    expect(getSmartPosCancelErrorMessage("REQUEST_OWNED_BY_OTHER_STAFF")).toMatch(/nhân viên khác/);
  });
});
