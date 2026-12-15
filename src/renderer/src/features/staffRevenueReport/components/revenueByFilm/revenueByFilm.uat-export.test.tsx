// UAT bảng giá 2027 (15/12/2026): xuất Excel THẬT của màn "Báo cáo vé bán, doanh thu theo nhân viên" từ dữ liệu báo
// cáo thật đã chụp trên DEV (backend local, CinemaTicketDev). Chạy chính trang RevenueByFilm + nút "Xuất excel" của
// POS; chỉ thay: bộ lọc (giá trị người dùng chọn), hook gọi API (trả JSON báo cáo đã chụp), hộp thoại lưu file (ghi
// workbook vào thư mục QA). Bỏ qua khi không đặt UAT_EXPORT_DIR (không chạy trong bộ test thường).
//   UAT_EXPORT_DIR=<docs/testing/qa-ticket-pricing-2027> npx vitest run revenueByFilm.uat-export
import { fireEvent, render, screen, waitFor, cleanup } from "@testing-library/react";
import ExcelJS from "exceljs";
import fs from "fs";
import JSZip from "jszip";
import path from "path";
import { useEffect } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import RevenueByFilm, { type ValuesProps } from "./index";

const UAT_DIR = process.env.UAT_EXPORT_DIR ?? "";
/** Nhãn báo cáo đã chụp (`data/reports-<nhãn>.json`); mặc định lần chụp sau regression 16/12/2026. */
const REPORT_LABEL = process.env.UAT_REPORT_LABEL ?? "regression";

const mocks = vi.hoisted(() => ({
  reportData: undefined as unknown,
  filter: {} as unknown,
  owner: undefined as unknown,
  saved: [] as Uint8Array[]
}));

vi.mock("@renderer/api/reportsApi", () => ({
  reportsApi: { getFilmOwnerRevenueByFilm: vi.fn(async () => mocks.owner) }
}));
vi.mock("@renderer/hooks/reports/useReportRevenueByFilm", () => ({
  useReportRevenueByFilm: () => ({ data: mocks.reportData, isFetching: false, refetch: vi.fn() })
}));
vi.mock("@renderer/lib/saveFile", () => ({
  saveExcelFile: vi.fn(async (buffer: Uint8Array) => {
    mocks.saved.push(buffer);
    return { canceled: false };
  })
}));
vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({ message: { open: vi.fn() } })
}));
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
// The filter the cashier would pick (date range, film studio, staff) is applied once, like pressing "Tìm kiếm".
vi.mock("./Filter", () => {
  const UatFilter = ({ onSearch }: { onSearch: (values: ValuesProps) => void }) => {
    // Once, like one click on "Tìm kiếm" (onSearch of the page is a new function on every render).
    useEffect(() => {
      onSearch(mocks.filter as ValuesProps);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, []);
    return null;
  };
  return { default: UatFilter };
});

type Scenario = {
  file: string;
  dateType: 1 | 2;
  report: [string, string, string];
  owner?: [string, string, string];
  filter: ValuesProps;
};

const day = (from: string, to: string): [string, string] => [
  `${from}T00:00:00+07:00`,
  `${to}T23:59:59+07:00`
];
const SALE = day("2026-12-15", "2026-12-15");
const PROJECT = day("2026-12-23", "2027-01-08");
const SCENARIOS: Scenario[] = [
  {
    file: "A1-ngay-ban-15-12-NCC.xlsx",
    dateType: 2,
    report: [REPORT_LABEL, "ncc", "nccBySaleDay"],
    filter: { dateRange: SALE }
  },
  {
    file: "A2-ngay-ban-15-12-chu-phim-Mega-CGV.xlsx",
    dateType: 2,
    report: [REPORT_LABEL, "ncc", "nccBySaleDay_megaCgv"],
    owner: [REPORT_LABEL, "owner", "ownerBySaleDay_megaCgv"],
    filter: { dateRange: SALE, manufacturerId: 29, manufacturerName: "Hãng phim Mega - CGV" }
  },
  {
    file: "A3-ngay-ban-15-12-chu-phim-Galaxy.xlsx",
    dateType: 2,
    report: [REPORT_LABEL, "ncc", "nccBySaleDay_galaxy"],
    owner: [REPORT_LABEL, "owner", "ownerBySaleDay_galaxy"],
    filter: { dateRange: SALE, manufacturerId: 2061, manufacturerName: "Galaxy Link" }
  },
  {
    file: "B1-lich-chieu-23-12-den-08-01-NCC.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccByProjectDate"],
    filter: { dateRange: PROJECT }
  },
  {
    file: "B2-lich-chieu-chu-phim-Mega-CGV.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccByProjectDate_megaCgv"],
    owner: [REPORT_LABEL, "owner", "ownerByProjectDate_megaCgv"],
    filter: { dateRange: PROJECT, manufacturerId: 29, manufacturerName: "Hãng phim Mega - CGV" }
  },
  {
    file: "B3-lich-chieu-chu-phim-Galaxy.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccByProjectDate_galaxy"],
    owner: [REPORT_LABEL, "owner", "ownerByProjectDate_galaxy"],
    filter: { dateRange: PROJECT, manufacturerId: 2061, manufacturerName: "Galaxy Link" }
  },
  {
    file: "C1-chi-LEGACY-23-12-den-31-12-NCC.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccLegacyOnly"],
    filter: { dateRange: day("2026-12-23", "2026-12-31") }
  },
  {
    file: "C2-chi-CONFIG-01-01-den-08-01-NCC.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccConfigOnly"],
    filter: { dateRange: day("2027-01-01", "2027-01-08") }
  },
  {
    file: "C3-lich-su-11-2026-chu-phim-Mega-CGV.xlsx",
    dateType: 1,
    report: [REPORT_LABEL, "ncc", "nccHistoryNoSnapshot"],
    owner: [REPORT_LABEL, "owner", "ownerHistoryNoSnapshot_megaCgv"],
    filter: {
      dateRange: day("2026-11-01", "2026-11-30"),
      manufacturerId: 29,
      manufacturerName: "Hãng phim Mega - CGV"
    }
  },
  {
    file: "C4-sau-doi-cau-hinh-lich-chieu-NCC.xlsx",
    dateType: 1,
    report: ["after-change", "ncc", "nccByProjectDate"],
    filter: { dateRange: PROJECT }
  },
  {
    file: "C5-ngay-ban-15-12-loc-nhan-vien-admin.xlsx",
    dateType: 2,
    report: [REPORT_LABEL, "ncc", "nccBySaleDayStaff"],
    filter: { dateRange: SALE, userId: 39193040, userName: "admin" }
  }
];

const readReport = ([label, kind, name]: [string, string, string]) => {
  const file = path.join(UAT_DIR, "data", `reports-${label}.json`);
  const reports = JSON.parse(fs.readFileSync(file, "utf8"));
  return reports[kind][name].data;
};

/** Every place internal data could hide in an XLSX: hidden sheets / rows / columns, formulas, names, notes, text. */
const scanWorkbook = async (buffer: Uint8Array) => {
  const workbook = new ExcelJS.Workbook();
  await workbook.xlsx.load(buffer as unknown as ArrayBuffer);
  const zip = await JSZip.loadAsync(buffer);
  const xml = await Promise.all(
    Object.keys(zip.files)
      .filter((name) => name.endsWith(".xml"))
      .map((name) => zip.files[name].async("string"))
  );
  const joined = xml.join("\n");
  let hiddenRows = 0;
  let hiddenColumns = 0;
  let formulas = 0;
  const texts: string[] = [];
  const numbers: number[] = [];
  workbook.eachSheet((sheet) => {
    sheet.columns.forEach((column) => (column.hidden ? (hiddenColumns += 1) : null));
    sheet.eachRow({ includeEmpty: true }, (row) => {
      if (row.hidden) hiddenRows += 1;
      row.eachCell({ includeEmpty: false }, (cell) => {
        if (cell.formula || cell.type === ExcelJS.ValueType.Formula) formulas += 1;
        if (typeof cell.value === "number") numbers.push(cell.value);
        else if (cell.value !== null && cell.value !== undefined)
          texts.push(
            String(typeof cell.value === "object" ? JSON.stringify(cell.value) : cell.value)
          );
      });
    });
  });
  return {
    sheets: workbook.worksheets.map((sheet) => ({ name: sheet.name, state: sheet.state })),
    hiddenRows,
    hiddenColumns,
    formulas,
    definedNames: /<definedName/.test(joined),
    comments: Object.keys(zip.files).some((name) => /comments|vmlDrawing/i.test(name)),
    surchargeText: /ph[uụ] thu/i.test(texts.join(" ")) || /Ph(ụ|u) thu/.test(joined),
    texts,
    numbers
  };
};

describe.skipIf(!UAT_DIR)(
  "UAT 2027 — xuất Excel thật của báo cáo doanh thu theo ngày bán / lịch chiếu",
  { timeout: 60000 },
  () => {
    afterEach(() => cleanup());

    it.each(SCENARIOS)("$file", async (scenario) => {
      mocks.reportData = readReport(scenario.report);
      mocks.owner = scenario.owner ? readReport(scenario.owner) : undefined;
      mocks.filter = scenario.filter;
      mocks.saved = [];
      render(<RevenueByFilm dateType={scenario.dateType} />);
      fireEvent.click(await screen.findByText("Xuất excel"));
      await waitFor(() => expect(mocks.saved).toHaveLength(1));
      const buffer = mocks.saved[0];
      const outDir = path.join(UAT_DIR, "excel");
      fs.mkdirSync(outDir, { recursive: true });
      fs.writeFileSync(path.join(outDir, scenario.file), buffer);
      const scan = await scanWorkbook(buffer);
      const isOwner = !!scenario.owner;
      const report = mocks.reportData as {
        totalRevenue?: { allocatedSurcharge?: number; actualSale?: number };
      };
      const owner = mocks.owner as { totalRevenue?: { totalRevenue?: number } } | undefined;
      const checks = {
        file: scenario.file,
        kind: isOwner ? "Excel chủ phim" : "Excel NCC",
        sheets: scan.sheets,
        hiddenSheets: scan.sheets.filter((sheet) => sheet.state !== "visible").length,
        hiddenRows: scan.hiddenRows,
        hiddenColumns: scan.hiddenColumns,
        formulas: scan.formulas,
        definedNames: scan.definedNames,
        comments: scan.comments,
        hasSurchargeText: scan.surchargeText,
        totalInWorkbook: isOwner
          ? scan.numbers.includes(owner?.totalRevenue?.totalRevenue ?? -1)
          : scan.numbers.includes(report.totalRevenue?.actualSale ?? -1),
        surchargeTotalInWorkbook: isOwner
          ? null
          : scan.numbers.includes(report.totalRevenue?.allocatedSurcharge ?? -1)
      };
      fs.writeFileSync(
        path.join(outDir, `${scenario.file}.checks.json`),
        JSON.stringify(checks, null, 2)
      );
      if (isOwner) {
        expect(checks).toMatchObject({
          hiddenSheets: 0,
          hiddenRows: 0,
          hiddenColumns: 0,
          formulas: 0,
          definedNames: false,
          comments: false,
          hasSurchargeText: false,
          totalInWorkbook: true
        });
      } else {
        expect(checks).toMatchObject({ hasSurchargeText: true, totalInWorkbook: true });
      }
    });
  }
);
