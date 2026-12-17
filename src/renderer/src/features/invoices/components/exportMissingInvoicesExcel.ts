import { saveExcelFile, type SaveFileResult } from "@renderer/lib/saveFile";
import { formatPaymentMethod } from "@renderer/lib/utils";
import type { MissingInvoiceList } from "@shared/types";
import dayjs from "dayjs";
import ExcelJS from "exceljs";
import { getMissingReason, getSalesChannelLabel } from "../missingInvoice.utils";

const formatDay = (value: string) => dayjs(value).format("DD/MM/YYYY");

const COLUMNS = [
  { header: "STT", width: 8 },
  { header: "Mã đơn", width: 12 },
  { header: "Mã vé", width: 16 },
  { header: "Thời gian bán", width: 20 },
  { header: "Tổng tiền", width: 16 },
  { header: "Nguồn bán", width: 12 },
  { header: "Thanh toán", width: 18 },
  { header: "Nguyên nhân", width: 70 },
  { header: "Lỗi gốc", width: 44 }
];

export const buildMissingInvoicesWorkbook = (data: MissingInvoiceList) => {
  const workbook = new ExcelJS.Workbook();
  const worksheet = workbook.addWorksheet("Đơn chưa có hóa đơn");
  worksheet.columns = COLUMNS.map(({ width }) => ({ width }));

  worksheet.mergeCells(1, 1, 1, COLUMNS.length);
  const title = worksheet.getCell(1, 1);
  title.value = `ĐƠN ĐÃ THANH TOÁN CHƯA CÓ HÓA ĐƠN (${formatDay(data.fromDate)} - ${formatDay(data.toDate)})`;
  title.font = { bold: true, size: 14 };
  title.alignment = { horizontal: "center" };

  const header = worksheet.getRow(3);
  header.values = COLUMNS.map((column) => column.header);
  header.font = { bold: true };

  data.items.forEach((item, index) => {
    worksheet.addRow([
      index + 1,
      item.orderId,
      item.barCode ?? "",
      // Chữ, không phải kiểu ngày: ExcelJS ghi ngày theo UTC nên sẽ lệch 7 giờ.
      dayjs(item.createdOnUtc).format("HH:mm DD/MM/YYYY"),
      item.orderTotal,
      getSalesChannelLabel(item),
      formatPaymentMethod(item.paymentMethodSystemName),
      getMissingReason(item),
      item.errorMessage ?? ""
    ]);
  });

  const total = worksheet.addRow([`Tổng ${data.items.length} đơn`]);
  total.getCell(5).value = data.items.reduce((sum, item) => sum + item.orderTotal, 0);
  total.font = { bold: true };
  worksheet.getColumn(5).numFmt = '#,##0 "₫"';
  worksheet.views = [{ state: "frozen", ySplit: 3 }];
  return workbook;
};

export const exportMissingInvoicesExcel = async (
  data: MissingInvoiceList
): Promise<SaveFileResult> => {
  const buffer = await buildMissingInvoicesWorkbook(data).xlsx.writeBuffer();
  return saveExcelFile(new Uint8Array(buffer), "Đơn chưa có hóa đơn.xlsx");
};
