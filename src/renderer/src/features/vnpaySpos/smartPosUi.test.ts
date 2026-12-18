import type {
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentState,
  VnpaySposRequestStatus
} from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  getSmartPosCancelErrorMessage,
  getSmartPosBusyMessage,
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

  it("Server-to-Server: VNPay chưa xác nhận → chỉ 'đang gửi', không khẳng định máy đã nhận", () => {
    const sending = getSmartPosStatusContent({ status: status("WAITING_DEVICE") });
    expect(sending).toMatchObject({ tag: "Đang gửi yêu cầu", device: "connecting" });
    expect(sending.title).toBe("Đang gửi yêu cầu thanh toán sang VNPay");
    expect(`${sending.title} ${sending.description}`).not.toMatch(
      /máy SmartPOS nhận|app NCC|Android/
    );
    const accepted = getSmartPosStatusContent({ status: status("WAITING_PAYMENT") });
    expect(accepted.description).toMatch(/^VNPay đã nhận yêu cầu/);
  });

  it("UNKNOWN do merchantorder không rõ: câu riêng, không lặp 'không phải thất bại'", () => {
    const initUnknown: VnpaySposOrderPaymentStatus = {
      ...status("UNKNOWN"),
      bill: {
        billNumber: "SP1",
        providerBillRef: null,
        providerAccepted: false,
        orderId: 1,
        paymentType: "VNPAY_QRCODE",
        terminalCode: "SPOS-Q3",
        amount: 1000,
        currency: "VND",
        merchantId: "M",
        terminalId: "T",
        billStatus: "UNKNOWN",
        isFinal: false,
        providerConfirmed: false,
        orderStatusId: 10,
        paymentStatusId: 10,
        failureSource: "TIMEOUT",
        failureCode: "MERCHANTORDER_NO_ANSWER",
        failureReason:
          "Không nhận được phản hồi của VNPay khi khởi tạo giao dịch (VNPay có thể đã tạo yêu cầu)",
        transactionId: null,
        reconcileStatus: "NONE",
        reconcileReason: null,
        expiresAt: "2026-12-01T10:15:00.000Z",
        createdAt: "2026-12-01T10:00:00.000Z",
        updatedAt: "2026-12-01T10:00:00.000Z",
        serverTime: "2026-12-01T10:00:05.000Z"
      }
    };
    const content = getSmartPosStatusContent({ status: initUnknown });
    expect(content.description).toBe(
      "VNPay chưa phản hồi rõ khi khởi tạo giao dịch; yêu cầu có thể đã được tạo. Đây không phải thất bại."
    );
    expect(getSmartPosStatusContent({ status: status("UNKNOWN") }).description).toBe(
      "Đã quá thời gian chờ nhưng VNPay chưa trả kết quả. Đây không phải thất bại."
    );
  });

  it("chưa có trạng thái từ backend: đang gửi (info)", () => {
    const content = getSmartPosStatusContent({ status: null, isStarting: true });
    expect(content.tone).toBe("info");
    expect(content.title).toBe("Đang gửi yêu cầu thanh toán sang VNPay");
  });
});

describe("thông điệp SmartPOS", () => {
  it("lý do khóa radio theo pos-config", () => {
    expect(getSmartPosUnavailableMessage("BACKEND_UNSUPPORTED")).toBe("SmartPOS chưa được hỗ trợ");
    expect(getSmartPosUnavailableMessage("PROVIDER_NOT_CONFIGURED")).toMatch(
      /chưa cấu hình kết nối VNPay SmartPOS/
    );
    expect(getSmartPosUnavailableMessage("POS_NOT_MAPPED")).toMatch(/chưa được gán máy SmartPOS/);
    expect(getSmartPosUnavailableMessage("TERMINAL_DISABLED", "SPOS-Q3")).toMatch(/SPOS-Q3/);
  });

  it("chưa gán máy: nêu mã máy POS hiện tại và nơi gán (Quản lý SmartPOS), không còn trỏ về Cài đặt", () => {
    const actual = getSmartPosUnavailableMessage("POS_NOT_MAPPED", null, " SPOSQA ");
    expect(actual).toBe(
      "Máy bán vé SPOSQA chưa được gán máy SmartPOS. Báo quản trị viên gán ở Hệ thống › Quản lý SmartPOS."
    );
    expect(getSmartPosUnavailableMessage("POS_NOT_MAPPED")).toMatch(
      /^Máy bán vé này chưa được gán/
    );
    const sendError = getSmartPosSendErrorContent("POS_NOT_MAPPED", {
      terminal: "-",
      posShortName: "M3"
    });
    expect(sendError.description).toMatch(/Máy bán vé M3 .*Quản lý SmartPOS/);
    expect(sendError.description).not.toMatch(/Cài đặt/);
  });

  it("máy bận cho gửi lại; lỗi cấu hình thì không", () => {
    const busy = getSmartPosSendErrorContent("TERMINAL_BUSY", {
      terminal: "SPOS-Q3",
      details: { busyPosShortName: "M3", orderId: 412300 },
      posShortName: "M3"
    });
    expect(busy.canResend).toBe(true);
    expect(busy.description).toMatch(/Đơn #412300 của quầy này/);
    expect(busy.description).not.toMatch(/mất kết nối/i);
    expect(
      getSmartPosSendErrorContent("SPOS_PROVIDER_NOT_CONFIGURED", { terminal: "x" }).canResend
    ).toBe(false);
    expect(
      getSmartPosSendErrorContent("REQUEST_OWNED_BY_OTHER_STAFF", { terminal: "x" }).canResend
    ).toBe(false);
  });

  it("máy dùng chung đang thanh toán tại quầy khác: nêu tên quầy, không nêu đơn của quầy đó", () => {
    expect(getSmartPosBusyMessage({ busyPosShortName: "M1", busyPosName: "Quầy 01" }, "M2")).toBe(
      "Máy SmartPOS đang được sử dụng tại Quầy 01. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác."
    );
    expect(getSmartPosBusyMessage({ busyPosShortName: "M1" }, "M2")).toMatch(/tại quầy M1\./);
    expect(getSmartPosBusyMessage(undefined, "M2")).toMatch(/^Máy SmartPOS đang được sử dụng\./);
    const content = getSmartPosSendErrorContent("TERMINAL_BUSY", {
      terminal: "SPOS-01",
      details: { busyPosShortName: "M1", busyPosName: "Quầy 01" },
      posShortName: "M2"
    });
    expect(content).toMatchObject({ title: "Máy SmartPOS đang được sử dụng", canResend: true });
    expect(content.description).toMatch(/tại Quầy 01/);
    expect(
      getSmartPosSendErrorContent("TERMINAL_MAPPING_CHANGED", { terminal: "SPOS-01" }).canResend
    ).toBe(true);
  });

  it("giao dịch trước chưa xác định / khác hình thức: không gửi lại, không gợi ý thu cách khác", () => {
    const inProgress = getSmartPosSendErrorContent("BILL_IN_PROGRESS", { terminal: "x" });
    expect(inProgress.canResend).toBe(false);
    expect(inProgress.description).toMatch(
      /Không tạo giao dịch mới, không thu tiền bằng hình thức khác/
    );
    expect(getSmartPosSendErrorContent("PAYMENT_TYPE_MISMATCH", { terminal: "x" }).canResend).toBe(
      false
    );
  });

  it("lỗi hủy yêu cầu", () => {
    expect(getSmartPosCancelErrorMessage("PROVIDER_UNAVAILABLE")).toMatch(/giữ nguyên/);
    expect(getSmartPosCancelErrorMessage("REQUEST_OWNED_BY_OTHER_STAFF")).toMatch(/nhân viên khác/);
  });
});
