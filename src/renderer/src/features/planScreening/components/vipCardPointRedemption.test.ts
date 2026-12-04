import { describe, expect, it } from "vitest";
import {
  getMaxPointRedemptionAmount,
  isValidPointRedemptionIncrement,
  normalizeMaxDiscountPercent,
  roundPointRedemptionLimitDown,
  roundPointRedemptionLimitUp
} from "./vipCardPointRedemption";

describe("vipCardPointRedemption", () => {
  it("only accepts whole thousand point increments", () => {
    expect(isValidPointRedemptionIncrement(5000)).toBe(true);
    expect(isValidPointRedemptionIncrement(6000)).toBe(true);
    expect(isValidPointRedemptionIncrement(5001)).toBe(false);
    expect(isValidPointRedemptionIncrement(5069)).toBe(false);
  });

  it("aligns redemption limits to whole thousand point increments", () => {
    expect(roundPointRedemptionLimitUp(5001)).toBe(6000);
    expect(roundPointRedemptionLimitDown(6069)).toBe(6000);
  });

  it("limits the redemption amount by maxDiscountPercent of the order total", () => {
    expect(getMaxPointRedemptionAmount(100000, 50)).toBe(50000);
    expect(getMaxPointRedemptionAmount(95000, 33)).toBe(31350);
  });

  it("treats missing or out-of-range maxDiscountPercent as no extra limit", () => {
    expect(getMaxPointRedemptionAmount(100000, undefined)).toBe(100000);
    expect(getMaxPointRedemptionAmount(100000, null)).toBe(100000);
    expect(getMaxPointRedemptionAmount(100000, 0)).toBe(100000);
    expect(getMaxPointRedemptionAmount(100000, 100)).toBe(100000);
    expect(normalizeMaxDiscountPercent(150)).toBeNull();
    expect(normalizeMaxDiscountPercent(Number.NaN)).toBeNull();
  });
});
