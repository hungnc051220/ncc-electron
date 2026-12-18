import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { formatMoney } from "@renderer/lib/utils";
import type {
  ReportRevenueSharingByFilmResponse,
  ReportRevenueSharingDetailResponse,
  RevenueSharingFilmProps
} from "@shared/types";
import ExcelJS from "exceljs";
import { useState, type ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { exportRevenueSharingExcel } from "./ExportExcel";
import { exportRevenueSharingListExcel } from "./ExportListExcel";
import { REVENUE_SHARING_AMOUNT_COLUMNS } from "./revenueSharingColumns";
import RevenueSharingTab from "./revenueSharingTab";

const mocks = vi.hoisted(() => ({
  report: undefined as unknown,
  isPlaceholderData: false,
  saveExcelFile: vi.fn(),
  messageOpen: vi.fn(),
  refetch: vi.fn(),
  getDetails: vi.fn()
}));

vi.mock("@renderer/api/reportsApi", () => ({
  reportsApi: { getReportRevenueSharingDetails: mocks.getDetails }
}));
vi.mock("@renderer/hooks/reports/useReportRevenueSharing", () => ({
  useReportRevenueSharing: () => ({
    data: mocks.report,
    isFetching: false,
    isPlaceholderData: mocks.isPlaceholderData,
    refetch: mocks.refetch
  })
}));
vi.mock("@renderer/lib/saveFile", () => ({ saveExcelFile: mocks.saveExcelFile }));
vi.mock("@renderer/hooks/useAntdApp", () => {
  // Cùng một object mỗi lần render như antd: actions của tab phụ thuộc vào nó.
  const app = { message: { open: mocks.messageOpen } };
  return { useAntdApp: () => app };
});
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
vi.mock("./Filter", () => ({ default: () => null }));
vi.mock("./revenueSharingTab/RevenueSharingDialog", () => ({ default: () => null }));

/**
 * Số backend trả. Cố ý KHÔNG khớp phép trừ/cộng giữa các cột: nếu giao diện hoặc Excel tự tính lại thì test lỗi.
 */
const film = (overrides: Partial<RevenueSharingFilmProps>): RevenueSharingFilmProps => ({
  filmId: 1,
  filmName: "PHIM B",
  manufacturerId: 9,
  manufacturerName: "Hãng A",
  premieredDay: "2027-01-01",
  totalTickets: 10,
  legacyTickets: 0,
  configTickets: 10,
  totalRevenue: 1000001,
  netRevenue: 980002,
  allocatedSurcharge: 100003,
  shareableRevenue: 900004,
  sharedRevenue: 450005,
  nccRevenue: 550006,
  promotionDiscount: 20007,
  nccActualRevenue: 530008,
  issues: [],
  ...overrides
});
const legacyFilm = film({
  filmId: 2,
  filmName: "PHIM A",
  legacyTickets: 5,
  configTickets: 0,
  totalRevenue: 500011,
  netRevenue: 500012,
  allocatedSurcharge: 0,
  shareableRevenue: 500013,
  sharedRevenue: 250014,
  nccRevenue: 250015,
  promotionDiscount: 0,
  nccActualRevenue: 250016
});
const blockedFilm = film({
  filmId: 3,
  filmName: "PHIM C",
  allocatedSurcharge: null,
  shareableRevenue: null,
  sharedRevenue: null,
  nccRevenue: null,
  promotionDiscount: null,
  nccActualRevenue: null,
  issues: [
    {
      code: "UNRESOLVED_TICKETS",
      severity: "BLOCKING",
      message: "Giai đoạn 01/01/2027 - 31/01/2027: 2 vé chưa xác định được phụ thu",
      tickets: 2
    }
  ]
});
const totals = {
  totalTickets: 15,
  legacyTickets: 5,
  configTickets: 10,
  totalRevenue: 1500021,
  netRevenue: 1480022,
  allocatedSurcharge: 100023,
  shareableRevenue: 1400024,
  sharedRevenue: 700025,
  nccRevenue: 800026,
  promotionDiscount: 20027,
  nccActualRevenue: 780028,
  blockedFilms: 0
};
const reportOf = (
  overrides: Partial<ReportRevenueSharingByFilmResponse> = {}
): ReportRevenueSharingByFilmResponse => ({
  films: [film({}), legacyFilm],
  totals,
  canExport: true,
  filmsWithoutRate: [],
  ...overrides
});

const Harness = () => {
  const [actions, setActions] = useState<ReactNode>(null);
  return (
    <>
      {actions}
      <RevenueSharingTab onActionsChange={setActions} />
    </>
  );
};
const getRow = (name: string) => screen.getByText(name).closest("tr") as HTMLElement;
const cellTexts = (row: HTMLElement) =>
  within(row)
    .getAllByRole("cell")
    .map((cell) => cell.textContent?.trim() ?? "");
const money = (value: number) => formatMoney(value).trim();
const exportButton = () => screen.getByRole("button", { name: /Xuất excel/ });

const loadWorkbook = async () => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(mocks.saveExcelFile.mock.calls.at(-1)![0]);
  return workbook;
};
const rowValues = (sheet: ExcelJS.Worksheet, row: number) =>
  Array.from(sheet.getRow(row).values as ExcelJS.CellValue[], (value) => value ?? null).slice(1);

// Vẽ bảng antd nhiều cột: máy đang tải nặng có thể quá 5 giây mặc định.
vi.setConfig({ testTimeout: 20000 });

beforeEach(() => {
  vi.clearAllMocks();
  mocks.report = reportOf();
  mocks.isPlaceholderData = false;
  mocks.saveExcelFile.mockResolvedValue({ canceled: false });
});

describe("Bảng phân chia doanh thu", () => {
  it("hiện đủ các khoản theo thứ tự, số tiền nguyên như backend trả, kể cả dòng Tổng", () => {
    render(<Harness />);

    const headers = screen.getAllByRole("columnheader").map((cell) => cell.textContent?.trim());
    expect(headers.slice(4, 12)).toEqual([
      "Số vé",
      "Tổng doanh thu",
      "Phụ thu",
      "Doanh thu căn cứ chia",
      "Doanh thu chủ phim",
      "Doanh thu NCC",
      "KM NCC chịu",
      "NCC thực nhận"
    ]);
    expect(cellTexts(getRow("PHIM B")).slice(4, 12)).toEqual([
      "10",
      ...[1000001, 100003, 900004, 450005, 550006, 20007, 530008].map(money)
    ]);
    expect(cellTexts(getRow("Tổng")).slice(1, 9)).toEqual([
      "15",
      money(1500021),
      `${money(100023)}*`,
      ...[1400024, 700025, 800026, 20027, 780028].map(money)
    ]);
  });

  it("phim chỉ có vé giá cũ: cột Phụ thu hiện gạch, không phải 0 đồng", () => {
    render(<Harness />);

    expect(cellTexts(getRow("PHIM A"))[6]).toBe("—");
  });

  it("phim chưa xác định được: không hiện số tiền phân chia, nêu lý do và chặn xuất tổng hợp", async () => {
    mocks.report = reportOf({
      films: [film({}), blockedFilm],
      totals: { ...totals, blockedFilms: 1 },
      canExport: false
    });
    render(<Harness />);

    expect(cellTexts(getRow("PHIM C")).slice(4, 12)).toEqual([
      "10",
      money(1000001),
      ...Array(6).fill("—")
    ]);
    expect(screen.getByText(/1 phim chưa xác định được doanh thu phân chia/)).toBeInTheDocument();
    expect(exportButton()).toBeDisabled();
    fireEvent.mouseEnter(within(getRow("PHIM C")).getByLabelText("Cảnh báo phân chia doanh thu"));
    expect(await screen.findByText(/2 vé chưa xác định được phụ thu/)).toBeInTheDocument();
  });

  it("nhắc các phim có vé bán nhưng chưa có tỷ lệ chia", async () => {
    mocks.report = reportOf({
      filmsWithoutRate: [
        { filmId: 7, filmName: "PHIM D", manufacturerName: "Hãng B", totalTickets: 12 }
      ]
    });
    render(<Harness />);

    expect(screen.getByText(/1 phim có vé bán trong kỳ nhưng chưa có tỷ lệ chia/)).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "Xem danh sách" }));
    expect(await screen.findByText("PHIM D (Hãng B): 12 vé")).toBeInTheDocument();
    expect(exportButton()).toBeEnabled();
  });

  it("không cho xuất khi bảng còn hiện số liệu của bộ lọc trước", () => {
    mocks.isPlaceholderData = true;
    render(<Harness />);

    expect(exportButton()).toBeDisabled();
  });
});

describe("Excel tổng hợp nội bộ", () => {
  it("cùng thứ tự đang sắp xếp và cùng số liệu với bảng, có doanh thu thực tế để đối soát", async () => {
    render(<Harness />);
    fireEvent.click(screen.getByRole("columnheader", { name: "Tên phim" }));
    const visibleNames = screen.getAllByText(/^PHIM /).map((item) => item.textContent);
    expect(visibleNames).toEqual(["PHIM A", "PHIM B"]);

    fireEvent.click(exportButton());
    await waitFor(() => expect(mocks.saveExcelFile).toHaveBeenCalled());

    const sheet = (await loadWorkbook()).worksheets[0];
    expect(rowValues(sheet, 3)).toEqual([
      "STT",
      "Hãng phim",
      "Tên phim",
      "Ngày phát hành",
      "Số vé",
      "Tổng doanh thu",
      "Doanh thu thực tế",
      "Phụ thu",
      "Doanh thu căn cứ chia",
      "Doanh thu chủ phim",
      "Doanh thu NCC",
      "KM NCC chịu",
      "NCC thực nhận"
    ]);
    expect(rowValues(sheet, 4).slice(2)).toEqual([
      "PHIM A",
      "01/01/2027",
      10,
      500011,
      500012,
      null,
      500013,
      250014,
      250015,
      0,
      250016
    ]);
    expect(rowValues(sheet, 5).slice(4)).toEqual([
      10, 1000001, 980002, 100003, 900004, 450005, 550006, 20007, 530008
    ]);
    expect(rowValues(sheet, 6).slice(4)).toEqual([
      15, 1500021, 1480022, 100023, 1400024, 700025, 800026, 20027, 780028
    ]);
    expect(sheet.getCell("H4").note).toBe("5 vé theo giá cũ, không tách phụ thu.");
    expect(sheet.getCell("F6").numFmt).toBe("#,##0");
  });

  it("có đủ mọi cột tiền của màn hình", async () => {
    await exportRevenueSharingListExcel({ films: [film({})], totals });

    const headers = rowValues((await loadWorkbook()).worksheets[0], 3);
    for (const column of REVENUE_SHARING_AMOUNT_COLUMNS) expect(headers).toContain(column.title);
  });
});

describe("Excel chi tiết gửi chủ phim", () => {
  const details = (
    overrides: Partial<ReportRevenueSharingDetailResponse>
  ): ReportRevenueSharingDetailResponse => ({
    filmId: 1,
    filmName: "PHIM B",
    versionCode: "2D",
    manufacturerId: 9,
    manufacturerName: "Hãng A",
    premieredDate: "2027-01-01",
    detail: {
      planScreens: [
        {
          planScreenId: 5,
          projectDate: "2027-01-05",
          projectTime: "19:00",
          roomName: "3",
          isOnline: false,
          totalQuantity: 4,
          totalInvitationQuantity: 1,
          totalContractQuantity: 10,
          totalSale: 320000,
          actualSale: 320000,
          prices: [{ price: 80000, totalQuantity: 14 }]
        }
      ],
      priceHeaders: [80000],
      totalRevenue: {
        totalQuantity: 4,
        totalInvitationQuantity: 1,
        totalContractQuantity: 10,
        totalSale: 320000,
        actualSale: 320000,
        prices: [{ price: 80000, totalQuantity: 14 }]
      }
    },
    revenueSharingPeriods: [
      {
        periodLabel: "Giai đoạn 1",
        startDate: "2027-01-01",
        endDate: "2027-01-31",
        totalQuantity: 4,
        totalSale: 320000,
        sharingRate: 0.5,
        sharedRevenue: 160000,
        contractQuantity: 10,
        contractSale: 800000,
        cancellations: [{ date: "2027-01-04", quantity: 2 }]
      }
    ],
    revenueSharingTotals: {
      totalQuantity: 4,
      contractQuantity: 10,
      totalSale: 320000,
      contractSale: 800000,
      sharedRevenue: 160000
    },
    ...overrides
  });
  const findRow = (sheet: ExcelJS.Worksheet, label: string) => {
    for (let row = 1; row <= sheet.rowCount; row += 1) {
      if (sheet.getCell(row, 1).value === label) return rowValues(sheet, row);
    }
    throw new Error(`Không có dòng ${label}`);
  };

  it("giữ mẫu cũ; vé hủy là dòng thống kê riêng, công thức Cộng chỉ lấy các dòng giai đoạn", async () => {
    const [period] = details({}).revenueSharingPeriods!;
    mocks.getDetails.mockResolvedValue(
      details({
        revenueSharingPeriods: [
          period,
          {
            ...period,
            periodLabel: "Giai đoạn 2",
            cancellations: [{ date: "2027-01-20", quantity: 7 }]
          }
        ],
        revenueSharingTotals: {
          totalQuantity: 8,
          contractQuantity: 20,
          totalSale: 640000,
          contractSale: 1600000,
          sharedRevenue: 320000
        }
      })
    );

    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 9, fromDate: "2027-01-01" });

    const sheet = (await loadWorkbook()).worksheets[0];
    expect(rowValues(sheet, 4).slice(5)).toEqual([
      80,
      "Tổng",
      "Giấy mời",
      "Hợp đồng",
      "Thành tiền",
      "Thực nộp"
    ]);
    expect(findRow(sheet, "Hủy vé 04/01 (không tính vào tổng)").slice(3)).toEqual([
      2,
      "",
      "",
      "",
      "",
      ""
    ]);
    const total = findRow(sheet, "Cộng");
    const formulas = [3, 4, 5, 6, 8].map((index) => total[index] as ExcelJS.CellFormulaValue);
    expect(formulas.map((cell) => cell.result)).toEqual([8, 20, 640000, 1600000, 320000]);
    // Tính lại công thức như Excel: chỉ hai dòng giai đoạn, không có 2 + 7 vé hủy.
    for (const { formula, result } of formulas) {
      const cells = formula.match(/^SUM\((.+)\)$/)![1].split(",");
      expect(cells).toHaveLength(2);
      expect(cells.reduce((sum, address) => sum + Number(sheet.getCell(address).value), 0)).toBe(
        result
      );
    }
  });

  it("không có vé hủy: công thức giữ nguyên như mẫu cũ", async () => {
    const [period] = details({}).revenueSharingPeriods!;
    mocks.getDetails.mockResolvedValue(
      details({ revenueSharingPeriods: [{ ...period, cancellations: [] }] })
    );

    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 9 });

    const sheet = (await loadWorkbook()).worksheets[0];
    expect(findRow(sheet, "Cộng")[3]).toEqual({
      formula: expect.stringMatching(/^SUM\(D\d+:D\d+\)$/),
      result: 4
    });
  });

  it("ghi đúng giờ chiếu backend trả, không đổi múi giờ", async () => {
    const input = details({});
    const [screen] = input.detail!.planScreens!;
    const times = ["00:15", "09:35", "17:00", "19:00", "23:59"];
    input.detail!.planScreens = times.map((projectTime) => ({ ...screen, projectTime }));
    mocks.getDetails.mockResolvedValue(input);

    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 9 });

    const sheet = (await loadWorkbook()).worksheets[0];
    // 4 dòng tiêu đề và 3 dòng tổng phía trên, mỗi suất một dòng.
    const shown = times.map(
      (_, index) => `${sheet.getCell(8 + index, 2).value} ${sheet.getCell(8 + index, 3).value}`
    );
    expect(shown).toEqual(times.map((time) => `05-01 ${time}`));
  });

  it("file chủ phim không có sheet, dòng, cột ẩn, ghi chú hay chữ nào về phụ thu, khuyến mại, NCC giữ", async () => {
    mocks.getDetails.mockResolvedValue(details({}));

    await exportRevenueSharingExcel({ filmId: 1, manufacturerId: 9 });

    const workbook = await loadWorkbook();
    expect(workbook.worksheets).toHaveLength(1);
    const [sheet] = workbook.worksheets;
    expect(sheet.state).toBe("visible");
    const texts: string[] = [];
    sheet.eachRow((row) => {
      expect(row.hidden).toBeFalsy();
      row.eachCell((cell) => {
        expect(cell.note).toBeUndefined();
        texts.push(String(cell.text));
      });
    });
    sheet.columns.forEach((column) => expect(column.hidden).toBeFalsy());
    expect(texts.join(" ")).not.toMatch(/phụ thu|khuyến mại|\bKM\b|NCC|căn cứ/i);
  });

  it("backend từ chối: không tạo file", async () => {
    mocks.getDetails.mockRejectedValue(new Error("409"));

    await expect(exportRevenueSharingExcel({ filmId: 1, manufacturerId: 9 })).rejects.toThrow();
    expect(mocks.saveExcelFile).not.toHaveBeenCalled();
  });
});
