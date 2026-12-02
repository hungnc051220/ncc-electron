import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import type { OrderDto } from "@renderer/api/orders.api";
import {
  FESTIVAL_PROMOTION_NOTICE,
  getFestivalPromotionErrorMessage,
  isFestivalFilm,
  isFestivalPromotionError,
  stripFestivalPromotions
} from "./festivalPolicy";

const createAxiosError = (status: number, data: unknown) => {
  const config = { headers: new AxiosHeaders() };
  const response = { status, statusText: "", headers: {}, config, data } as AxiosResponse;
  return new AxiosError(
    "Request failed with status code 400",
    "ERR_TEST",
    config,
    undefined,
    response
  );
};

describe("isFestivalFilm", () => {
  it("nhận diện phim Liên hoan phim theo StatusCode", () => {
    expect(isFestivalFilm("FESTIVAL")).toBe(true);
    expect(isFestivalFilm(" festival ")).toBe(true);
  });

  it("phim thường hoặc thiếu StatusCode không phải Liên hoan phim", () => {
    expect(isFestivalFilm("SHOWING")).toBe(false);
    expect(isFestivalFilm("FESTIVAL_2026")).toBe(false);
    expect(isFestivalFilm("")).toBe(false);
    expect(isFestivalFilm(null)).toBe(false);
    expect(isFestivalFilm(undefined)).toBe(false);
  });
});

describe("stripFestivalPromotions", () => {
  it("bỏ mọi ưu đãi, giữ thẻ thành viên để nhận diện khách", () => {
    const inputBody: OrderDto = {
      planScreenId: 1,
      floorNo: 1,
      paymentMethodSystemName: "POS",
      posName: "POS 1",
      posShortName: "P1",
      listChairIndexF1: "1,2",
      listChairValueF1: "A1,A2",
      customerId: 7,
      memberCardCode: "NCC0001",
      discountGroups: [{ discountId: 3, chairIndices: ["1"] }],
      discountId: 3,
      voucherCode: "U22Ticket",
      expectedU22Price: 45000,
      pointCard: 10,
      pointReward: 100,
      paperVouchers: [{ batchId: 1, quantity: 1, faceValue: 50000 }],
      paperVoucherRequestId: "id",
      paperVoucherQuoteHash: "hash",
      expectedRemainingPayable: 0
    };

    const actualBody = stripFestivalPromotions(inputBody);

    expect(actualBody).toEqual({
      planScreenId: 1,
      floorNo: 1,
      paymentMethodSystemName: "POS",
      posName: "POS 1",
      posShortName: "P1",
      listChairIndexF1: "1,2",
      listChairValueF1: "A1,A2",
      customerId: 7,
      memberCardCode: "NCC0001"
    });
    expect(inputBody.discountGroups).toHaveLength(1);
  });
});

describe("lỗi FESTIVAL_PROMOTION_NOT_ALLOWED", () => {
  it("hiện nguyên văn thông báo của backend", () => {
    const inputError = createAxiosError(400, {
      code: "FESTIVAL_PROMOTION_NOT_ALLOWED",
      message: "Suất Liên hoan phim không áp dụng ưu đãi"
    });

    expect(isFestivalPromotionError(inputError)).toBe(true);
    expect(getFestivalPromotionErrorMessage(inputError)).toBe(
      "Suất Liên hoan phim không áp dụng ưu đãi"
    );
  });

  it("backend không gửi nội dung thì dùng thông báo chuẩn", () => {
    const inputError = createAxiosError(400, { code: "FESTIVAL_PROMOTION_NOT_ALLOWED" });

    expect(getFestivalPromotionErrorMessage(inputError)).toBe(FESTIVAL_PROMOTION_NOTICE);
  });

  it("lỗi khác không phải lỗi Liên hoan phim", () => {
    expect(isFestivalPromotionError(createAxiosError(400, { code: "OTHER" }))).toBe(false);
    expect(isFestivalPromotionError(new Error("boom"))).toBe(false);
  });
});
