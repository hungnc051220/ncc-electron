import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import ExcelJS from "exceljs";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatMoney } from "@renderer/lib/utils";
import type {
  RevenuesByFilmProps,
  TotalRevenueOnlineProps,
  TotalRevenueProps
} from "@shared/types";
import RevenueByFilm, {
  buildRevenueByFilmRows,
  getSurchargeNote,
  getSurchargeValue,
  type Row,
  type SummaryGroup
} from ".";
import ExportRevenueExcelButton from "./ExportExcel";
import TabSummary from "./TabSummary";

const mocks = vi.hoisted(() => ({
  reportData: undefined as unknown,
  saveExcelFile: vi.fn(),
  messageOpen: vi.fn(),
  getFilmOwnerRevenueByFilm: vi.fn()
}));

vi.mock("@renderer/api/reportsApi", () => ({
  reportsApi: { getFilmOwnerRevenueByFilm: mocks.getFilmOwnerRevenueByFilm }
}));

vi.mock("@renderer/hooks/reports/useReportRevenueByFilm", () => ({
  useReportRevenueByFilm: () => ({ data: mocks.reportData, isFetching: false, refetch: vi.fn() })
}));
vi.mock("@renderer/lib/saveFile", () => ({ saveExcelFile: mocks.saveExcelFile }));
vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({ message: { open: mocks.messageOpen } })
}));
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
vi.mock("./Filter", () => ({ default: () => null }));

const noDiscount = { discountOffline: 0, discountOnline: 0, discountPartner: 0, discountTotal: 0 };

/** Suất chiếu của backend: chỉ các trường cần cho báo cáo. Phụ thu = phụ thu sau KM do backend tính. */
const screenOf = (overrides: Partial<RevenuesByFilmProps["planScreens"][number]>) => ({
  planScreenId: 0,
  projectDate: "2026-12-16",
  projectTime: "19:00",
  roomName: "P1",
  isOnline: false,
  totalInvitationQuantity: 0,
  totalContractQuantity: 0,
  totalQuantity: 0,
  totalSale: 0,
  actualSale: 0,
  saleVnPayQr: 0,
  saleVietQr: 0,
  prices: [],
  crmDiscount: noDiscount,
  internalDiscount: noDiscount,
  paperVoucherQuantity: 0,
  paperVoucherExcess: 0,
  paperVoucherApplied: 0,
  allocatedSurcharge: 0,
  surchargeLegacyQuantity: 0,
  surchargeUnknownQuantity: 0,
  surchargePendingDiscountQuantity: 0,
  ...overrides
});

// Ngày 16/12: suất Off cơ chế mới phân bổ đủ (vé VIP giảm 20% theo luật → 24.000, đôi 2 × 20.000), suất On còn 1 vé
// có khoản giảm chưa có quy tắc. Ngày 17/12: suất Off định giá trước khi áp dụng tách phụ thu (cơ chế cũ).
const screenKnown = screenOf({
  planScreenId: 21,
  totalQuantity: 3,
  totalSale: 290000,
  actualSale: 270000,
  prices: [{ price: 100000, totalQuantity: 3 }],
  allocatedSurcharge: 64000
});
const screenPartial = screenOf({
  planScreenId: 22,
  projectTime: "21:00",
  isOnline: true,
  totalQuantity: 2,
  totalSale: 160000,
  actualSale: 150000,
  prices: [{ price: 80000, totalQuantity: 2 }],
  allocatedSurcharge: 30000,
  surchargeUnknownQuantity: 1,
  surchargePendingDiscountQuantity: 1
});
const screenHistorical = screenOf({
  planScreenId: 23,
  projectDate: "2026-12-17",
  projectTime: "09:00",
  totalQuantity: 4,
  totalSale: 320000,
  actualSale: 320000,
  prices: [{ price: 80000, totalQuantity: 4 }],
  surchargeLegacyQuantity: 4
});

const film: RevenuesByFilmProps = {
  filmId: 2,
  filmName: "Phim B",
  filmOrderNo: 1,
  planScreens: [screenKnown, screenPartial, screenHistorical],
  actualSale: 740000,
  totalSale: 770000,
  totalContractQuantity: 0,
  totalInvitationQuantity: 0,
  totalQuantity: 9,
  saleVietQr: 0,
  saleVnPayQr: 0,
  allocatedSurcharge: 94000,
  surchargeLegacyQuantity: 4,
  surchargeUnknownQuantity: 1,
  surchargePendingDiscountQuantity: 1
};

const totalOf = (overrides: Partial<TotalRevenueProps>) =>
  ({
    isOnline: false,
    totalPlanCount: 3,
    totalInvitationQuantity: 0,
    totalContractQuantity: 0,
    saleVnPayQr: 0,
    saleVietQr: 0,
    crmDiscount: noDiscount,
    internalDiscount: noDiscount,
    ...overrides
  }) as TotalRevenueProps & TotalRevenueOnlineProps;

const reportData = {
  revenuesByFilm: [film],
  totalRevenue: totalOf({
    totalQuantity: 9,
    totalSale: 770000,
    actualSale: 740000,
    allocatedSurcharge: 94000,
    surchargeLegacyQuantity: 4,
    surchargeUnknownQuantity: 1,
    surchargePendingDiscountQuantity: 1
  }),
  totalRevenueOnline: totalOf({
    totalQuantity: 2,
    totalSale: 160000,
    actualSale: 150000,
    allocatedSurcharge: 30000,
    surchargeUnknownQuantity: 1,
    surchargePendingDiscountQuantity: 1
  }),
  totalRevenueOffline: totalOf({
    totalQuantity: 7,
    totalSale: 610000,
    actualSale: 590000,
    allocatedSurcharge: 64000,
    surchargeLegacyQuantity: 4,
    surchargeUnknownQuantity: 0,
    surchargePendingDiscountQuantity: 0
  })
};

const money = (amount: number) => formatMoney(amount).replace(/\s/g, "");
const cellTexts = (row: HTMLElement) =>
  Array.from(row.querySelectorAll("th, td"))
    .map((cell) => cell.textContent?.replace(/\s/g, "") ?? "")
    .filter(Boolean);

const detailRows = () => buildRevenueByFilmRows([film]).flatMap((row) => row.children ?? []);
const summaryByDateOf = (rows: Row[]) =>
  rows.reduce<Record<string, SummaryGroup>>((acc, row) => {
    acc[row.projectDate] ??= { off: [], on: [] };
    acc[row.projectDate][row.isOnline ? "on" : "off"].push(row);
    return acc;
  }, {});

describe("getSurchargeValue / getSurchargeNote", () => {
  it("shows a known 0 as 0, an all-unknown row as empty (null) and keeps the known part of a mixed row", () => {
    expect(
      getSurchargeValue({
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: 0,
        surchargePendingDiscountQuantity: 0,
        totalQuantity: 3
      })
    ).toBe(0);
    expect(
      getSurchargeValue({
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: 0,
        surchargePendingDiscountQuantity: 0,
        totalQuantity: 0
      })
    ).toBe(0);
    expect(
      getSurchargeValue({
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 4,
        surchargeUnknownQuantity: 0,
        surchargePendingDiscountQuantity: 0,
        totalQuantity: 4
      })
    ).toBeNull();
    expect(
      getSurchargeValue({
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 1,
        surchargeUnknownQuantity: 2,
        surchargePendingDiscountQuantity: 0,
        totalQuantity: 3
      })
    ).toBeNull();
    expect(
      getSurchargeValue({
        allocatedSurcharge: 30000,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: 1,
        surchargePendingDiscountQuantity: 1,
        totalQuantity: 2
      })
    ).toBe(30000);
  });

  it("explains every reason: old mechanism, undetermined, discount waiting for an allocation rule", () => {
    const actual = getSurchargeNote({
      allocatedSurcharge: 94000,
      surchargeLegacyQuantity: 4,
      surchargeUnknownQuantity: 3,
      surchargePendingDiscountQuantity: 1,
      totalQuantity: 12
    });

    expect(actual).toContain("Không tính vào phụ thu");
    expect(actual).toContain("4 vé theo cơ chế cũ");
    expect(actual).toContain("2 vé chưa xác định được phụ thu");
    expect(actual).toContain("1 vé có khoản giảm chưa có quy tắc phân bổ phụ thu");
    expect(
      getSurchargeNote({
        allocatedSurcharge: 1,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: 0,
        surchargePendingDiscountQuantity: 0,
        totalQuantity: 1
      })
    ).toBeUndefined();
  });
});

describe("buildRevenueByFilmRows — Phụ thu", () => {
  it("maps the backend figures and treats an old backend (no field) as unknown for every ticket, not 0", () => {
    const [actualFilm] = buildRevenueByFilmRows([film]);
    const [actualOld] = buildRevenueByFilmRows([
      {
        ...film,
        allocatedSurcharge: undefined,
        planScreens: [{ ...screenKnown, allocatedSurcharge: undefined }]
      }
    ]);

    expect(actualFilm).toMatchObject({
      allocatedSurcharge: 94000,
      surchargeLegacyQuantity: 4,
      surchargeUnknownQuantity: 1,
      surchargePendingDiscountQuantity: 1
    });
    expect(actualFilm.children?.[1]).toMatchObject({
      allocatedSurcharge: 30000,
      surchargeUnknownQuantity: 1
    });
    expect(actualOld.children?.[0]).toMatchObject({
      allocatedSurcharge: 0,
      surchargeUnknownQuantity: 3
    });
    expect(getSurchargeValue(actualOld.children![0])).toBeNull();
  });
});

describe("RevenueByFilm — Phụ thu column", () => {
  beforeEach(() => {
    mocks.reportData = reportData;
  });

  it.each([1, 2])(
    "puts Phụ thu right before Tổng doanh thu sau KM in both tabs, never added to it (dateType %i)",
    (dateType) => {
      render(<RevenueByFilm dateType={dateType} />);

      const [detailHeader, summaryHeader] = screen
        .getAllByText("Tổng doanh thu sau KM")
        .map((cell) => cellTexts(cell.closest("tr") as HTMLElement));
      for (const headers of [detailHeader, summaryHeader]) {
        const index = headers.indexOf("TổngdoanhthusauKM");
        expect(headers.slice(index - 3, index + 1)).toEqual([
          "Khuyếnmại",
          "Giảmgiá",
          "Phụthu",
          "TổngdoanhthusauKM"
        ]);
      }

      // Film row: 94.000 known (+ "*" for 5 tickets not determined), revenue after KM unchanged 740.000.
      const filmRow = cellTexts(screen.getByText("Phim B").closest("tr") as HTMLElement);
      expect(filmRow.slice(-4)).toEqual([`${money(94000)}*`, money(740000), "0", money(0)]);

      // Tổng hợp: rows per date (FE sums of the screens) and the three totals of the backend.
      const summaryRows = screen
        .getAllByText(/^(16|17)\/12\/2026$/)
        .map((cell) => cellTexts(cell.closest("tr") as HTMLElement));
      expect(summaryRows.map((cells) => [cells[0], cells[1], cells.at(-4), cells.at(-3)])).toEqual([
        ["16/12/2026", "Off", money(64000), money(270000)],
        ["16/12/2026", "On", `${money(30000)}*`, money(150000)],
        ["17/12/2026", "Off", "—", money(320000)],
        ["17/12/2026", "On", money(0), money(0)]
      ]);
      const totals = ["Online", "Offline", "Tổng cộng"].map((label) =>
        cellTexts(within(document.body).getByText(label).closest("tr") as HTMLElement).slice(-4, -2)
      );
      expect(totals).toEqual([
        [`${money(30000)}*`, money(150000)],
        [`${money(64000)}*`, money(590000)],
        [`${money(94000)}*`, money(740000)]
      ]);
    }
  );

  it("filtered by film studio the screen stays the NCC report: Phụ thu right after Tổng doanh thu, NCC amounts", () => {
    const rows = detailRows();
    render(
      <TabSummary
        summaryByDate={summaryByDateOf(rows)}
        isFetching={false}
        totalRevenue={reportData.totalRevenue}
        totalRevenueOnline={reportData.totalRevenueOnline}
        totalRevenueOffline={reportData.totalRevenueOffline}
        columnMode="manufacturer"
        showSurchargeColumn
      />
    );

    const headers = cellTexts(screen.getAllByText("Phụ thu")[0].closest("tr") as HTMLElement);
    expect(headers.slice(-2)).toEqual(["Tổngdoanhthu", "Phụthu"]);
    expect(headers).not.toContain("Khuyếnmại");
    const totalRow = cellTexts(screen.getByText("Tổng cộng").closest("tr") as HTMLElement);
    expect(totalRow.slice(-2)).toEqual([money(740000), `${money(94000)}*`]);
  });
});

const noteText = (cell: ExcelJS.Cell) => {
  const note = cell.note as unknown;
  if (!note) return undefined;
  if (typeof note === "string") return note;
  return (note as { texts?: { text: string }[] }).texts?.map((part) => part.text).join("");
};

const exportWorkbook = async (columnMode: "default" | "user") => {
  mocks.saveExcelFile.mockReset();
  mocks.saveExcelFile.mockResolvedValue({ canceled: false });
  const rows = detailRows();
  render(
    <ExportRevenueExcelButton
      tableData={rows}
      allPrices={[100000, 80000]}
      summaryByDate={summaryByDateOf(rows)}
      totalPlanCount={3}
      fromDate="2026-12-16"
      toDate="2026-12-17"
      dateType={1}
      columnMode={columnMode}
    />
  );
  fireEvent.click(screen.getByText("Xuất excel"));
  await waitFor(() => expect(mocks.saveExcelFile).toHaveBeenCalledTimes(1));
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(mocks.saveExcelFile.mock.calls[0][0]);
  return workbook;
};

/** Ô của cột `title` trên dòng có `firstCell` ở cột 1 (hoặc cột `keyCol`). */
const cellAt = (
  sheet: ExcelJS.Worksheet,
  headerRow: number,
  title: string,
  match: (row: ExcelJS.Row) => boolean
) => {
  let col = 0;
  sheet.getRow(headerRow).eachCell((cell, colNumber) => {
    if (cell.value === title) col = colNumber;
  });
  let found: ExcelJS.Cell | undefined;
  sheet.eachRow((row) => {
    if (!found && match(row)) found = row.getCell(col);
  });
  return { col, cell: found! };
};

const headerRowOf = (sheet: ExcelJS.Worksheet, firstHeader: string) => {
  let found = 0;
  sheet.eachRow((row, rowNumber) => {
    if (!found && row.getCell(1).value === firstHeader) found = rowNumber;
  });
  return found;
};

describe("ExportRevenueExcelButton — Phụ thu", () => {
  it("adds a numeric Phụ thu column before Tổng doanh thu sau KM, with the same figures as the screen", async () => {
    const workbook = await exportWorkbook("default");
    const detail = workbook.getWorksheet("Chi tiết")!;
    const summary = workbook.getWorksheet("Tổng hợp")!;
    const detailHeader = headerRowOf(detail, "Phim");

    const headers = (detail.getRow(detailHeader).values as unknown[]).slice(1);
    const surchargeIndex = headers.indexOf("Phụ thu");
    expect(headers.slice(surchargeIndex - 2, surchargeIndex + 2)).toEqual([
      "KM",
      "Giảm giá",
      "Phụ thu",
      "Tổng doanh thu sau KM"
    ]);
    expect((summary.getRow(1).values as unknown[]).slice(1)).toContain("Phụ thu");

    const byTime = (time: string) => (row: ExcelJS.Row) => row.getCell(3).value === time;
    const known = cellAt(detail, detailHeader, "Phụ thu", byTime("19:00")).cell;
    const partial = cellAt(detail, detailHeader, "Phụ thu", byTime("21:00")).cell;
    const historical = cellAt(detail, detailHeader, "Phụ thu", byTime("09:00")).cell;
    expect([known.value, partial.value, historical.value]).toEqual([64000, 30000, null]);
    expect(typeof known.value).toBe("number");
    expect(known.numFmt).toBe("#,##0");
    expect(noteText(known)).toBeUndefined();
    expect(noteText(partial)).toContain("1 vé có khoản giảm chưa có quy tắc");
    expect(noteText(historical)).toContain("4 vé theo cơ chế cũ");

    // Dòng phim và dòng tổng (Excel cộng các suất) = backend (giao diện): 94.000, kèm ghi chú 5 vé.
    const byFirstCell = (label: string) => (row: ExcelJS.Row) => row.getCell(1).value === label;
    for (const label of ["Phim B", "Tổng cộng"]) {
      const { cell } = cellAt(detail, detailHeader, "Phụ thu", byFirstCell(label));
      expect(cell.value).toBe(reportData.totalRevenue.allocatedSurcharge);
      expect(noteText(cell)).toContain("4 vé theo cơ chế cũ");
    }
    expect(cellAt(detail, detailHeader, "Phụ thu", byFirstCell("Offline")).cell.value).toBe(
      reportData.totalRevenueOffline.allocatedSurcharge
    );
    expect(cellAt(detail, detailHeader, "Phụ thu", byFirstCell("Online")).cell.value).toBe(
      reportData.totalRevenueOnline.allocatedSurcharge
    );
    // Tổng doanh thu sau KM không cộng phụ thu.
    expect(
      cellAt(detail, detailHeader, "Tổng doanh thu sau KM", byFirstCell("Tổng cộng")).cell.value
    ).toBe(740000);

    // Sheet Tổng hợp: theo ngày như tab Tổng hợp trên màn hình.
    const summaryCells = ["16/12/2026", "17/12/2026"].flatMap((date) =>
      ["Off", "On"].map(
        (type) =>
          cellAt(
            summary,
            1,
            "Phụ thu",
            (row) => row.getCell(1).value === date && row.getCell(2).value === type
          ).cell.value
      )
    );
    expect(summaryCells).toEqual([64000, 30000, null, 0]);
    expect(cellAt(summary, 1, "Phụ thu", byFirstCell("Tổng cộng")).cell.value).toBe(94000);
  });

  it("puts Phụ thu before the payment group when filtered by staff", async () => {
    const workbook = await exportWorkbook("user");
    const detail = workbook.getWorksheet("Chi tiết")!;

    const headers = (detail.getRow(headerRowOf(detail, "Phim")).values as unknown[]).slice(1);
    expect(headers.slice(-9)).toEqual([
      "KM",
      "Giảm giá",
      "Phụ thu",
      "VNPayQR",
      "VietQR",
      "SmartPOS",
      "Số lượng Voucher",
      "Tiền thừa Voucher",
      "Thực nộp"
    ]);
  });
});

/**
 * Projection chủ phim của backend cho cùng phạm vi: 1 VIP giá niêm yết (65.000 = 60.000 + 5.000) và 1 VIP giảm 20%
 * chính sách (52.000 = 48.000 + 4.000), cùng suất. NCC: Tổng doanh thu 117.000, phụ thu sau KM 9.000.
 */
const ownerReport = {
  revenuesByFilm: [
    {
      filmId: 2,
      filmName: "Phim B",
      filmOrderNo: 1,
      totalInvitationQuantity: 1,
      totalContractQuantity: 0,
      totalQuantity: 2,
      totalRevenue: 108000,
      planScreens: [
        {
          planScreenId: 21,
          projectDate: "2026-12-16",
          projectTime: "19:00",
          roomName: "P1",
          isOnline: false,
          totalInvitationQuantity: 1,
          totalContractQuantity: 0,
          totalQuantity: 2,
          totalRevenue: 108000,
          prices: [
            { price: 60000, totalQuantity: 1 },
            { price: 48000, totalQuantity: 1 }
          ]
        }
      ]
    }
  ],
  priceHeaders: [60000, 48000],
  totalRevenue: {
    totalPlanCount: 1,
    totalInvitationQuantity: 1,
    totalContractQuantity: 0,
    totalQuantity: 2,
    totalRevenue: 108000
  },
  totalRevenueOnline: {
    totalPlanCount: 0,
    totalInvitationQuantity: 0,
    totalContractQuantity: 0,
    totalQuantity: 0,
    totalRevenue: 0
  },
  totalRevenueOffline: {
    totalPlanCount: 1,
    totalInvitationQuantity: 1,
    totalContractQuantity: 0,
    totalQuantity: 2,
    totalRevenue: 108000
  }
};

/** Dữ liệu NCC trên màn hình cho cùng phạm vi (không bao giờ được đưa vào workbook chủ phim). */
const nccScreenRows = () =>
  buildRevenueByFilmRows([
    {
      ...film,
      planScreens: [
        screenOf({
          planScreenId: 21,
          totalQuantity: 2,
          totalInvitationQuantity: 1,
          totalSale: 130000,
          actualSale: 117000,
          internalDiscount: { ...noDiscount, discountTotal: 13000 },
          prices: [
            { price: 65000, totalQuantity: 1 },
            { price: 52000, totalQuantity: 1 }
          ],
          allocatedSurcharge: 9000
        })
      ]
    }
  ]).flatMap((row) => row.children ?? []);

const filmOwnerRequest = {
  dateType: 1,
  manufacturerId: 5,
  fromDate: "2026-12-16T00:00:00+07:00",
  toDate: "2026-12-16T23:59:59+07:00"
};

const exportFilmOwnerWorkbook = async () => {
  mocks.saveExcelFile.mockReset();
  mocks.saveExcelFile.mockResolvedValue({ canceled: false });
  const rows = nccScreenRows();
  render(
    <ExportRevenueExcelButton
      tableData={rows}
      allPrices={[65000, 52000]}
      summaryByDate={summaryByDateOf(rows)}
      totalPlanCount={1}
      fromDate="2026-12-16"
      toDate="2026-12-16"
      dateType={1}
      manufacturerName="Hãng B"
      columnMode="manufacturer"
      filmOwnerRequest={filmOwnerRequest}
    />
  );
  fireEvent.click(screen.getByText("Xuất excel"));
  await waitFor(() => expect(mocks.saveExcelFile).toHaveBeenCalledTimes(1));
  const buffer = mocks.saveExcelFile.mock.calls[0][0] as Uint8Array;
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  return { workbook, buffer };
};

const allCellValues = (workbook: ExcelJS.Workbook) => {
  const values: unknown[] = [];
  workbook.eachSheet((sheet) =>
    sheet.eachRow({ includeEmpty: true }, (row) =>
      row.eachCell({ includeEmpty: true }, (cell) => values.push(cell.value))
    )
  );
  return values;
};

describe("ExportRevenueExcelButton — Excel cho chủ phim (lọc theo hãng phim)", () => {
  beforeEach(() => {
    mocks.getFilmOwnerRevenueByFilm.mockReset();
    mocks.messageOpen.mockReset();
  });

  it("builds the workbook only from the backend owner projection: prices and revenue without surcharge", async () => {
    mocks.getFilmOwnerRevenueByFilm.mockResolvedValue(ownerReport);

    const { workbook } = await exportFilmOwnerWorkbook();

    expect(mocks.getFilmOwnerRevenueByFilm).toHaveBeenCalledWith(filmOwnerRequest);
    const detail = workbook.getWorksheet("Chi tiết")!;
    const summary = workbook.getWorksheet("Tổng hợp")!;
    const header = headerRowOf(detail, "Phim");
    const headers = (detail.getRow(header + 1).values as unknown[]).slice(1);
    // Giá không gồm phụ thu (đơn vị 1.000đ), không có cột phụ thu / KM / sau KM như trước.
    expect(headers).toEqual(expect.arrayContaining(["60", "48"]));
    expect((detail.getRow(header).values as unknown[]).slice(-5)).toEqual([
      "+",
      "GM",
      "HĐ",
      "Vé bán + HĐ",
      "Tổng doanh thu"
    ]);
    const byFirstCell = (label: string) => (row: ExcelJS.Row) => row.getCell(1).value === label;
    expect(cellAt(detail, header, "Tổng doanh thu", byFirstCell("Tổng cộng")).cell.value).toBe(
      108000
    );
    expect(cellAt(detail, header, "Tổng doanh thu", byFirstCell("Phim B")).cell.value).toBe(108000);
    expect(
      cellAt(detail, header, "Tổng doanh thu", (row) => row.getCell(3).value === "19:00").cell.value
    ).toBe(108000);
    expect(cellAt(summary, 1, "Tổng doanh thu", byFirstCell("Tổng cộng")).cell.value).toBe(108000);
    // Số vé giữ nguyên: 2 vé bán, 1 giấy mời.
    expect(cellAt(detail, header, "+", byFirstCell("Tổng cộng")).cell.value).toBe(2);
    expect(cellAt(detail, header, "GM", byFirstCell("Tổng cộng")).cell.value).toBe(1);
  });

  it("contains no surcharge and no NCC amount anywhere: no hidden column/row/sheet, name, formula or note", async () => {
    mocks.getFilmOwnerRevenueByFilm.mockResolvedValue(ownerReport);

    const { workbook, buffer } = await exportFilmOwnerWorkbook();

    const values = allCellValues(workbook);
    for (const nccValue of [
      65000,
      52000,
      117000,
      130000,
      9000,
      13000,
      5000,
      4000,
      "65",
      "52",
      "Phụ thu",
      "Khuyến mại",
      "KM"
    ]) {
      expect(values).not.toContain(nccValue);
    }
    expect(
      values.some((value) => typeof value === "object" && value !== null && "formula" in value)
    ).toBe(false);
    expect(workbook.definedNames.model).toEqual([]);
    workbook.eachSheet((sheet) => {
      expect(sheet.state).toBe("visible");
      sheet.columns.forEach((column) => expect(column.hidden).toBeFalsy());
      sheet.eachRow({ includeEmpty: true }, (row) => {
        expect(row.hidden).toBeFalsy();
        row.eachCell((cell) => expect(cell.note).toBeUndefined());
      });
    });
    // Giải nén XLSX: không chuỗi/số nào của NCC trong bất kỳ phần XML nào.
    const { default: JSZip } = await import("jszip");
    const zip = await JSZip.loadAsync(buffer);
    const xml = (
      await Promise.all(Object.values(zip.files).map((entry) => entry.async("string")))
    ).join("\n");
    expect(Object.keys(zip.files).some((name) => /comments|vmlDrawing/i.test(name))).toBe(false);
    for (const forbidden of [
      "Phụ thu",
      "Ph&#7909; thu",
      ">65000<",
      ">52000<",
      ">117000<",
      ">130000<",
      ">9000<",
      "<f>",
      "definedName",
      'state="hidden"',
      'hidden="1"'
    ]) {
      expect(xml).not.toContain(forbidden);
    }
  });

  it("refuses the owner export when the backend cannot determine every surcharge: no file, the reason shown", async () => {
    mocks.saveExcelFile.mockReset();
    mocks.getFilmOwnerRevenueByFilm.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 409,
        data: {
          code: "FILM_OWNER_REVENUE_SURCHARGE_UNRESOLVED",
          message: "Không thể xuất báo cáo cho chủ phim: còn 4 vé chưa xác định được phụ thu"
        }
      }
    });
    const rows = nccScreenRows();
    render(
      <ExportRevenueExcelButton
        tableData={rows}
        allPrices={[65000, 52000]}
        summaryByDate={summaryByDateOf(rows)}
        totalPlanCount={1}
        fromDate="2026-12-16"
        toDate="2026-12-16"
        dateType={2}
        columnMode="manufacturer"
        filmOwnerRequest={filmOwnerRequest}
      />
    );

    fireEvent.click(screen.getByText("Xuất excel"));

    await waitFor(() =>
      expect(mocks.messageOpen).toHaveBeenCalledWith(expect.objectContaining({ type: "error" }))
    );
    expect(mocks.saveExcelFile).not.toHaveBeenCalled();
  });

  it("the NCC export (not filtered by film studio) never calls the owner projection", async () => {
    await exportWorkbook("default");

    expect(mocks.getFilmOwnerRevenueByFilm).not.toHaveBeenCalled();
  });
});
