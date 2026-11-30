import { describe, expect, it } from "vitest";
import {
  addSharingSplitFields,
  getConfigChanges,
  isConfigChanged,
  splitTicket,
  toSharingSplitFields,
  validateBaseTicketPrice
} from "./revenueSplit";

describe("revenueSplit", () => {
  it("reproduces the example of the task (base 70.000, film surcharge 10.000, 50/50)", () => {
    const actualNormal = splitTicket({
      seatPrice: 85000,
      filmSurcharge: 10000,
      baseTicketPrice: 70000,
      rate: 0.5
    });
    const actualVip = splitTicket({
      seatPrice: 90000,
      filmSurcharge: 10000,
      baseTicketPrice: 70000,
      rate: 0.5
    });
    expect(actualNormal).toEqual({
      customerPays: 95000,
      shareable: 70000,
      seatSurcharge: 15000,
      filmSurcharge: 10000,
      totalSurcharge: 25000,
      nccRevenue: 60000,
      ownerRevenue: 35000
    });
    expect(actualVip).toMatchObject({
      customerPays: 100000,
      seatSurcharge: 20000,
      totalSurcharge: 30000,
      nccRevenue: 65000,
      ownerRevenue: 35000
    });
  });

  it("never makes a negative seat surcharge when the seat is cheaper than the base price", () => {
    const actual = splitTicket({
      seatPrice: 55000,
      filmSurcharge: 0,
      baseTicketPrice: 70000,
      rate: 0.55
    });
    expect(actual.seatSurcharge).toBe(0);
    expect(actual.shareable).toBe(55000);
    expect(actual.nccRevenue + actual.ownerRevenue).toBe(55000);
  });

  it.each([
    [null, true, "Nhập giá vé gốc trước khi bật."],
    [null, false, null],
    [70000, true, null],
    [70500, true, "Giá vé gốc phải là bội số của 1.000đ."],
    [500, false, "Giá vé gốc từ 1.000đ đến 1.000.000đ."],
    [1001000, true, "Giá vé gốc từ 1.000đ đến 1.000.000đ."]
  ])("validates %s (enabled=%s)", (inputValue, inputEnabled, expected) => {
    expect(validateBaseTicketPrice(inputValue, inputEnabled)).toBe(expected);
  });

  it("detects a change of either switch or of the price", () => {
    const saved = { enabled: true, baseTicketPrice: 70000, u22SurchargeEnabled: false };
    expect(isConfigChanged(saved, { ...saved })).toBe(false);
    expect(isConfigChanged(saved, { ...saved, enabled: false })).toBe(true);
    expect(isConfigChanged(saved, { ...saved, baseTicketPrice: 80000 })).toBe(true);
    expect(isConfigChanged(saved, { ...saved, u22SurchargeEnabled: true })).toBe(true);
  });

  it("lists every changed field in Vietnamese, the U22 switch flagged as a selling price change", () => {
    const actual = getConfigChanges(
      { enabled: false, baseTicketPrice: 70000, u22SurchargeEnabled: false },
      { enabled: true, baseTicketPrice: 75000, u22SurchargeEnabled: true }
    );
    expect(actual.map(({ label, before, after }) => `${label}: ${before} → ${after}`)).toEqual([
      "Phân chia doanh thu phụ thu: Tắt → Bật",
      "Giá vé gốc: 70.000đ → 75.000đ",
      "Phụ thu phim dài cho vé U22: Tắt → Bật"
    ]);
    expect(actual.map((change) => change.affectsSellingPrice)).toEqual([false, false, true]);
  });

  it("reads an old backend row (no split fields) as the former split", () => {
    expect(toSharingSplitFields({ totalRevenue: 1000000 })).toEqual({
      shareableRevenue: 1000000,
      seatSurcharge: 0,
      filmSurcharge: 0,
      totalSurcharge: 0,
      unallocatedRevenue: 0,
      unallocatedTickets: 0
    });
  });

  it("sums the split fields of two periods of one film", () => {
    const actual = addSharingSplitFields(
      toSharingSplitFields({
        totalRevenue: 195000,
        shareableRevenue: 140000,
        seatSurcharge: 35000,
        filmSurcharge: 20000
      }),
      toSharingSplitFields({
        totalRevenue: 90000,
        unallocatedRevenue: 45000,
        unallocatedTickets: 1
      })
    );
    expect(actual).toEqual({
      shareableRevenue: 230000,
      seatSurcharge: 35000,
      filmSurcharge: 20000,
      totalSurcharge: 55000,
      unallocatedRevenue: 45000,
      unallocatedTickets: 1
    });
  });
});
