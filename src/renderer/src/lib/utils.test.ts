import { describe, expect, it } from "vitest";
import { PaymentType } from "@shared/types";
import {
  compareNaturalText,
  compareNullableText,
  compareText,
  formatPaymentMethod,
  partnerCodeOfPaymentMethod,
  resolvePaymentType
} from "./utils";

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

  it("labels partner (Partner API) orders by partner code", () => {
    expect(formatPaymentMethod("Payments.Partner.ZALOPAY")).toBe("Đại lý ZALOPAY");
    expect(formatPaymentMethod("Payments.Partner.SAMPLE_2")).toBe("Đại lý SAMPLE_2");
    expect(partnerCodeOfPaymentMethod("Payments.Partner.ZALOPAY")).toBe("ZALOPAY");
  });

  it("does not treat malformed partner methods as partner channels", () => {
    expect(partnerCodeOfPaymentMethod("Payments.Partner.zalopay")).toBeNull();
    expect(partnerCodeOfPaymentMethod("Payments.Partner.")).toBeNull();
    expect(partnerCodeOfPaymentMethod("Payments.VNPay")).toBeNull();
    expect(partnerCodeOfPaymentMethod(null)).toBeNull();
    expect(formatPaymentMethod("Payments.Partner.zalopay")).toBe("Partner.zalopay");
    expect(formatPaymentMethod("Payments.VNPay")).toBe("Quét VNPayQR");
  });
});

describe("text compare helpers", () => {
  const samples = [
    "Phòng 10",
    "phòng 2",
    "Ánh",
    "anh",
    "Đức",
    "Duc",
    "",
    "Nguyễn Văn A",
    "nguyen van a",
    "Z9",
    "z10"
  ];
  const sign = (value: number) => Math.sign(value);

  it("giữ đúng kết quả của localeCompare cũ", () => {
    for (const left of samples) {
      for (const right of samples) {
        expect(sign(compareText(left, right))).toBe(
          sign(left.localeCompare(right, "vi", { sensitivity: "base" }))
        );
        expect(sign(compareNaturalText(left, right))).toBe(
          sign(left.localeCompare(right, "vi", { numeric: true, sensitivity: "base" }))
        );
        expect(sign(compareNullableText(left, right))).toBe(
          sign(left.localeCompare(right, undefined, { numeric: true, sensitivity: "base" }))
        );
      }
    }
  });

  it("coi null/undefined như chuỗi rỗng", () => {
    expect(compareText(null, "")).toBe(0);
    expect(compareNaturalText(undefined, null)).toBe(0);
    expect(compareNullableText(null, "a")).toBeLessThan(0);
  });
});
