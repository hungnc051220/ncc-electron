import type { ReportRevenueSharingDetailResponse, ReportRevenueSharingProps } from "@shared/types";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const saved = vi.hoisted(() => ({ buffer: null as Uint8Array | null }));
const detail = vi.hoisted(() => ({ response: null as unknown }));

vi.mock("@renderer/lib/saveFile", () => ({
  saveExcelFile: vi.fn(async (buffer: Uint8Array) => {
    saved.buffer = buffer;
    return { canceled: false };
  })
}));
vi.mock("@renderer/api/reportsApi", () => ({
  reportsApi: { getReportRevenueSharingDetails: vi.fn(async () => detail.response) }
}));

import { exportRevenueSharingExcel } from "./ExportExcel";
import { exportRevenueSharingListExcel } from "./ExportListExcel";

const readSheet = async (): Promise<ExcelJS.Worksheet> => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(saved.buffer!.buffer as ArrayBuffer);
  return workbook.worksheets[0];
};

const findRow = (sheet: ExcelJS.Worksheet, firstCell: string): ExcelJS.Row => {
  let found: ExcelJS.Row | undefined;
  sheet.eachRow((row) => {
    if (!found && row.getCell(1).value === firstCell) found = row;
  });
  if (!found) throw new Error(`row ${firstCell} not found`);
  return found;
};

/** Every text cell of the sheet (the exports go to film owners: no surcharge may appear). */
const sheetTexts = (sheet: ExcelJS.Worksheet): string[] => {
  const texts: string[] = [];
  sheet.eachRow((row) =>
    row.eachCell((cell) => typeof cell.value === "string" && texts.push(cell.value))
  );
  return texts;
};

const values = (row: ExcelJS.Row, from: number, to: number) =>
  Array.from({ length: to - from + 1 }, (_, index) => row.getCell(from + index).value);

describe("revenue sharing Excel exports", () => {
  beforeEach(() => {
    saved.buffer = null;
  });

  it("list export: shareable revenue of the API rows, no surcharge column", async () => {
    const inputRow = {
      manufacturerName: "Hãng A",
      filmName: "Phim A",
      premieredDay: "2026-11-01",
      totalRevenue: 340000,
      sharedRevenue: 142500,
      shareableRevenue: 285000,
      seatSurcharge: 35000,
      filmSurcharge: 20000,
      totalSurcharge: 55000
    } as ReportRevenueSharingProps;
    await exportRevenueSharingListExcel({
      data: [inputRow],
      summary: {
        totalRevenueNCC: 197500,
        totalSharedRevenue: 142500,
        allRevenue: 340000,
        shareableRevenue: 285000
      }
    });
    const sheet = await readSheet();
    const header = findRow(sheet, "STT");
    expect(values(header, 5, 9)).toEqual([
      "Doanh thu NCC",
      "Doanh thu chủ phim",
      "Doanh thu",
      "Doanh thu tính chia",
      null
    ]);
    expect(values(sheet.getRow(header.number + 1), 5, 9)).toEqual([
      197500,
      142500,
      340000,
      285000,
      null
    ]);
    expect(values(findRow(sheet, "Tổng"), 5, 9)).toEqual([197500, 142500, 340000, 285000, null]);
    expect(sheetTexts(sheet).filter((text) => /phụ thu/i.test(text))).toEqual([]);
  });

  it("detail export: period row carries the API split without surcharge, A–I keep the former layout", async () => {
    detail.response = {
      filmId: 1,
      filmName: "Phim A",
      manufacturerId: 1,
      manufacturerName: "Hãng A",
      detail: { planScreens: [], priceHeaders: [] },
      revenueSharingPeriods: [
        {
          periodLabel: "Giai đoạn 1",
          startDate: "2026-11-01",
          endDate: "2026-11-07",
          totalQuantity: 4,
          totalSale: 340000,
          sharingRate: 0.5,
          sharedRevenue: 142500,
          shareableSale: 285000,
          seatSurcharge: 35000,
          filmSurcharge: 20000,
          totalSurcharge: 55000,
          nccRevenue: 197500,
          unallocatedSale: 55000,
          unallocatedQuantity: 1,
          unallocatedReasons: [{ reason: "POLICY_DISCOUNT", tickets: 1, revenue: 55000 }],
          contractQuantity: 0,
          contractSale: 0,
          cancellations: []
        }
      ]
    } as ReportRevenueSharingDetailResponse;
    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 1 });
    const sheet = await readSheet();
    expect(values(findRow(sheet, "Kỳ"), 1, 14)).toEqual([
      "Kỳ",
      "Từ ngày",
      "Đến ngày",
      "Số vé",
      "Vé HĐ",
      "Doanh thu",
      "Doanh thu HĐ",
      "Tỷ lệ",
      "Chia chủ phim",
      "Doanh thu tính chia",
      "NCC hưởng",
      "Vé chưa phân bổ",
      "DT chưa phân bổ",
      null
    ]);
    const period = findRow(sheet, "Giai đoạn 1");
    expect(values(period, 4, 13)).toEqual([4, 0, 340000, 0, 0.5, 142500, 285000, 197500, 1, 55000]);
    const total = findRow(sheet, "Cộng");
    expect((total.getCell(9).value as { formula: string }).formula).toMatch(/^SUM\(I\d+:I\d+\)$/);
    expect((total.getCell(11).value as { formula: string }).formula).toMatch(/^SUM\(K\d+:K\d+\)$/);
    expect(total.getCell(14).value).toBeNull();
    expect(sheetTexts(sheet).filter((text) => /phụ thu/i.test(text))).toEqual([]);
    expect(
      findRow(
        sheet,
        "Giai đoạn 1: 1 vé, 55.000 đồng - Vé giảm giá chính sách tại quầy (trẻ em, người cao tuổi, người khuyết tật...)"
      )
    ).toBeDefined();
  });

  it("detail export of an old backend (no split fields): shareable = sale, NCC = sale - owner", async () => {
    detail.response = {
      filmId: 1,
      manufacturerId: 1,
      detail: { planScreens: [], priceHeaders: [] },
      revenueSharingPeriods: [
        {
          periodLabel: "Giai đoạn 1",
          totalQuantity: 2,
          totalSale: 200000,
          sharingRate: 0.5,
          sharedRevenue: 100000
        }
      ]
    } as ReportRevenueSharingDetailResponse;
    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 1 });
    const sheet = await readSheet();
    expect(values(findRow(sheet, "Giai đoạn 1"), 9, 13)).toEqual([100000, 200000, 100000, 0, 0]);
  });
});
