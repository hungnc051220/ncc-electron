import type { PaymentMethodRevenueOrderItem } from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  buildPaymentMethodOrdersWorkbook,
  getPaymentMethodOrdersFileName,
  PAYMENT_METHOD_ORDER_COLUMNS
} from "./exportPaymentMethodOrdersExcel";

const order = (
  overrides: Partial<PaymentMethodRevenueOrderItem> = {}
): PaymentMethodRevenueOrderItem => ({
  orderId: 10207201,
  barCode: "M737121719",
  createdAt: "2026-12-07T11:01:58",
  paymentMethodSystemName: "Payments.VNPay.SmartPOS",
  customerName: "Khách QA",
  customerPhone: "0900000001",
  customerEmail: null,
  filmName: "Phim A",
  roomName: "9",
  showTime: "2026-12-07T20:00:00",
  seats: "E5",
  totalChair: 1,
  totalPrice: 95000,
  transactionId: "179661618086150606",
  billNumber: "SP102072019WTRAY",
  paymentId: "MO40881",
  terminalName: "SmartPOS M15",
  invoiceNo: "C26THD130",
  staffUserName: "thungan01",
  ...overrides
});

const meta = {
  sourceName: "VNPay SmartPOS",
  isOnline: false,
  fromDate: "2026-12-07T00:00:00+07:00",
  toDate: "2026-12-07T23:59:59+07:00"
};

const values = (row: { values: unknown }) => (row.values as unknown[]).slice(1);

describe("buildPaymentMethodOrdersWorkbook", () => {
  it("một dòng mỗi đơn, giờ hiển thị như backend trả (giờ Việt Nam), dòng tổng cộng số ghế và tiền", () => {
    const inputOrders = [
      order(),
      order({ orderId: 10207202, seats: "E6, E7", totalChair: 2, totalPrice: 190000 })
    ];

    const { workbook } = buildPaymentMethodOrdersWorkbook(inputOrders, meta);

    const sheet = workbook.getWorksheet("Danh sách đơn")!;
    expect(sheet.getCell(1, 1).value).toBe("DANH SÁCH ĐƠN HÀNG - VNPAY SMARTPOS");
    expect(sheet.getCell(2, 1).value).toBe(
      "Loại vé: Offline - Từ ngày: 07/12/2026 - Đến ngày: 07/12/2026"
    );
    const header = values(sheet.getRow(4));
    expect(header).toEqual(["STT", ...PAYMENT_METHOD_ORDER_COLUMNS.map((column) => column.header)]);
    const first = values(sheet.getRow(5));
    expect(first.slice(0, 4)).toEqual([1, "10207201", "M737121719", "07/12/2026 11:01:58"]);
    expect(first[header.indexOf("Suất chiếu")]).toBe("07/12/2026 20:00");
    expect(first[header.indexOf("Mã giao dịch tại cổng thanh toán")]).toBe("MO40881");
    expect(first[header.indexOf("Thiết bị thanh toán")]).toBe("SmartPOS M15");
    const total = values(sheet.getRow(7));
    expect(total[0]).toBe("Tổng: 2 đơn");
    expect(total[header.indexOf("Số ghế")]).toBe(3);
    expect(total[header.indexOf("Tổng tiền thanh toán")]).toBe(285000);
  });

  it("không có đơn: vẫn có tiêu đề và dòng tổng 0", () => {
    const { workbook } = buildPaymentMethodOrdersWorkbook([], meta);

    const sheet = workbook.getWorksheet("Danh sách đơn")!;
    const header = values(sheet.getRow(4));
    const total = values(sheet.getRow(5));
    expect(total[0]).toBe("Tổng: 0 đơn");
    expect(total[header.indexOf("Tổng tiền thanh toán")]).toBe(0);
  });

  it("tên file theo cổng thanh toán, loại vé và khoảng ngày, không có ký tự cấm", () => {
    expect(getPaymentMethodOrdersFileName(meta)).toBe(
      "Danh sách đơn VNPay SmartPOS Offline 07-12-2026-07-12-2026.xlsx"
    );
    expect(
      getPaymentMethodOrdersFileName({ ...meta, sourceName: "Đại lý A/B", isOnline: true })
    ).toBe("Danh sách đơn Đại lý A B Online 07-12-2026-07-12-2026.xlsx");
  });
});
