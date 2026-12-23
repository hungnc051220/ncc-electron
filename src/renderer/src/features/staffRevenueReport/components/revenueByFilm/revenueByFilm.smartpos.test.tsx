import type { RevenuesByFilmProps } from "@shared/types";
import { describe, expect, it } from "vitest";
import { buildRevenueByFilmRows, getActualRemittance, SMART_POS_COLUMN_TITLE } from ".";

/** Suất chiếu bán tại quầy: 300.000đ, trong đó 95.000đ VietQR và 190.000đ trên máy VNPay SmartPOS. */
const screen = {
  planScreenId: 11,
  projectDate: "2026-12-23",
  projectTime: "09:20",
  roomName: "9",
  isOnline: false,
  totalInvitationQuantity: 0,
  totalContractQuantity: 0,
  totalQuantity: 3,
  totalSale: 300000,
  saleVnPayQr: 0,
  saleVietQr: 95000,
  saleSmartPos: 190000,
  actualSale: 300000,
  prices: [{ price: 100000, totalQuantity: 3 }]
};

const film = (overrides: Partial<RevenuesByFilmProps> = {}): RevenuesByFilmProps => ({
  filmId: 1,
  filmName: "Phim A",
  filmOrderNo: 1,
  planScreens: [screen],
  actualSale: 300000,
  totalSale: 300000,
  totalContractQuantity: 0,
  totalInvitationQuantity: 0,
  totalQuantity: 3,
  saleVietQr: 95000,
  saleVnPayQr: 0,
  saleSmartPos: 190000,
  ...overrides
});

describe("SmartPOS trong báo cáo doanh thu theo ngày bán / lịch chiếu", () => {
  it("Thực nộp không tính tiền thanh toán trên máy SmartPOS: 300.000 − 95.000 − 190.000 = 15.000", () => {
    expect(
      getActualRemittance({
        actualSale: 300000,
        saleVietQr: 95000,
        saleVnPayQr: 0,
        saleSmartPos: 190000
      })
    ).toBe(15000);
  });

  it("backend cũ không trả saleSmartPos: Thực nộp giữ công thức cũ", () => {
    expect(getActualRemittance({ actualSale: 300000, saleVietQr: 95000, saleVnPayQr: 0 })).toBe(
      205000
    );
  });

  it("đưa saleSmartPos vào dòng phim và dòng suất chiếu", () => {
    const [filmRow] = buildRevenueByFilmRows([film()]);

    expect(filmRow.saleSmartPos).toBe(190000);
    expect(filmRow.children?.[0].saleSmartPos).toBe(190000);
  });

  it("thiếu saleSmartPos (backend cũ) thì coi như 0", () => {
    const oldScreen: Partial<typeof screen> = { ...screen };
    delete oldScreen.saleSmartPos;
    const oldFilm = film({ planScreens: [oldScreen as typeof screen] });
    delete oldFilm.saleSmartPos;

    const [filmRow] = buildRevenueByFilmRows([oldFilm]);

    expect(filmRow.saleSmartPos).toBe(0);
    expect(filmRow.children?.[0].saleSmartPos).toBe(0);
  });

  it("cột tên SmartPOS", () => {
    expect(SMART_POS_COLUMN_TITLE).toBe("SmartPOS");
  });
});
