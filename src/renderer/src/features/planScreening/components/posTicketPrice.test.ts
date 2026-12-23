import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { describe, expect, it } from "vitest";
import type { ListSeat } from "@shared/types";
import { formatMoney } from "@renderer/lib/utils";
import {
  getPosPriceChangedMessage,
  getTicketAmount,
  isPosPriceChangedError,
  withFreshSeatPrices
} from "./posTicketPrice";

const seat = (overrides: Partial<ListSeat>): ListSeat =>
  ({
    seat: "[0:0]",
    floor: 1,
    code: "A1",
    price: 81000,
    type: 0,
    status: 0,
    ...overrides
  }) as ListSeat;

const apiError = (status: number, data: unknown) => {
  const config = { headers: new AxiosHeaders() };
  const response = { status, statusText: "", headers: {}, config, data } as AxiosResponse;
  return new AxiosError("Request failed", AxiosError.ERR_BAD_REQUEST, config, undefined, response);
};

describe("posTicketPrice", () => {
  it("getTicketAmount sums the seat map prices of the selected seats", () => {
    expect(getTicketAmount([seat({ price: 81000 }), seat({ seat: "[0:1]", price: 86000 })])).toBe(
      167000
    );
    expect(getTicketAmount([])).toBe(0);
  });

  it("isPosPriceChangedError: only 409 PRICE_CHANGED", () => {
    expect(isPosPriceChangedError(apiError(409, { code: "PRICE_CHANGED" }))).toBe(true);
    expect(isPosPriceChangedError(apiError(400, { code: "PRICE_CHANGED" }))).toBe(false);
    expect(isPosPriceChangedError(apiError(409, { code: "U22_PRICE_CHANGED" }))).toBe(false);
    expect(isPosPriceChangedError(new Error("offline"))).toBe(false);
  });

  it("message names old → new amounts when the backend sends them", () => {
    const message = getPosPriceChangedMessage(
      apiError(409, {
        code: "PRICE_CHANGED",
        expectedTicketAmount: 81000,
        currentTicketAmount: 91000
      })
    );

    expect(message).toBe(
      `Tổng tiền vé vừa đổi từ ${formatMoney(81000)} thành ${formatMoney(91000)}. Chưa tạo đơn. ` +
        "Đã cập nhật giá mới, vui lòng kiểm tra lại số tiền rồi thanh toán lại."
    );
  });

  it("message stays generic without amounts", () => {
    expect(getPosPriceChangedMessage(apiError(409, { code: "PRICE_CHANGED" }))).toMatch(
      /^Giá vé của suất chiếu vừa thay đổi\. Chưa tạo đơn\./
    );
  });

  it("withFreshSeatPrices keeps the selection, takes the reloaded prices (per floor), leaves unknown seats", () => {
    const selected = [
      seat({ seat: "[0:0]", code: "A1", price: 81000 }),
      seat({ seat: "[0:0]", floor: 2, code: "B1", price: 81000 }),
      seat({ seat: "[9:9]", code: "Z9", price: 81000 })
    ];
    const detail = {
      listSeats: [
        [seat({ seat: "[0:0]", code: "A1", price: 91000 })],
        [seat({ seat: "[0:0]", floor: 2, code: "B1", price: 81000 })]
      ]
    };

    const actual = withFreshSeatPrices(selected, detail);

    expect(actual.map((item) => [item.code, item.price])).toEqual([
      ["A1", 91000],
      ["B1", 81000],
      ["Z9", 81000]
    ]);
    expect(actual[1]).toBe(selected[1]);
    expect(actual[2]).toBe(selected[2]);
  });
});
