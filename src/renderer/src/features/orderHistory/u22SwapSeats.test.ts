import { describe, expect, it } from "vitest";
import {
  getU22SwapState,
  U22_SWAP_SEAT_TYPE_MESSAGE,
  U22_SWAP_SINGLE_SEAT_MESSAGE
} from "./u22SwapSeats";

const SEAT_TYPES = [
  { id: 7, positionCode: "V" },
  { id: 8, positionCode: "T" },
  { id: 9, positionCode: "D" },
  { id: 10, positionCode: "DT" }
];
const U22_ITEM = {
  planScreenId: 77,
  quantity: 1,
  priceInclTax: 80000,
  discountAmountInclTax: 30000
};
const stateOf = (
  positionIds: number[],
  order: Partial<{
    voucherCode: string | null;
    items: (typeof U22_ITEM)[];
  }> = {}
) =>
  getU22SwapState({
    order: { voucherCode: "U22Ticket", items: [U22_ITEM], ...order },
    planScreeningId: 77,
    selectedSeats: positionIds.map((positionId) => ({ positionId })),
    seatTypes: SEAT_TYPES
  });

describe("getU22SwapState (đổi ghế vé U22 trong cùng suất)", () => {
  it("normal or VIP seat: allowed, the sold U22 price is kept", () => {
    expect(stateOf([8])).toEqual({ blockedMessage: null, keptPrice: 80000 });
    expect(stateOf([7])).toEqual({ blockedMessage: null, keptPrice: 80000 });
  });

  it("couple seat and Hạng A are blocked", () => {
    expect(stateOf([9])?.blockedMessage).toBe(U22_SWAP_SEAT_TYPE_MESSAGE);
    expect(stateOf([10])?.blockedMessage).toBe(U22_SWAP_SEAT_TYPE_MESSAGE);
  });

  it("several seats (chosen or in the order) are blocked", () => {
    expect(stateOf([7, 8])?.blockedMessage).toBe(U22_SWAP_SINGLE_SEAT_MESSAGE);
    expect(stateOf([8], { items: [{ ...U22_ITEM, quantity: 2 }] })?.blockedMessage).toBe(
      U22_SWAP_SINGLE_SEAT_MESSAGE
    );
  });

  it("a regular order or another screening keeps the general swap", () => {
    expect(stateOf([9], { voucherCode: null })).toBeNull();
    expect(stateOf([9], { items: [{ ...U22_ITEM, planScreenId: 78 }] })).toBeNull();
  });

  it("a ticket no longer at a U22 price shows no kept price", () => {
    expect(
      stateOf([8], { items: [{ ...U22_ITEM, discountAmountInclTax: 0 }] })?.keptPrice
    ).toBeNull();
  });
});
