import { describe, expect, it } from "vitest";
import { PRICING, rawScreening } from "../testUtils";
import {
  buildPriceCells,
  hasSeatPrices,
  inferPriceMode,
  parsePrice,
  pricesOf,
  storedPriceModeOf
} from "./screeningPrice";

const cells = (d: string, t: string, v: string) => ({
  priceOfPosition1: d,
  priceOfPosition2: t,
  priceOfPosition3: v,
  priceOfPosition4: ""
});

describe("ô giá của suất chiếu", () => {
  it("đúng thứ tự backend lưu: đôi, thường, VIP", () => {
    expect(buildPriceCells(PRICING)).toEqual(cells("D:95000", "T:80000", "V:85000"));
    expect(buildPriceCells({ ...PRICING, pricings: { T: 80000, D2: 160000 } })).toEqual(
      cells("D2:160000", "T:80000", "")
    );
  });

  it("nhập tay chỉ đổi loại ghế đã sửa, Đồng giá áp cho mọi loại ghế", () => {
    expect(buildPriceCells(PRICING, { priceMode: "MANUAL", manualPrices: { T: 70000 } })).toEqual(
      cells("D:95000", "T:70000", "V:85000")
    );
    expect(buildPriceCells(PRICING, { priceMode: "UNIFORM", uniformPrice: 50000 })).toEqual(
      cells("D:50000", "T:50000", "V:50000")
    );
  });

  it("đọc giá đã lưu theo thứ tự thường, VIP, đôi", () => {
    expect(parsePrice("")).toBeNull();
    expect(pricesOf(cells("D:95000", "T:80000", "")).map((item) => item.code)).toEqual(["T", "D"]);
  });

  it("chưa có giá thì không coi là có giá 0đ", () => {
    expect(hasSeatPrices(null)).toBe(false);
    expect(hasSeatPrices({ ...PRICING, pricings: {} })).toBe(false);
    expect(hasSeatPrices(PRICING)).toBe(true);
  });
});

describe("nguồn giá đang lưu", () => {
  it("lấy nguồn giá backend ghi, suất cũ thì trả null", () => {
    expect(storedPriceModeOf(rawScreening(1, "09:00"))).toBe("LIST");
    expect(
      storedPriceModeOf({ u22Policy: { priceMode: "LEGACY_UNSPECIFIED" } as never })
    ).toBeNull();
    expect(storedPriceModeOf({})).toBeNull();
  });

  it("suất cũ: khớp giá bảng là LIST, lệch hoặc không tra được là MANUAL", () => {
    const raw = rawScreening(1, "09:00");
    expect(inferPriceMode(raw, PRICING)).toBe("LIST");
    expect(inferPriceMode({ ...raw, priceOfPosition2: "T:70000" }, PRICING)).toBe("MANUAL");
    expect(inferPriceMode(raw, null)).toBe("MANUAL");
  });
});
