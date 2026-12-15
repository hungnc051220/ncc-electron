import type { TicketSurchargeConfig } from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  coupleSurchargePerTicket,
  getChangedSurchargeFields,
  getSurchargeErrors,
  toSurchargeDraft,
  toSurchargeUpdateDto,
  validateSurchargeField
} from "./surchargeSettings";

const SAVED: TicketSurchargeConfig = {
  isEnabled: false,
  normalSeatSurcharge: 0,
  vipSeatSurcharge: 5000,
  coupleSeatSurcharge: 20000,
  normal3DSurcharge: 15000,
  holiday3DSurcharge: 25000,
  longFilmMinDuration: 150,
  longFilmSurcharge: 10000,
  version: 3,
  updatedUser: "admin",
  updatedOnUtc: "2026-12-14T03:00:00.000Z"
};

describe("surchargeSettings", () => {
  it("lists only the changed fields", () => {
    const inputDraft = { ...toSurchargeDraft(SAVED), isEnabled: true, vipSeatSurcharge: 10000 };

    expect(getChangedSurchargeFields(SAVED, inputDraft)).toEqual(["isEnabled", "vipSeatSurcharge"]);
    expect(getChangedSurchargeFields(SAVED, toSurchargeDraft(SAVED))).toEqual([]);
  });

  it.each([
    ["vipSeatSurcharge", 0, null],
    ["vipSeatSurcharge", -1, "Không được âm"],
    ["vipSeatSurcharge", 1000001, "Tối đa 1.000.000đ"],
    ["vipSeatSurcharge", null, "Nhập mức phụ thu (có thể là 0)"],
    ["coupleSeatSurcharge", 15000, null],
    ["coupleSeatSurcharge", 15001, "Phải chia đều được cho 2 vé (số chẵn)"],
    ["longFilmMinDuration", 150, null],
    ["longFilmMinDuration", 0, "Từ 1 đến 600 phút"],
    ["longFilmMinDuration", null, "Nhập số phút"]
  ] as const)("%s = %p → %p", (field, value, expected) => {
    expect(validateSurchargeField(field, value)).toBe(expected);
  });

  it("collects every invalid field", () => {
    const inputDraft = {
      ...toSurchargeDraft(SAVED),
      vipSeatSurcharge: null,
      longFilmMinDuration: 0
    };

    expect(Object.keys(getSurchargeErrors(inputDraft))).toEqual([
      "vipSeatSurcharge",
      "longFilmMinDuration"
    ]);
  });

  it("builds the PUT body with the version read", () => {
    expect(toSurchargeUpdateDto(toSurchargeDraft(SAVED), 3)).toEqual({
      isEnabled: false,
      normalSeatSurcharge: 0,
      vipSeatSurcharge: 5000,
      coupleSeatSurcharge: 20000,
      normal3DSurcharge: 15000,
      holiday3DSurcharge: 25000,
      longFilmMinDuration: 150,
      longFilmSurcharge: 10000,
      version: 3
    });
  });

  it("couple seat: pair amount split into 2 tickets", () => {
    expect(coupleSurchargePerTicket(20000)).toBe(10000);
    expect(coupleSurchargePerTicket(20001)).toBeNull();
  });
});
