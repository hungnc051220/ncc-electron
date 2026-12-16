import type {
  RevenueSharingAmounts,
  RevenueSharingFilmProps,
  RevenueSharingTotals
} from "@shared/types";
import { saveExcelFile } from "@renderer/lib/saveFile";
import dayjs from "dayjs";
import ExcelJS from "exceljs";
import type { SaveFileResult } from "@renderer/lib/saveFile";
import {
  getLegacyTicketNote,
  getRevenueSharingValue,
  REVENUE_SHARING_EXCEL_COLUMNS
} from "./revenueSharingColumns";

const moneyFormat = "#,##0";
const invalidFileNameChars = new Set(["<", ">", ":", '"', "/", "\\", "|", "?", "*"]);

const sanitizeFileName = (value: string) => {
  return Array.from(value)
    .map((char) => {
      const code = char.charCodeAt(0);
      if (invalidFileNameChars.has(char) || code < 32) {
        return " ";
      }

      return char;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
};

const applyThinBorder = (
  ws: ExcelJS.Worksheet,
  startRow: number,
  endRow: number,
  startCol: number,
  endCol: number
) => {
  for (let row = startRow; row <= endRow; row++) {
    for (let col = startCol; col <= endCol; col++) {
      ws.getCell(row, col).border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" }
      };
    }
  }
};

const TEXT_COLUMNS = [
  { title: "STT", width: 8 },
  { title: "Hãng phim", width: 28 },
  { title: "Tên phim", width: 36 },
  { title: "Ngày phát hành", width: 16 }
];
const FIRST_AMOUNT_COLUMN = TEXT_COLUMNS.length + 1;
const AMOUNT_COLUMN_WIDTH = 20;

type ExportRevenueSharingListParams = {
  /** Các phim theo đúng thứ tự đang hiển thị trên bảng. */
  films: RevenueSharingFilmProps[];
  totals: RevenueSharingTotals;
  fromDate?: string;
  toDate?: string;
};

/** Số tiền của một dòng, nguyên như backend trả; ô trống = cột Phụ thu của phim chỉ có vé giá cũ. */
const getAmountValues = (row: RevenueSharingAmounts) =>
  REVENUE_SHARING_EXCEL_COLUMNS.map((column) => getRevenueSharingValue(row, column.key));

const addSurchargeNote = (row: ExcelJS.Row, amounts: RevenueSharingAmounts) => {
  const note = getLegacyTicketNote(amounts);
  const index = REVENUE_SHARING_EXCEL_COLUMNS.findIndex(
    (column) => column.key === "allocatedSurcharge"
  );
  if (note) row.getCell(FIRST_AMOUNT_COLUMN + index).note = note;
};

/** Excel tổng hợp nội bộ NCC (đối soát): không gửi cho chủ phim. */
export const exportRevenueSharingListExcel = async ({
  films,
  totals,
  fromDate,
  toDate
}: ExportRevenueSharingListParams): Promise<SaveFileResult> => {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Revenue Sharing");
  const totalColumns = TEXT_COLUMNS.length + REVENUE_SHARING_EXCEL_COLUMNS.length;
  const hasDateRange =
    Boolean(fromDate) && Boolean(toDate) && dayjs(fromDate).isValid() && dayjs(toDate).isValid();
  const formattedFromDate = hasDateRange ? dayjs(fromDate) : null;
  const formattedToDate = hasDateRange ? dayjs(toDate) : null;
  const fileName = sanitizeFileName(
    hasDateRange
      ? `Quản lý phân chia doanh thu ${formattedFromDate!.format("DD-MM-YYYY")}-${formattedToDate!.format("DD-MM-YYYY")}.xlsx`
      : "Quản lý phân chia doanh thu.xlsx"
  );

  ws.mergeCells(1, 1, 1, totalColumns);
  ws.getCell(1, 1).value = "QUẢN LÝ PHÂN CHIA DOANH THU";
  ws.getRow(1).font = { bold: true, size: 16 };
  ws.getRow(1).alignment = { horizontal: "center", vertical: "middle" };

  let headerRow = 3;

  if (hasDateRange) {
    ws.mergeCells(2, 1, 2, totalColumns);
    ws.getCell(2, 1).value =
      `Từ ngày ${formattedFromDate!.format("DD/MM/YYYY")} đến ngày ${formattedToDate!.format("DD/MM/YYYY")}`;
    ws.getRow(2).font = { italic: true };
    ws.getRow(2).alignment = { horizontal: "center", vertical: "middle" };
    headerRow = 4;
  }
  const headers = [...TEXT_COLUMNS, ...REVENUE_SHARING_EXCEL_COLUMNS].map((column) => column.title);

  headers.forEach((header, index) => {
    ws.getCell(headerRow, index + 1).value = header;
  });

  ws.getRow(headerRow).font = { bold: true };
  ws.getRow(headerRow).alignment = {
    horizontal: "center",
    vertical: "middle",
    wrapText: true
  };
  ws.getRow(headerRow).height = 24;

  films.forEach((film, index) => {
    const row = ws.addRow([
      index + 1,
      film.manufacturerName ?? "",
      film.filmName ?? "",
      film.premieredDay && dayjs(film.premieredDay).isValid()
        ? dayjs(film.premieredDay).format("DD/MM/YYYY")
        : "",
      ...getAmountValues(film)
    ]);
    addSurchargeNote(row, film);
  });

  const bodyStartRow = headerRow + 1;
  const summaryRow = ws.addRow(["Tổng", "", "", "", ...getAmountValues(totals)]);
  addSurchargeNote(summaryRow, totals);
  const summaryRowNumber = summaryRow.number;
  const bodyEndRow = summaryRowNumber;

  ws.columns = [
    ...TEXT_COLUMNS.map(({ width }) => ({ width })),
    ...REVENUE_SHARING_EXCEL_COLUMNS.map(() => ({ width: AMOUNT_COLUMN_WIDTH }))
  ];

  for (let row = bodyStartRow; row <= bodyEndRow; row++) {
    ws.getCell(row, 1).alignment = { horizontal: "center", vertical: "middle" };
    ws.getCell(row, 2).alignment = { horizontal: "left", vertical: "middle" };
    ws.getCell(row, 3).alignment = { horizontal: "left", vertical: "middle" };
    ws.getCell(row, 4).alignment = { horizontal: "center", vertical: "middle" };

    for (let col = FIRST_AMOUNT_COLUMN; col <= totalColumns; col++) {
      ws.getCell(row, col).alignment = { horizontal: "right", vertical: "middle" };
      ws.getCell(row, col).numFmt = moneyFormat;
    }
  }

  ws.mergeCells(summaryRowNumber, 1, summaryRowNumber, TEXT_COLUMNS.length);
  ws.getCell(summaryRowNumber, 1).font = { bold: true };
  ws.getCell(summaryRowNumber, 1).alignment = { horizontal: "center", vertical: "middle" };

  for (let col = FIRST_AMOUNT_COLUMN; col <= totalColumns; col++) {
    ws.getCell(summaryRowNumber, col).font = { bold: true };
    ws.getCell(summaryRowNumber, col).alignment = { horizontal: "right", vertical: "middle" };
    ws.getCell(summaryRowNumber, col).numFmt = moneyFormat;
  }

  applyThinBorder(ws, headerRow, bodyEndRow, 1, totalColumns);

  ws.views = [
    {
      state: "frozen",
      ySplit: headerRow,
      xSplit: 1
    }
  ];

  const buf = await wb.xlsx.writeBuffer();
  return saveExcelFile(new Uint8Array(buf), fileName);
};
