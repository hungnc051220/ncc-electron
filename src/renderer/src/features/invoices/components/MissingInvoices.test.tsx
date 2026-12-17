import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { MissingInvoice, MissingInvoiceList } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import dayjs from "dayjs";
import { http, HttpResponse } from "msw";
import type { ReactElement } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getMissingReason } from "../missingInvoice.utils";
import { buildMissingInvoicesWorkbook } from "./exportMissingInvoicesExcel";
import FailedInvoicesTab from "./FailedInvoicesTab";
import MissingInvoicesTab from "./MissingInvoicesTab";

const TEST_API = "http://invoice.test";
const MISSING_URL = `${TEST_API}/api/pos/invoices/missing`;
const PENDING_URL = `${TEST_API}/api/pos/invoices/pending`;
const REISSUE_URL = `${TEST_API}/api/pos/order/export-eticket`;

const order = (override: Partial<MissingInvoice> = {}): MissingInvoice => ({
  orderId: 10564609,
  barCode: "H1186129FC",
  createdOnUtc: "2026-12-13T15:26:39+07:00",
  orderTotal: 170000,
  platform: "pos",
  isOnline: false,
  paymentMethodSystemName: "Payments.VietQR",
  errorMessage: null,
  isQueued: false,
  hasManualInvoice: false,
  ...override
});

const list = (
  items: MissingInvoice[],
  override: Partial<MissingInvoiceList> = {}
): MissingInvoiceList => ({
  total: items.length,
  totalAmount: items.reduce((sum, item) => sum + item.orderTotal, 0),
  fromDate: "2026-11-18",
  toDate: "2026-12-17",
  items,
  ...override
});

const renderUi = (ui: ReactElement) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>{ui}</App>
      </ConfigProvider>
    </QueryClientProvider>
  );

const findRow = async (text: string) => {
  const row = (await screen.findByText(text)).closest("tr");
  if (!row) throw new Error(`Không tìm thấy dòng ${text}`);
  return row;
};

beforeEach(async () => {
  queryClient.clear();
  await initApi(TEST_API);
});

describe("getMissingReason", () => {
  it.each([
    [{}, "Không ghi nhận lý do"],
    [{ isQueued: true }, "Đang chờ xuất"],
    [
      { errorMessage: "400" },
      "Bị từ chối khi xuất, hệ thống không lưu chi tiết. Bấm Xuất lại để xem lý do"
    ],
    [
      { errorMessage: "INVOICE_SERIAL_NOT_FOUND" },
      "Ký hiệu hóa đơn chưa có trên Viettel. Báo kỹ thuật"
    ],
    [{ hasManualInvoice: true }, "Có đánh dấu xuất hóa đơn nhưng không có thông tin người mua"]
  ])("explains %o", (override, expected) => {
    expect(getMissingReason(order(override))).toBe(expected);
  });
});

describe("MissingInvoicesTab", () => {
  it("asks for the last 30 days and shows every order with the period's total", async () => {
    // Arrange
    let search = new URLSearchParams();
    server.use(
      http.get(MISSING_URL, ({ request }) => {
        search = new URL(request.url).searchParams;
        return HttpResponse.json(list([order()]));
      })
    );

    // Act
    renderUi(<MissingInvoicesTab canView canExport onViewOrder={vi.fn()} />);
    const row = await findRow("10564609");

    // Assert
    expect(search.get("fromDate")).toBe(dayjs().subtract(29, "day").format("YYYY-MM-DD"));
    expect(search.get("toDate")).toBe(dayjs().format("YYYY-MM-DD"));
    expect(within(row).getByText("15:26 13/12/2026")).toBeInTheDocument();
    expect(within(row).getByText("Không ghi nhận lý do")).toBeInTheDocument();
    expect(screen.getByText(/1 đơn, tổng/)).toBeInTheDocument();
  });

  it("warns about the invoice date, then queues the order again", async () => {
    // Arrange
    const reissued: unknown[] = [];
    let isQueued = false;
    server.use(
      http.get(MISSING_URL, () => HttpResponse.json(list([order({ isQueued })]))),
      http.post(REISSUE_URL, async ({ request }) => {
        reissued.push(await request.json());
        isQueued = true;
        return new HttpResponse(null, { status: 201 });
      })
    );
    renderUi(<MissingInvoicesTab canView canExport onViewOrder={vi.fn()} />);
    const row = await findRow("10564609");

    // Act
    fireEvent.click(within(row).getByRole("button", { name: /Xuất lại/ }));
    const confirm = await screen.findByRole("dialog");
    expect(within(confirm).getByText(/mang ngày hôm nay, không phải ngày bán/)).toBeInTheDocument();
    fireEvent.click(within(confirm).getByRole("button", { name: "Xuất lại" }));

    // Assert
    await waitFor(() => expect(reissued).toEqual([{ orderId: 10564609 }]));
    const button = (await screen.findByText("Đang xuất")).closest("button");
    expect(button).toBeDisabled();
  });

  it("offers no reissue without permission, nor for an order missing its buyer details", async () => {
    server.use(
      http.get(MISSING_URL, () => HttpResponse.json(list([order({ hasManualInvoice: true })])))
    );

    renderUi(<MissingInvoicesTab canView canExport onViewOrder={vi.fn()} />);
    await findRow("10564609");

    expect(screen.queryByText("Xuất lại")).toBeNull();
  });

  it("says when the list is cut", async () => {
    server.use(http.get(MISSING_URL, () => HttpResponse.json(list([order()], { total: 600 }))));

    renderUi(<MissingInvoicesTab canView canExport={false} onViewOrder={vi.fn()} />);

    expect(await screen.findByText(/Chỉ hiện 1 đơn mới nhất/)).toBeInTheDocument();
    expect(screen.queryByText("Xuất lại")).toBeNull();
  });

  it("shows the error instead of an empty list looking fine", async () => {
    server.use(
      http.get(MISSING_URL, () =>
        HttpResponse.json({ statusCode: 400, message: "Ngày không hợp lệ" }, { status: 400 })
      )
    );

    renderUi(<MissingInvoicesTab canView canExport onViewOrder={vi.fn()} />);

    expect(await screen.findByText("Ngày không hợp lệ", {}, { timeout: 8000 })).toBeInTheDocument();
  }, 10_000);
});

describe("FailedInvoicesTab", () => {
  it("lists under Khách lẻ only the walk-in invoices that were tried and failed", async () => {
    // Arrange
    server.use(
      http.get(PENDING_URL, () => HttpResponse.json({ total: 0, items: [] })),
      http.get(MISSING_URL, () =>
        HttpResponse.json(list([order(), order({ orderId: 10550001, errorMessage: "400" })]))
      )
    );
    const onViewOrder = vi.fn();
    renderUi(
      <FailedInvoicesTab canView canUpdate canExport onViewOrder={onViewOrder} onEdit={vi.fn()} />
    );

    // Act
    fireEvent.click(await screen.findByText("Khách lẻ (1)"));
    const row = await findRow("10550001");
    fireEvent.click(within(row).getByLabelText("Xem đơn 10550001"));

    // Assert
    expect(within(row).getByText(/Bị từ chối khi xuất/)).toBeInTheDocument();
    expect(screen.queryByText("10564609")).toBeNull();
    expect(onViewOrder).toHaveBeenCalledWith(10550001);
  });
});

describe("buildMissingInvoicesWorkbook", () => {
  it("writes one line per order and the total", () => {
    const workbook = buildMissingInvoicesWorkbook(
      list([order(), order({ orderId: 2, orderTotal: 80000 })])
    );
    const sheet = workbook.worksheets[0];

    expect(sheet.getCell("A1").value).toContain("18/11/2026 - 17/12/2026");
    expect(sheet.getRow(4).getCell(2).value).toBe(10564609);
    expect(sheet.getRow(4).getCell(4).value).toBe("15:26 13/12/2026");
    expect(sheet.getRow(6).getCell(5).value).toBe(250000);
  });
});
