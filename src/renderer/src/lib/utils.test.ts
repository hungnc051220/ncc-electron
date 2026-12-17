import { describe, expect, it } from "vitest";
import { PaymentType } from "@shared/types";
import { formatPaymentMethod, resolvePaymentType } from "./utils";

describe("payment method helpers", () => {
  it.each([
    ["Payments.VNPay.SmartPOS", PaymentType.VNPAY_SPOS, "VNPay SmartPOS"],
    ["VNPay.SmartPOS", PaymentType.VNPAY_SPOS, "VNPay SmartPOS"],
    ["Payments.VNPay", PaymentType.VNPAY, "Quét VNPayQR"],
    ["Payments.VietQR", PaymentType.VIETQR, "Quét VietQR"],
    ["POS", PaymentType.POS, "Tiền mặt"]
  ])(
    "resolves %s and labels it for history/printing",
    (inputValue, expectedType, expectedLabel) => {
      expect(resolvePaymentType(inputValue)).toBe(expectedType);
      expect(formatPaymentMethod(inputValue)).toBe(expectedLabel);
    }
  );

  it("keeps unknown methods readable", () => {
    expect(formatPaymentMethod("Payments.Other")).toBe("Other");
    expect(formatPaymentMethod(undefined)).toBe("--");
  });
});
