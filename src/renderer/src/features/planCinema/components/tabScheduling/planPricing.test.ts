import type { PlanPricingProps } from "@shared/types";
import { AxiosError, AxiosHeaders } from "axios";
import { describe, expect, it } from "vitest";
import {
  buildStaleComparisonRows,
  getPlanPriceBreakdownRows,
  getPlanPriceFacts,
  getPlanPricingErrorMessage,
  getPricingBlockReason,
  getPricingStaleDetails,
  isPlanPricingReady,
  resolvePriceMode
} from "./planPricing";

const HOLIDAY_PRICING: PlanPricingProps = {
  dayPartId: 17,
  pricings: { D: 100000, T: 90000, V: 95000 },
  baseDateTypeId: 1,
  isHoliday: true,
  holidayName: "Ngày văn hóa",
  applyHolidayPrice: true,
  isPromotionExcluded: false,
  effectiveDateTypeId: 2,
  pricingReason: "HOLIDAY",
  dayPartName: "Ngày lễ - Từ 17h đến trước 23:00",
  pricingVersion: "3f2a9c0d1b7e4a55"
};

const LIST = {
  priceOfPosition1: { seatType: "D", price: 100000 },
  priceOfPosition2: { seatType: "T", price: 90000 },
  priceOfPosition3: { seatType: "V", price: 95000 }
};

const axiosError = (status: number, data: unknown) =>
  new AxiosError("Request failed", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data
  });

/** "nhãn: giá trị" của từng dòng căn cứ giá. */
const facts = (pricing: PlanPricingProps) =>
  getPlanPriceFacts(pricing).map((fact) => `${fact.label}: ${fact.value}`);

describe("getPlanPriceFacts: day type and day part", () => {
  it("24/11/2026 (Thứ 3, ngày lễ, Giá ngày lễ): holiday price with the day part", () => {
    expect(facts(HOLIDAY_PRICING)).toEqual([
      "Loại ngày: Ngày lễ: Ngày văn hóa — áp dụng giá ngày lễ",
      "Khung giờ: Ngày lễ - Từ 17h đến trước 23:00"
    ]);
  });

  it("20/10/2026 (Thứ 3) holiday priced by weekday: weekday price", () => {
    expect(
      facts({
        ...HOLIDAY_PRICING,
        holidayName: "Phụ nữ Việt Nam",
        applyHolidayPrice: false,
        effectiveDateTypeId: 1,
        pricingReason: "BASE",
        dayPartName: "Ngày thường - Từ 17h đến 23:00"
      })
    ).toEqual([
      "Loại ngày: Ngày lễ: Phụ nữ Việt Nam — theo giá ngày thường",
      "Khung giờ: Ngày thường - Từ 17h đến 23:00"
    ]);
  });

  it("31/10/2026 (Thứ 7) holiday priced by weekday: weekend price", () => {
    expect(
      facts({
        ...HOLIDAY_PRICING,
        holidayName: "Halloween",
        baseDateTypeId: 2,
        applyHolidayPrice: false,
        pricingReason: "BASE",
        dayPartName: undefined
      })
    ).toEqual(["Loại ngày: Ngày lễ: Halloween — theo giá cuối tuần"]);
  });

  it("weekend and weekday", () => {
    expect(
      facts({
        dayPartId: 17,
        pricings: {},
        baseDateTypeId: 2,
        isHoliday: false,
        isPromotionExcluded: false,
        pricingReason: "BASE",
        dayPartName: "Ngày lễ - Từ 17h đến trước 23:00"
      })
    ).toEqual([
      "Loại ngày: Cuối tuần — giá theo phân loại ngày",
      "Khung giờ: Ngày lễ - Từ 17h đến trước 23:00"
    ]);
    expect(
      facts({
        dayPartId: 7,
        pricings: {},
        baseDateTypeId: 1,
        isHoliday: false,
        isPromotionExcluded: true,
        pricingReason: "BASE"
      })
    ).toEqual(["Loại ngày: Ngày thường — giá theo phân loại ngày"]);
  });

  it("old backend (no pricingReason): no claim", () => {
    expect(facts({ dayPartId: 7, pricings: { T: 80000 } })).toEqual([]);
  });
});

describe("plan-pricing errors (no 0đ fallback)", () => {
  it.each([
    ["PRICING_DAY_PART_AMBIGUOUS", 400, /Có nhiều khung giờ cùng chứa giờ chiếu này/],
    ["HOLIDAY_PRICE_MODE_UNAVAILABLE", 503, /Không đọc được giá vé áp dụng của ngày lễ này/],
    ["PRICING_DAY_PART_NOT_CONFIGURED", 400, /Chưa có khung giờ nào chứa giờ chiếu này/],
    ["TICKET_SURCHARGE_CONFIG_UNAVAILABLE", 503, /Không đọc được Cấu hình phụ thu vé/],
    ["TICKET_SURCHARGE_DAY_GROUP_UNKNOWN", 400, /nhóm ngày để tính phụ thu phim 3D/]
  ])("%s → clear message and save blocked", (code, status, expected) => {
    const actual = getPlanPricingErrorMessage(axiosError(status, { code, message: "x" }));

    expect(actual).toMatch(expected);
    expect(actual).toMatch(/Chưa thể lưu ca chiếu\.$/);
    expect(
      getPricingBlockReason({
        isQueryEnabled: true,
        isFetching: false,
        isPlaceholderData: false,
        isError: true,
        hasPricing: false,
        errorMessage: actual
      })
    ).toBe(actual);
  });

  it("unknown errors keep the backend message", () => {
    expect(
      getPlanPricingErrorMessage(axiosError(400, { code: "OTHER", message: "Lỗi khác" }))
    ).toBe("Lỗi khác");
  });
});

describe("save gating while pricing loads", () => {
  const ready = {
    isQueryEnabled: true,
    isFetching: false,
    isPlaceholderData: false,
    isError: false,
    hasPricing: true
  };

  it.each([
    ["fetching", { isFetching: true }, "Đang tải giá vé…"],
    ["placeholder (previous price)", { isPlaceholderData: true }, "Đang tải giá vé…"],
    ["error", { isError: true }, "Chưa lấy được giá vé, chưa thể lưu ca chiếu."],
    [
      "no list price",
      { hasPricing: false },
      "Phòng/phiên bản này chưa có giá vé, chưa thể lưu ca chiếu."
    ]
  ])("%s → blocked", (_label, overrides, expectedReason) => {
    expect(isPlanPricingReady({ ...ready, ...overrides })).toBe(false);
    expect(getPricingBlockReason({ ...ready, ...overrides })).toBe(expectedReason);
  });

  it("ready → allowed", () => {
    expect(isPlanPricingReady(ready)).toBe(true);
    expect(getPricingBlockReason(ready)).toBeNull();
  });
});

describe("resolvePriceMode (payload priceMode)", () => {
  const listValues = { priceOfPosition1: 100000, priceOfPosition2: 90000, priceOfPosition3: 95000 };

  it("list prices → LIST", () => {
    expect(resolvePriceMode("LIST", listValues, LIST)).toBe("LIST");
  });

  it("edited prices → MANUAL", () => {
    expect(resolvePriceMode("MANUAL", listValues, LIST)).toBe("MANUAL");
    expect(resolvePriceMode("LIST", { ...listValues, priceOfPosition2: 85000 }, LIST)).toBe(
      "MANUAL"
    );
  });

  it("Đồng giá → UNIFORM (not inferred from equal prices)", () => {
    expect(resolvePriceMode("LIST", { priceOfPosition1: 50000 }, LIST, true)).toBe("UNIFORM");
    expect(resolvePriceMode("MANUAL", listValues, LIST, true)).toBe("UNIFORM");
    const equalPrices = {
      priceOfPosition1: 90000,
      priceOfPosition2: 90000,
      priceOfPosition3: 90000
    };
    expect(resolvePriceMode("MANUAL", equalPrices, LIST)).toBe("MANUAL");
  });
});

describe("409 PRICING_STALE", () => {
  it("reads details and compares requested vs current prices", () => {
    const error = axiosError(409, {
      code: "PRICING_STALE",
      details: {
        requested: {
          daypartId: 7,
          priceOfPosition1: "D:90000",
          priceOfPosition2: "T:80000",
          priceOfPosition3: "V:85000",
          priceOfPosition4: ""
        },
        current: HOLIDAY_PRICING
      }
    });

    const details = getPricingStaleDetails(error)!;

    expect(details.current?.pricingVersion).toBe("3f2a9c0d1b7e4a55");
    expect(buildStaleComparisonRows(details.requested!, details.current)).toEqual([
      { seatType: "D", requested: "90,000", current: "100,000", changed: true },
      { seatType: "T", requested: "80,000", current: "90,000", changed: true },
      { seatType: "V", requested: "85,000", current: "95,000", changed: true }
    ]);
  });

  it("other errors are not stale", () => {
    expect(getPricingStaleDetails(axiosError(400, { code: "PRICE_NOT_CONFIGURED" }))).toBeNull();
  });
});

describe("getPlanPriceBreakdownRows (display only, computed by the backend)", () => {
  const breakdown = (
    seatKind: "NORMAL" | "VIP" | "COUPLE" | null,
    basePrice: number,
    seat: number
  ) => ({
    seatKind,
    surchargeApplicable: seatKind !== null,
    basePrice,
    seatSurcharge: seat,
    versionSurcharge: seatKind ? 15000 : 0,
    durationSurcharge: seatKind ? 10000 : 0,
    totalSurcharge: seatKind ? seat + 25000 : 0,
    finalPrice: seatKind ? basePrice + seat + 25000 : basePrice
  });

  it("CONFIG: one row per seat type in business order, couple shown per ticket and per pair", () => {
    const actual = getPlanPriceBreakdownRows({
      dayPartId: 7,
      pricings: { D: 115000, T: 105000, V: 110000 },
      surchargeMode: "CONFIG",
      priceBreakdown: {
        D: breakdown("COUPLE", 80000, 10000),
        V: breakdown("VIP", 80000, 5000),
        T: breakdown("NORMAL", 80000, 0)
      }
    });

    expect(actual.map((row) => [row.label, row.finalPrice, row.pairPrice])).toEqual([
      ["Ghế thường", 105000, null],
      ["Ghế VIP", 110000, null],
      ["Ghế đôi", 115000, 230000]
    ]);
  });

  it("a position without surcharge keeps its own price", () => {
    const [actual] = getPlanPriceBreakdownRows({
      dayPartId: 5,
      pricings: { DT: 650000 },
      surchargeMode: "CONFIG",
      priceBreakdown: { DT: breakdown(null, 650000, 0) }
    });

    expect(actual).toMatchObject({
      label: "Loại ghế DT",
      finalPrice: 650000,
      surchargeApplicable: false
    });
  });

  it("LEGACY or an older backend → nothing to explain", () => {
    expect(
      getPlanPriceBreakdownRows({
        ...HOLIDAY_PRICING,
        surchargeMode: "LEGACY",
        priceBreakdown: null
      })
    ).toEqual([]);
    expect(getPlanPriceBreakdownRows(HOLIDAY_PRICING)).toEqual([]);
  });
});
