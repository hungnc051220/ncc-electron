import Icon from "@ant-design/icons";
import { reportsApi, type ReportRevenueByFilmDto } from "@renderer/api/reportsApi";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { saveExcelFile } from "@renderer/lib/saveFile";
import { usePermission } from "@renderer/permissions/usePermission";
import { Button } from "antd";
import ExcelJS from "exceljs";
import { DownloadIcon } from "lucide-react";
import dayjs from "dayjs";
import {
  PAPER_VOUCHER_COLUMN_TITLES,
  RevenueColumnMode,
  SMART_POS_COLUMN_TITLE,
  SURCHARGE_COLUMN_TITLE,
  getActualRemittance,
  getSurchargeNote,
  getSurchargeValue,
  getTotalRevenue,
  getTotalRevenueAfterDiscount,
  getTotalTicketAndContract
} from ".";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { FilmOwnerRevenueReportProps } from "@shared/types";

type PaperVoucherAmounts = {
  paperVoucherQuantity: number;
  paperVoucherExcess: number;
  /** Không xuất thành cột, chỉ để tính "Thực nộp". */
  paperVoucherApplied: number;
};

type SurchargeAmounts = {
  /** Cột "Phụ thu": phụ thu phân bổ NCC (backend tính). */
  allocatedSurcharge: number;
  /** Vé cơ chế cũ / chưa xác định: ô để trống khi không vé nào được phân bổ, có ghi chú khi còn vé như vậy. */
  surchargeLegacyQuantity: number;
  surchargeUnknownQuantity: number;
  /** Phần của số vé chưa xác định: khoản giảm chưa có quy tắc phân bổ. */
  surchargePendingDiscountQuantity: number;
};

/** Số liệu tiền dùng chung của dòng suất chiếu và dòng phim. */
type ReportAmounts = PaperVoucherAmounts & SurchargeAmounts;

type Row = ReportAmounts & {
  filmName: string;
  projectDate: string;
  projectTime: string;
  roomName: string;
  isOnline: boolean;
  pricesMap: Record<number, number>;
  filmRowSpan?: number;
  dateRowSpan?: number;
  onlineRowSpan?: number;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  saleVietQr: number;
  saleSmartPos: number;
  actualSale: number;
  discountOffline: number;
  discountOnline: number;
  discountPartner: number;
  discountTotal: number;
  internalDiscountTotal: number;
};

type FilmGroup = ReportAmounts & {
  filmName: string;
  pricesMap: Record<number, number>;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  saleVietQr: number;
  saleSmartPos: number;
  actualSale: number;
  discountOffline: number;
  discountOnline: number;
  discountPartner: number;
  discountTotal: number;
  internalDiscountTotal: number;
  rows: Row[];
};

type SummaryGroup = {
  off: Row[];
  on: Row[];
};

type Props = {
  tableData: Row[];
  allPrices: number[];
  summaryByDate: Record<string, SummaryGroup>;
  totalPlanCount?: number;
  fromDate: string;
  toDate: string;
  dateType: number;
  employeeName?: string;
  manufacturerName?: string;
  fileName?: string;
  columnMode: RevenueColumnMode;
  /**
   * Bộ lọc của báo cáo: lọc theo hãng phim thì file Excel là báo cáo cho chủ phim, dựng từ projection của backend
   * (`revenue-by-film/film-owner`), không bao giờ từ dữ liệu NCC trên màn hình.
   */
  filmOwnerRequest?: ReportRevenueByFilmDto;
};

const getReportTitleByDateType = (dateType: number) =>
  dateType === 2
    ? "Báo cáo doanh thu phim theo ngày bán"
    : "Báo cáo doanh thu phim theo lịch chiếu";

/** Số liệu tiền của một dòng (suất chiếu, phim hoặc dòng tổng). */
type RevenueAmounts = Pick<
  Row,
  | "actualSale"
  | "saleVietQr"
  | "saleSmartPos"
  | "saleVnPayQr"
  | "discountTotal"
  | "internalDiscountTotal"
  | "paperVoucherQuantity"
  | "paperVoucherExcess"
  | "paperVoucherApplied"
  | "allocatedSurcharge"
  | "surchargeLegacyQuantity"
  | "surchargeUnknownQuantity"
  | "surchargePendingDiscountQuantity"
  | "totalQuantity"
>;

type TrailingColumn = {
  title: string;
  /** null = ô trống (vd "Phụ thu" khi không vé nào xác định được), không bao giờ là chuỗi. */
  getValue: (row: RevenueAmounts) => number | null;
  /** Ghi chú của ô (Excel note), nếu có. */
  getNote?: (row: RevenueAmounts) => string | undefined;
};

/**
 * Các cột sau "Tổng doanh thu" theo chế độ hiển thị, giống bảng trên màn hình. Hai cột voucher giấy
 * đứng cạnh nhau: lọc theo nhân viên thì trong nhóm thanh toán, trước "Thực nộp"; còn lại sau
 * "Tổng doanh thu sau KM". Lọc theo hãng phim thì không có cột nào.
 */
const getTrailingColumns = (columnMode: RevenueColumnMode): TrailingColumn[] => {
  if (columnMode === "manufacturer") return [];

  const paperVoucherColumns: TrailingColumn[] = [
    { title: PAPER_VOUCHER_COLUMN_TITLES[0], getValue: (row) => row.paperVoucherQuantity },
    { title: PAPER_VOUCHER_COLUMN_TITLES[1], getValue: (row) => row.paperVoucherExcess }
  ];
  const revenueColumns: TrailingColumn[] =
    columnMode === "user"
      ? [
          { title: "VNPayQR", getValue: (row) => row.saleVnPayQr },
          { title: "VietQR", getValue: (row) => row.saleVietQr },
          { title: SMART_POS_COLUMN_TITLE, getValue: (row) => row.saleSmartPos },
          ...paperVoucherColumns,
          { title: "Thực nộp", getValue: getActualRemittance }
        ]
      : [
          { title: "Tổng doanh thu sau KM", getValue: getTotalRevenueAfterDiscount },
          ...paperVoucherColumns
        ];

  return [
    { title: "KM", getValue: (row) => row.discountTotal },
    { title: "Giảm giá", getValue: (row) => row.internalDiscountTotal },
    // Ngay trước "Tổng doanh thu sau KM" (lọc theo nhân viên: trước nhóm thanh toán), như bảng trên màn hình.
    { title: SURCHARGE_COLUMN_TITLE, getValue: getSurchargeValue, getNote: getSurchargeNote },
    ...revenueColumns
  ];
};

/** Ghi chú cho các ô cột cuối của một dòng (cột đầu tiên của nhóm cột cuối: `firstCol`). */
const applyTrailingNotes = (
  row: ExcelJS.Row,
  columns: TrailingColumn[],
  firstCol: number,
  source: RevenueAmounts
) => {
  columns.forEach((column, index) => {
    const note = column.getNote?.(source);
    if (note) row.getCell(firstCol + index).note = note;
  });
};

const sumRows = (rows: Row[]) => {
  const prices: Record<number, number> = {};
  let totalPlanScreen = 0;
  let totalQuantity = 0;
  let totalInvitationQuantity = 0;
  let totalContractQuantity = 0;
  let totalSale = 0;
  let saleVnPayQr = 0;
  let saleVietQr = 0;
  let saleSmartPos = 0;
  let actualSale = 0;
  let discountOffline = 0;
  let discountOnline = 0;
  let discountPartner = 0;
  let discountTotal = 0;
  let internalDiscountTotal = 0;
  let paperVoucherQuantity = 0;
  let paperVoucherExcess = 0;
  let paperVoucherApplied = 0;
  let allocatedSurcharge = 0;
  let surchargeLegacyQuantity = 0;
  let surchargeUnknownQuantity = 0;
  let surchargePendingDiscountQuantity = 0;

  rows.forEach((r) => {
    totalPlanScreen += 1;
    allocatedSurcharge += r.allocatedSurcharge;
    surchargeLegacyQuantity += r.surchargeLegacyQuantity;
    surchargeUnknownQuantity += r.surchargeUnknownQuantity;
    surchargePendingDiscountQuantity += r.surchargePendingDiscountQuantity;
    paperVoucherQuantity += r.paperVoucherQuantity;
    paperVoucherExcess += r.paperVoucherExcess;
    paperVoucherApplied += r.paperVoucherApplied;
    totalQuantity += r.totalQuantity;
    totalInvitationQuantity += r.totalInvitationQuantity;
    totalContractQuantity += r.totalContractQuantity;
    totalSale += r.totalSale;
    saleVnPayQr += r.saleVnPayQr;
    saleVietQr += r.saleVietQr;
    saleSmartPos += r.saleSmartPos;
    actualSale += r.actualSale;
    discountOffline += r.discountOffline;
    discountOnline += r.discountOnline;
    discountPartner += r.discountPartner;
    discountTotal += r.discountTotal;
    internalDiscountTotal += r.internalDiscountTotal;

    Object.entries(r.pricesMap).forEach(([price, quantity]) => {
      const numericPrice = Number(price);
      prices[numericPrice] = (prices[numericPrice] ?? 0) + quantity;
    });
  });

  return {
    prices,
    totalPlanScreen,
    totalQuantity,
    totalInvitationQuantity,
    totalContractQuantity,
    totalSale,
    saleVnPayQr,
    saleVietQr,
    saleSmartPos,
    actualSale,
    discountOffline,
    discountOnline,
    discountPartner,
    discountTotal,
    internalDiscountTotal,
    paperVoucherQuantity,
    paperVoucherExcess,
    paperVoucherApplied,
    allocatedSurcharge,
    surchargeLegacyQuantity,
    surchargeUnknownQuantity,
    surchargePendingDiscountQuantity
  };
};

const getCellTextLength = (cell: ExcelJS.Cell) => {
  const value = cell.value;

  if (value == null) return 0;
  if (typeof value === "string") return value.length;
  if (typeof value === "number") return value.toLocaleString("en-US").length;
  if (typeof value === "boolean") return value ? 4 : 5;
  if (value instanceof Date) return 10;

  if (typeof value === "object") {
    if ("richText" in value && Array.isArray(value.richText)) {
      return value.richText.reduce((total, part) => total + (part.text?.length || 0), 0);
    }

    if ("text" in value && typeof value.text === "string") {
      return value.text.length;
    }

    if (
      "result" in value &&
      (typeof value.result === "string" || typeof value.result === "number")
    ) {
      return String(value.result).length;
    }
  }

  return String(value).length;
};

const autoFitWorksheetColumns = (
  worksheet: ExcelJS.Worksheet,
  options?: {
    minWidth?: number;
    maxWidth?: number;
    maxWidths?: Record<number, number>;
    extraWidth?: number;
    fixedWidths?: Record<number, number>;
    headerTexts?: Record<number, string>;
    startRow?: number;
    endRow?: number;
  }
) => {
  const minWidth = options?.minWidth ?? 8;
  const maxWidth = options?.maxWidth ?? 40;
  const maxWidths = options?.maxWidths ?? {};
  const extraWidth = options?.extraWidth ?? 2;
  const fixedWidths = options?.fixedWidths ?? {};
  const headerTexts = options?.headerTexts ?? {};
  const startRow = options?.startRow ?? 1;
  const endRow = options?.endRow ?? worksheet.rowCount;

  worksheet.columns.forEach((column, index) => {
    const columnNumber = index + 1;

    if (fixedWidths[columnNumber]) {
      column.width = fixedWidths[columnNumber];
      return;
    }

    let maxLength = headerTexts[columnNumber]?.length ?? 0;

    for (let rowNumber = startRow; rowNumber <= endRow; rowNumber++) {
      const cell = worksheet.getRow(rowNumber).getCell(columnNumber);

      // Bo qua o merge de tranh group header/title lam cot bi nong qua muc
      if (cell.isMerged) {
        continue;
      }

      maxLength = Math.max(maxLength, getCellTextLength(cell));
    }

    const effectiveMaxWidth = maxWidths[columnNumber] ?? maxWidth;

    column.width = Math.min(effectiveMaxWidth, Math.max(minWidth, maxLength + extraWidth));
  });
};

const buildFilmGroups = (rows: Row[]): FilmGroup[] => {
  const groups = rows.reduce<Record<string, FilmGroup>>((acc, row) => {
    if (!acc[row.filmName]) {
      acc[row.filmName] = {
        filmName: row.filmName,
        pricesMap: {},
        totalInvitationQuantity: 0,
        totalContractQuantity: 0,
        totalQuantity: 0,
        totalSale: 0,
        saleVnPayQr: 0,
        saleVietQr: 0,
        saleSmartPos: 0,
        actualSale: 0,
        discountOffline: 0,
        discountOnline: 0,
        discountPartner: 0,
        discountTotal: 0,
        internalDiscountTotal: 0,
        paperVoucherQuantity: 0,
        paperVoucherExcess: 0,
        paperVoucherApplied: 0,
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: 0,
        surchargePendingDiscountQuantity: 0,
        rows: []
      };
    }

    const target = acc[row.filmName];
    target.rows.push(row);
    target.paperVoucherQuantity += row.paperVoucherQuantity;
    target.paperVoucherExcess += row.paperVoucherExcess;
    target.paperVoucherApplied += row.paperVoucherApplied;
    target.allocatedSurcharge += row.allocatedSurcharge;
    target.surchargeLegacyQuantity += row.surchargeLegacyQuantity;
    target.surchargeUnknownQuantity += row.surchargeUnknownQuantity;
    target.surchargePendingDiscountQuantity += row.surchargePendingDiscountQuantity;
    target.totalInvitationQuantity += row.totalInvitationQuantity;
    target.totalContractQuantity += row.totalContractQuantity;
    target.totalQuantity += row.totalQuantity;
    target.totalSale += row.totalSale;
    target.saleVnPayQr += row.saleVnPayQr;
    target.saleVietQr += row.saleVietQr;
    target.saleSmartPos += row.saleSmartPos;
    target.actualSale += row.actualSale;
    target.discountOffline += row.discountOffline;
    target.discountOnline += row.discountOnline;
    target.discountPartner += row.discountPartner;
    target.discountTotal += row.discountTotal;
    target.internalDiscountTotal += row.internalDiscountTotal;

    Object.entries(row.pricesMap).forEach(([price, quantity]) => {
      const numericPrice = Number(price);
      target.pricesMap[numericPrice] = (target.pricesMap[numericPrice] ?? 0) + quantity;
    });

    return acc;
  }, {});

  return Object.values(groups);
};

type WorkbookInput = Pick<
  Props,
  | "tableData"
  | "allPrices"
  | "summaryByDate"
  | "totalPlanCount"
  | "fromDate"
  | "toDate"
  | "dateType"
  | "employeeName"
  | "manufacturerName"
  | "fileName"
  | "columnMode"
>;

/**
 * Workbook of the report, built only from `input`: every written cell comes from it. For a film owner (lọc theo hãng
 * phim) the input is the owner projection of the backend (no surcharge, no NCC amount), never the NCC data.
 */
export const buildRevenueWorkbook = (input: WorkbookInput) => {
  const {
    tableData,
    allPrices,
    summaryByDate,
    totalPlanCount,
    fromDate,
    toDate,
    dateType,
    employeeName,
    manufacturerName,
    fileName,
    columnMode
  } = input;
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Chi tiết");
  const reportTitle = getReportTitleByDateType(dateType);
  const formattedFromDate = dayjs(fromDate).format("DD/MM/YYYY");
  const formattedToDate = dayjs(toDate).format("DD/MM/YYYY");
  const filmGroups = buildFilmGroups(tableData);
  const offlineRows = Object.values(summaryByDate).flatMap((group) => group.off);
  const onlineRows = Object.values(summaryByDate).flatMap((group) => group.on);
  const totalRows = [...offlineRows, ...onlineRows];
  const detailSummaryRows = [
    { label: "Offline", sum: sumRows(offlineRows) },
    { label: "Online", sum: sumRows(onlineRows) },
    { label: "Tổng cộng", sum: sumRows(totalRows) }
  ];
  const subtitleLines = [
    `Từ ngày: ${formattedFromDate}  -  Đến ngày: ${formattedToDate}`,
    employeeName ? `Nhân viên: ${employeeName}` : null,
    manufacturerName ? `Hãng phim: ${manufacturerName}` : null
  ].filter((line): line is string => !!line);
  const resolvedFileName =
    fileName ??
    `${reportTitle} ${dayjs(fromDate).format("DD.MM.YYYY")}-${dayjs(toDate).format("DD.MM.YYYY")}.xlsx`;
  const trailingColumns = getTrailingColumns(columnMode);
  const trailingHeaders = trailingColumns.map((column) => column.title);
  const getTrailingValues = (row: RevenueAmounts) =>
    trailingColumns.map((column) => column.getValue(row));

  const header = [
    "Phim",
    "Ngày",
    "Giờ",
    "Ph",
    "Loại",
    ...allPrices.map((p) => (p / 1000).toString()),
    "+",
    "GM",
    "HĐ",
    "Vé bán + HĐ",
    "Tổng doanh thu",
    ...trailingHeaders
  ];

  const totalColumns = header.length;

  // ===== TITLE =====
  ws.addRow([]);
  ws.getCell(1, 1).value = reportTitle.toUpperCase();
  ws.mergeCells(1, 1, 1, totalColumns);
  ws.getRow(1).font = { bold: true, size: 16 };
  ws.getRow(1).alignment = { horizontal: "center" };

  subtitleLines.forEach((line) => {
    ws.addRow([]);
    ws.mergeCells(ws.lastRow!.number, 1, ws.lastRow!.number, totalColumns);
    ws.getCell(ws.lastRow!.number, 1).value = line;
    ws.getRow(ws.lastRow!.number).alignment = {
      horizontal: "center",
      vertical: "middle"
    };
    ws.getRow(ws.lastRow!.number).font = { italic: true };
  });

  ws.addRow([]);

  // ===== HEADER GROUP ROW =====
  const headerGroupRowIndex = ws.lastRow!.number + 1;
  ws.getRow(headerGroupRowIndex);

  ws.mergeCells(headerGroupRowIndex, 1, headerGroupRowIndex + 1, 1);
  ws.getCell(headerGroupRowIndex, 1).value = "Phim";

  ws.mergeCells(headerGroupRowIndex, 2, headerGroupRowIndex, 5);
  ws.getCell(headerGroupRowIndex, 2).value = "Nội dung chi tiết";

  const priceStartCol = 6;
  const priceEndCol = 5 + allPrices.length;

  ws.mergeCells(headerGroupRowIndex, priceStartCol, headerGroupRowIndex, priceEndCol);
  ws.getCell(headerGroupRowIndex, priceStartCol).value = "Loại giá vé (Đơn vị tính: 1000 đồng)";

  const totalStartCol = priceEndCol + 1;
  const amountCol = totalStartCol + 4;

  let totalCol = totalStartCol;

  const totalHeaders = ["+", "GM", "HĐ", "Vé bán + HĐ", "Tổng doanh thu"];

  totalHeaders.forEach((title) => {
    ws.mergeCells(headerGroupRowIndex, totalCol, headerGroupRowIndex + 1, totalCol);
    ws.getCell(headerGroupRowIndex, totalCol).value = title;
    totalCol++;
  });

  const COL_AMOUNT = amountCol;
  const trailingCols = trailingColumns.map((_, index) => amountCol + 1 + index);
  const totalEndCol = COL_AMOUNT + trailingColumns.length;
  const detailHeaderTexts: Record<number, string> = {
    1: "Phim",
    2: "Ngày",
    3: "Giờ",
    4: "Ph",
    5: "Loại"
  };

  const moneyFormat = "#,##0";
  const countFormat = "#,##0";

  const detailCountCols = [
    ...allPrices.map((_, index) => priceStartCol + index),
    totalStartCol,
    totalStartCol + 1,
    totalStartCol + 2,
    totalStartCol + 3
  ];

  detailCountCols.forEach((detailCol) => {
    ws.getColumn(detailCol).numFmt = countFormat;
  });

  allPrices.forEach((price, index) => {
    detailHeaderTexts[priceStartCol + index] = (price / 1000).toString();
  });

  totalHeaders.forEach((title, index) => {
    detailHeaderTexts[totalStartCol + index] = title;
  });

  [COL_AMOUNT, ...trailingCols].forEach((col) => {
    ws.getColumn(col).numFmt = moneyFormat;
  });

  trailingColumns.forEach(({ title }, index) => {
    const trailingCol = trailingCols[index];

    ws.mergeCells(headerGroupRowIndex, trailingCol, headerGroupRowIndex + 1, trailingCol);
    ws.getCell(headerGroupRowIndex, trailingCol).value = title;
    detailHeaderTexts[trailingCol] = title;
  });

  const headerRowIndex = headerGroupRowIndex + 1;
  const headerRow = ws.getRow(headerRowIndex);

  let col = 2;

  headerRow.getCell(col++).value = "Ngày";
  headerRow.getCell(col++).value = "Giờ";
  headerRow.getCell(col++).value = "Ph";
  headerRow.getCell(col++).value = "Loại";

  allPrices.forEach((p) => {
    headerRow.getCell(col++).value = (p / 1000).toString();
  });

  [headerGroupRowIndex, headerRowIndex].forEach((r) => {
    ws.getRow(r).font = { bold: true };
    ws.getRow(r).alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true
    };
    ws.getRow(r).height = 28;
  });

  const detailSummaryStartRowIndex = ws.lastRow!.number + 1;

  detailSummaryRows.forEach(({ label, sum }) => {
    const row = ws.addRow([
      label,
      "",
      "",
      "",
      "",
      ...allPrices.map((p) => sum.prices[p] ?? ""),
      sum.totalQuantity,
      sum.totalInvitationQuantity,
      sum.totalContractQuantity,
      getTotalTicketAndContract(sum),
      getTotalRevenue(sum),
      ...getTrailingValues(sum)
    ]);
    applyTrailingNotes(row, trailingColumns, trailingCols[0], sum);

    row.font = { bold: true };
    row.eachCell((cell) => {
      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFE6F4EA" }
      };
    });
  });

  ws.addRow([]);

  filmGroups.forEach((film) => {
    const summaryRow = ws.addRow([
      film.filmName,
      null,
      null,
      null,
      null,
      ...allPrices.map((p) => film.pricesMap[p] ?? ""),
      film.totalQuantity,
      film.totalInvitationQuantity,
      film.totalContractQuantity,
      getTotalTicketAndContract(film),
      getTotalRevenue(film),
      ...getTrailingValues(film)
    ]);
    applyTrailingNotes(summaryRow, trailingColumns, trailingCols[0], film);

    ws.mergeCells(summaryRow.number, 1, summaryRow.number, 5);
    summaryRow.font = { bold: true };
    summaryRow.getCell(1).alignment = {
      horizontal: "left",
      vertical: "middle",
      wrapText: false
    };
    for (let c = 1; c <= totalEndCol; c++) {
      ws.getCell(summaryRow.number, c).fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: { argb: "FFF3F4F6" }
      };
    }

    film.rows.forEach((r) => {
      const detailRow = ws.addRow([
        "",
        dayjs(r.projectDate).format("DD/MM"),
        r.projectTime,
        r.roomName,
        r.isOnline ? "On" : "Off",
        ...allPrices.map((p) => r.pricesMap[p] ?? ""),
        r.totalQuantity,
        r.totalInvitationQuantity,
        r.totalContractQuantity,
        getTotalTicketAndContract(r),
        getTotalRevenue(r),
        ...getTrailingValues(r)
      ]);
      applyTrailingNotes(detailRow, trailingColumns, trailingCols[0], r);
    });
  });

  const wsSummary = wb.addWorksheet("Tổng hợp");
  const summaryHeaderGroup = [
    "Ngày",
    "Loại",
    "Tổng ca chiếu",
    ...allPrices.map((_, index) => (index === 0 ? "Loại giá vé (Đơn vị tính: 1000 đồng)" : "")),
    "Tổng",
    "GM",
    "HĐ",
    "Vé bán + HĐ",
    "Tổng doanh thu",
    ...trailingHeaders
  ];
  const summaryHeaderDetail = [
    "",
    "",
    "",
    ...allPrices.map((p) => (p / 1000).toString()),
    "",
    "",
    "",
    ...trailingColumns.map(() => "")
  ];
  const summaryHeaderTexts: Record<number, string> = {
    1: "Ngày",
    2: "Loại",
    3: "Tổng ca chiếu"
  };

  wsSummary.addRow(summaryHeaderGroup);
  wsSummary.addRow(summaryHeaderDetail);

  const summaryHeaderGroupRow = 1;
  const summaryHeaderRow = 2;
  const summaryPriceStartCol = 4;
  const summaryPriceEndCol = summaryPriceStartCol + allPrices.length - 1;
  const summaryTotalStartCol = summaryPriceStartCol + allPrices.length;
  const summaryTrailingCols = trailingColumns.map((_, index) => summaryTotalStartCol + 5 + index);

  allPrices.forEach((price, index) => {
    summaryHeaderTexts[summaryPriceStartCol + index] = (price / 1000).toString();
  });

  summaryHeaderTexts[summaryTotalStartCol] = "Tổng vé";
  summaryHeaderTexts[summaryTotalStartCol + 1] = "Giấy mời";
  summaryHeaderTexts[summaryTotalStartCol + 2] = "Hợp đồng";
  summaryHeaderTexts[summaryTotalStartCol + 3] = "Vé bán + HĐ";
  summaryHeaderTexts[summaryTotalStartCol + 4] = "Tổng doanh thu";

  trailingColumns.forEach(({ title }, index) => {
    summaryHeaderTexts[summaryTrailingCols[index]] = title;
  });
  const summaryStaticMergeCols = [
    1,
    2,
    3,
    summaryTotalStartCol,
    summaryTotalStartCol + 1,
    summaryTotalStartCol + 2,
    summaryTotalStartCol + 3,
    summaryTotalStartCol + 4,
    ...summaryTrailingCols
  ];

  summaryStaticMergeCols.forEach((col) => {
    wsSummary.mergeCells(summaryHeaderGroupRow, col, summaryHeaderRow, col);
  });

  if (allPrices.length > 0) {
    wsSummary.mergeCells(
      summaryHeaderGroupRow,
      summaryPriceStartCol,
      summaryHeaderGroupRow,
      summaryPriceEndCol
    );
  }
  [summaryHeaderGroupRow, summaryHeaderRow].forEach((rowNumber) => {
    wsSummary.getRow(rowNumber).font = { bold: true };
    wsSummary.getRow(rowNumber).alignment = {
      horizontal: "center",
      vertical: "middle",
      wrapText: true
    };
  });
  Object.entries(summaryByDate).forEach(([date, group]) => {
    const offSum = sumRows(group.off);
    const onSum = sumRows(group.on);

    const offRow = wsSummary.addRow([
      dayjs(date).format("DD/MM/YYYY"),
      "Off",
      offSum.totalPlanScreen,
      ...allPrices.map((p) => offSum.prices[p] ?? ""),
      offSum.totalQuantity,
      offSum.totalInvitationQuantity,
      offSum.totalContractQuantity,
      getTotalTicketAndContract(offSum),
      getTotalRevenue(offSum),
      ...getTrailingValues(offSum)
    ]);
    applyTrailingNotes(offRow, trailingColumns, summaryTrailingCols[0], offSum);

    const onRow = wsSummary.addRow([
      dayjs(date).format("DD/MM/YYYY"),
      "On",
      onSum.totalPlanScreen,
      ...allPrices.map((p) => onSum.prices[p] ?? ""),
      onSum.totalQuantity,
      onSum.totalInvitationQuantity,
      onSum.totalContractQuantity,
      getTotalTicketAndContract(onSum),
      getTotalRevenue(onSum),
      ...getTrailingValues(onSum)
    ]);
    applyTrailingNotes(onRow, trailingColumns, summaryTrailingCols[0], onSum);
  });

  const footerRows = [
    { label: "Offline", sum: sumRows(offlineRows) },
    { label: "Online", sum: sumRows(onlineRows) },
    { label: "Tổng cộng", sum: sumRows(totalRows) }
  ];

  footerRows.forEach(({ label, sum }) => {
    const row = wsSummary.addRow([
      label,
      "",
      label === "Tổng cộng" ? (totalPlanCount ?? "") : "",
      ...allPrices.map((p) => sum.prices[p] ?? ""),
      sum.totalQuantity,
      sum.totalInvitationQuantity,
      sum.totalContractQuantity,
      getTotalTicketAndContract(sum),
      getTotalRevenue(sum),
      ...getTrailingValues(sum)
    ]);
    applyTrailingNotes(row, trailingColumns, summaryTrailingCols[0], sum);

    row.font = { bold: true };
  });

  const summaryCountCols = [
    3,
    ...allPrices.map((_, index) => summaryPriceStartCol + index),
    summaryTotalStartCol,
    summaryTotalStartCol + 1,
    summaryTotalStartCol + 2,
    summaryTotalStartCol + 3
  ];
  const summaryMoneyCols = [summaryTotalStartCol + 4, ...summaryTrailingCols];

  summaryCountCols.forEach((summaryCol) => {
    wsSummary.getColumn(summaryCol).numFmt = "#,##0";
  });

  summaryMoneyCols.forEach((summaryCol) => {
    wsSummary.getColumn(summaryCol).numFmt = "#,##0";
  });

  autoFitWorksheetColumns(ws, {
    minWidth: 4,
    maxWidth: 14,
    extraWidth: 1,
    maxWidths: {
      1: 60
    },
    headerTexts: detailHeaderTexts,
    startRow: headerRowIndex,
    endRow: ws.lastRow!.number
  });

  autoFitWorksheetColumns(wsSummary, {
    minWidth: 4,
    maxWidth: 14,
    extraWidth: 1,
    headerTexts: summaryHeaderTexts,
    startRow: summaryHeaderRow,
    endRow: wsSummary.lastRow!.number
  });

  ws.views = [];

  wsSummary.views = [];

  const startRow = headerGroupRowIndex;
  const endRow = ws.lastRow!.number;
  const endCol = totalEndCol;

  for (let r = startRow; r <= endRow; r++) {
    for (let c = 1; c <= endCol; c++) {
      ws.getCell(r, c).border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" }
      };
    }
  }

  const row = ws.lastRow!;
  row.getCell(1).alignment = { wrapText: false, vertical: "middle" };

  const summaryStartRow = 1;
  const summaryEndRow = wsSummary.lastRow!.number;
  const summaryEndCol = summaryHeaderGroup.length;

  for (let r = summaryStartRow; r <= summaryEndRow; r++) {
    for (let c = 1; c <= summaryEndCol; c++) {
      wsSummary.getCell(r, c).border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" }
      };
    }
  }

  for (let r = headerRowIndex + 1; r <= ws.lastRow!.number; r++) {
    ws.getCell(r, 1).alignment = {
      horizontal: "left",
      vertical: "middle",
      wrapText: false
    };
  }

  for (
    let r = detailSummaryStartRowIndex;
    r < detailSummaryStartRowIndex + detailSummaryRows.length;
    r++
  ) {
    ws.getCell(r, 1).alignment = {
      horizontal: "left",
      vertical: "middle",
      wrapText: false
    };
  }

  return { workbook: wb, fileName: resolvedFileName };
};

/** Mọi số tiền NCC của một dòng xuất cho chủ phim: 0 (không có cột nào ghi chúng ở chế độ hãng phim). */
const NO_NCC_AMOUNTS = {
  totalSale: 0,
  saleVnPayQr: 0,
  saleVietQr: 0,
  saleSmartPos: 0,
  discountOffline: 0,
  discountOnline: 0,
  discountPartner: 0,
  discountTotal: 0,
  internalDiscountTotal: 0,
  paperVoucherQuantity: 0,
  paperVoucherExcess: 0,
  paperVoucherApplied: 0,
  allocatedSurcharge: 0,
  surchargeLegacyQuantity: 0,
  surchargeUnknownQuantity: 0,
  surchargePendingDiscountQuantity: 0
} as const;

/**
 * Dữ liệu workbook chủ phim từ projection của backend: giá vé (cột "Loại giá vé") và "Tổng doanh thu" không gồm phụ
 * thu, số vé giữ nguyên. "Tổng doanh thu" = getTotalRevenue(row) = actualSale + discountTotal nên actualSale mang
 * tổng doanh thu chủ phim và discountTotal = 0.
 */
export const toFilmOwnerExportSource = (
  report: FilmOwnerRevenueReportProps
): Pick<WorkbookInput, "tableData" | "allPrices" | "summaryByDate" | "totalPlanCount"> => {
  const tableData: Row[] = report.revenuesByFilm.flatMap((film) =>
    [...film.planScreens]
      .sort(
        (a, b) =>
          a.projectDate.localeCompare(b.projectDate) ||
          a.projectTime.localeCompare(b.projectTime) ||
          Number(a.isOnline) - Number(b.isOnline)
      )
      .map((screen) => ({
        ...NO_NCC_AMOUNTS,
        filmName: film.filmName,
        projectDate: screen.projectDate,
        projectTime: screen.projectTime,
        roomName: screen.roomName,
        isOnline: screen.isOnline,
        pricesMap: Object.fromEntries(
          screen.prices.map((item) => [item.price, item.totalQuantity])
        ),
        totalInvitationQuantity: screen.totalInvitationQuantity,
        totalContractQuantity: screen.totalContractQuantity,
        totalQuantity: screen.totalQuantity,
        actualSale: screen.totalRevenue
      }))
  );
  const summaryByDate = tableData.reduce<Record<string, SummaryGroup>>((acc, row) => {
    acc[row.projectDate] ??= { off: [], on: [] };
    acc[row.projectDate][row.isOnline ? "on" : "off"].push(row);
    return acc;
  }, {});
  return {
    tableData,
    allPrices: report.priceHeaders,
    summaryByDate,
    totalPlanCount: report.totalRevenue?.totalPlanCount
  };
};

const loadFilmOwnerReport = async (request?: ReportRevenueByFilmDto) => {
  if (!request?.manufacturerId) throw new Error("Chọn hãng phim để xuất báo cáo cho chủ phim");
  return reportsApi.getFilmOwnerRevenueByFilm(request);
};

const ExportRevenueExcelButton = ({
  tableData,
  allPrices,
  summaryByDate,
  totalPlanCount,
  fromDate,
  toDate,
  dateType,
  employeeName,
  manufacturerName,
  fileName,
  columnMode,
  filmOwnerRequest
}: Props) => {
  const { message } = useAntdApp();

  const { can } = usePermission();
  const canExport = can("staff_revenue_report", "export");
  const isDisabled = tableData.length === 0 || allPrices.length === 0;

  if (!canExport) {
    return null;
  }

  const exportExcel = async () => {
    const messageKey = `export-staff-revenue-by-film-${dateType}`;

    message.open({
      key: messageKey,
      type: "loading",
      content: "Đang xuất file excel...",
      duration: 0
    });

    try {
      const source =
        columnMode === "manufacturer"
          ? toFilmOwnerExportSource(await loadFilmOwnerReport(filmOwnerRequest))
          : { tableData, allPrices, summaryByDate, totalPlanCount };
      const { workbook: wb, fileName: resolvedFileName } = buildRevenueWorkbook({
        ...source,
        fromDate,
        toDate,
        dateType,
        employeeName,
        manufacturerName,
        fileName,
        columnMode
      });

      const buf = await wb.xlsx.writeBuffer();
      const result = await saveExcelFile(new Uint8Array(buf), resolvedFileName, {
        openAfterSave: true
      });

      if (result.canceled) {
        message.open({
          key: messageKey,
          type: "warning",
          content: "Bạn đã hủy lưu file excel"
        });
        return;
      }
      message.open({
        key: messageKey,
        type: "success",
        content: "Xuất file excel thành công"
      });
    } catch (error) {
      message.open({
        key: messageKey,
        type: "error",
        content: getApiErrorMessage(error, "Xuất excel thất bại")
      });
    }
  };
  return (
    <Button
      variant="solid"
      color="green"
      disabled={isDisabled}
      onClick={exportExcel}
      icon={<Icon component={DownloadIcon} />}
    >
      Xuất excel
    </Button>
  );
};

export default ExportRevenueExcelButton;
