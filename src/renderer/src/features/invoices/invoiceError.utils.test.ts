import { describe, expect, it } from "vitest";
import { describeInvoiceError } from "./invoiceError.utils";

describe("describeInvoiceError", () => {
  it.each([
    ["INVOICE_VALID_INPUT_INVALID_BUYER_TAX_CODE", "Mã số thuế người mua không hợp lệ"],
    [
      "E-invoice issuance failed for order 10207317: INVOICE_VALID_INPUT_INVALID_BUYER_TAX_CODE",
      "Mã số thuế người mua không hợp lệ"
    ],
    ["INVOICE_SERIAL_NOT_FOUND", "Ký hiệu hóa đơn chưa có trên Viettel"],
    ["unauthorized", "Không đăng nhập được Viettel"],
    ["STRING_VALUE_INFO_UPDATE_MAX_LENGTH", "Thông tin trên hóa đơn quá dài"],
    ["Timeout: Request failed to complete in 15000ms", "Mất kết nối"],
    ["read ECONNRESET", "Mất kết nối"],
    ["GENERAL", "Hệ thống hóa đơn đang lỗi"],
    ["route:RibbonRoutingFilter", "Hệ thống hóa đơn đang lỗi"],
    ["Request processing failed; nested exception is org", "Hệ thống hóa đơn đang lỗi"],
    ["400", "Bị từ chối khi xuất"]
  ])("explains %s", (raw, expected) => {
    expect(describeInvoiceError(raw)).toContain(expected);
  });

  it("keeps an unknown reason as it is", () => {
    expect(describeInvoiceError("Không tìm thấy phim của suất chiếu")).toBe(
      "Không tìm thấy phim của suất chiếu"
    );
  });
});
