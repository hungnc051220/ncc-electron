import type { PaymentMethodRevenueOrderItem } from "@shared/types";
import dayjs from "dayjs";
import ExcelJS from "exceljs";

export type PaymentMethodOrdersExcelMeta = {
  sourceName: string;
  isOnline: boolean;
  fromDate?: string;
  toDate?: string;
};

type OrderColumn = {
  header: string;
  width: number;
  /** Cột số: căn phải, định dạng #,##0 và có ô tổng. */
  isNumber?: boolean;
  getValue: (order: PaymentMethodRevenueOrderItem) => string | number;
};

const numberFormat = "#,##0";
const invalidFileNameChars = new Set(["<", ">", ":", '"', "/", "\\", "|", "?", "*"]);

/** Giờ không múi giờ của backend (giờ Việt Nam / giờ chiếu như đã lưu), hiển thị như đọc được. */
const formatLocalTime = (value: string | null, format: string) =>
  value && dayjs(value).isValid() ? dayjs(value).format(format) : "";

export const PAYMENT_METHOD_ORDER_COLUMNS: OrderColumn[] = [
  { header: "Mã đơn hàng", width: 14, getValue: (order) => String(order.orderId) },
  { header: "Mã vé", width: 16, getValue: (order) => order.barCode ?? "" },
  {
    header: "Thời gian đặt",
    width: 20,
    getValue: (order) => formatLocalTime(order.createdAt, "DD/MM/YYYY HH:mm:ss")
  },
  { header: "Khách hàng", width: 24, getValue: (order) => order.customerName ?? "" },
  { header: "Số điện thoại", width: 15, getValue: (order) => order.customerPhone ?? "" },
  { header: "Email", width: 26, getValue: (order) => order.customerEmail ?? "" },
  { header: "Phim", width: 32, getValue: (order) => order.filmName ?? "" },
  {
    header: "Suất chiếu",
    width: 18,
    getValue: (order) => formatLocalTime(order.showTime, "DD/MM/YYYY HH:mm")
  },
  { header: "Phòng", width: 10, getValue: (order) => order.roomName ?? "" },
  { header: "Ghế", width: 20, getValue: (order) => order.seats ?? "" },
  { header: "Số ghế", width: 10, isNumber: true, getValue: (order) => order.totalChair || 0 },
  {
    header: "Tổng tiền thanh toán",
    width: 20,
    isNumber: true,
    getValue: (order) => order.totalPrice || 0
  },
  { header: "Mã giao dịch", width: 22, getValue: (order) => order.transactionId ?? "" },
  { header: "Mã đơn tại cổng thanh toán", width: 24, getValue: (order) => order.billNumber ?? "" },
  {
    header: "Mã giao dịch tại cổng thanh toán",
    width: 24,
    getValue: (order) => order.paymentId ?? ""
  },
  { header: "Thiết bị thanh toán", width: 20, getValue: (order) => order.terminalName ?? "" },
  { header: "Số hóa đơn điện tử", width: 18, getValue: (order) => order.invoiceNo ?? "" },
  { header: "Nhân viên bán", width: 16, getValue: (order) => order.staffUserName ?? "" }
];

const sanitizeFileName = (value: string) =>
  Array.from(value)
    .map((char) => (invalidFileNameChars.has(char) || char.charCodeAt(0) < 32 ? " " : char))
    .join("")
    .replace(/\s+/g, " ")
    .trim();

const getDateRange = ({ fromDate, toDate }: PaymentMethodOrdersExcelMeta) => {
  const from = fromDate ? dayjs(fromDate) : null;
  const to = toDate ? dayjs(toDate) : null;
  return from?.isValid() && to?.isValid() ? { from, to } : null;
};

export const getPaymentMethodOrdersFileName = (meta: PaymentMethodOrdersExcelMeta) => {
  const range = getDateRange(meta);
  const channel = meta.isOnline ? "Online" : "Offline";
  const period = range
    ? ` ${range.from.format("DD-MM-YYYY")}-${range.to.format("DD-MM-YYYY")}`
    : "";
  return sanitizeFileName(`Danh sách đơn ${meta.sourceName} ${channel}${period}.xlsx`);
};

const addTitleRows = (
  worksheet: ExcelJS.Worksheet,
  meta: PaymentMethodOrdersExcelMeta,
  totalColumns: number
) => {
  const range = getDateRange(meta);
  const lines: [string, Partial<ExcelJS.Font>][] = [
    [`DANH SÁCH ĐƠN HÀNG - ${meta.sourceName.toUpperCase()}`, { bold: true, size: 16 }],
    [
      `Loại vé: ${meta.isOnline ? "Online" : "Offline"}${
        range
          ? ` - Từ ngày: ${range.from.format("DD/MM/YYYY")} - Đến ngày: ${range.to.format("DD/MM/YYYY")}`
          : ""
      }`,
      { italic: true }
    ]
  ];
  lines.forEach(([text, font], index) => {
    const rowNumber = index + 1;
    worksheet.mergeCells(rowNumber, 1, rowNumber, totalColumns);
    worksheet.getCell(rowNumber, 1).value = text;
    worksheet.getRow(rowNumber).font = font;
    worksheet.getRow(rowNumber).alignment = { horizontal: "center", vertical: "middle" };
  });
  worksheet.addRow([]);
};

const addSummaryRow = (worksheet: ExcelJS.Worksheet, orders: PaymentMethodRevenueOrderItem[]) => {
  const totals = PAYMENT_METHOD_ORDER_COLUMNS.map((column) =>
    column.isNumber ? orders.reduce((sum, order) => sum + Number(column.getValue(order)), 0) : null
  );
  const summaryRow = worksheet.addRow([`Tổng: ${orders.length} đơn`, ...totals]);
  // Nhãn tổng chiếm STT + "Mã đơn hàng" (cột STT hẹp).
  worksheet.mergeCells(summaryRow.number, 1, summaryRow.number, 2);
  summaryRow.font = { bold: true };
  return summaryRow;
};

const formatBody = (worksheet: ExcelJS.Worksheet, firstRow: number, lastRow: number) => {
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
    const row = worksheet.getRow(rowNumber);
    row.getCell(1).alignment = { horizontal: "center", vertical: "middle" };
    PAYMENT_METHOD_ORDER_COLUMNS.forEach((column, index) => {
      const cell = row.getCell(index + 2);
      cell.alignment = { horizontal: column.isNumber ? "right" : "left", vertical: "middle" };
      if (column.isNumber) cell.numFmt = numberFormat;
    });
  }
};

const applyThinBorder = (
  worksheet: ExcelJS.Worksheet,
  firstRow: number,
  lastRow: number,
  totalColumns: number
) => {
  for (let rowNumber = firstRow; rowNumber <= lastRow; rowNumber++) {
    for (let col = 1; col <= totalColumns; col++) {
      worksheet.getCell(rowNumber, col).border = {
        top: { style: "thin" },
        left: { style: "thin" },
        bottom: { style: "thin" },
        right: { style: "thin" }
      };
    }
  }
};

/** File Excel danh sách đơn của một dòng "Danh sách vé bán" (một cổng thanh toán, một loại vé). */
export const buildPaymentMethodOrdersWorkbook = (
  orders: PaymentMethodRevenueOrderItem[],
  meta: PaymentMethodOrdersExcelMeta
) => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Danh sách đơn");
  const totalColumns = PAYMENT_METHOD_ORDER_COLUMNS.length + 1;

  addTitleRows(worksheet, meta, totalColumns);
  const headerRow = worksheet.addRow([
    "STT",
    ...PAYMENT_METHOD_ORDER_COLUMNS.map((column) => column.header)
  ]);
  headerRow.font = { bold: true };
  headerRow.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  headerRow.height = 30;

  orders.forEach((order, index) => {
    worksheet.addRow([
      index + 1,
      ...PAYMENT_METHOD_ORDER_COLUMNS.map((column) => column.getValue(order))
    ]);
  });
  const summaryRow = addSummaryRow(worksheet, orders);

  worksheet.columns = [
    { width: 8 },
    ...PAYMENT_METHOD_ORDER_COLUMNS.map((column) => ({ width: column.width }))
  ];
  formatBody(worksheet, headerRow.number + 1, summaryRow.number);
  summaryRow.getCell(1).alignment = { horizontal: "left", vertical: "middle" };
  applyThinBorder(worksheet, headerRow.number, summaryRow.number, totalColumns);
  worksheet.views = [{ state: "frozen", ySplit: headerRow.number }];

  return { workbook, fileName: getPaymentMethodOrdersFileName(meta) };
};
