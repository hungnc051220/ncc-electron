import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import { InvoiceStatus, type InvoiceProps } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findBuyerProblems, isInvoiceEditable } from "../invoiceRequest.utils";
import PendingInvoicesTable from "./PendingInvoicesTable";

const TEST_API = "http://invoice.test";
const PENDING_URL = `${TEST_API}/api/pos/invoices/pending`;

const invoice = (override: Partial<InvoiceProps>): InvoiceProps =>
  ({
    id: 58,
    orderId: 10207315,
    invoiceType: "business",
    partyA: "Công ty ABC",
    taxCode: "0107003437",
    address: "123 Nguyễn Huệ, Quận 1",
    email: "ketoan@abc.vn",
    status: InvoiceStatus.FAILED,
    issueMode: "now",
    errorMessage: null,
    createdAt: "2026-12-14T09:50:00.000Z",
    order: {
      id: 10207315,
      orderTotal: 85000,
      createdOnUtc: "2026-12-14T16:51:00+07:00",
      paidDateUtc: "2026-12-14T23:51:00+07:00"
    },
    ...override
  }) as InvoiceProps;

const renderTable = (props: Partial<Parameters<typeof PendingInvoicesTable>[0]> = {}) => {
  const handlers = { onViewOrder: vi.fn(), onEdit: vi.fn() };
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <PendingInvoicesTable canView canUpdate {...handlers} {...props} />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return handlers;
};

const findRow = async (text: string) => {
  const cell = await screen.findByText(text);
  const row = cell.closest("tr");
  if (!row) throw new Error(`Không tìm thấy dòng ${text}`);
  return row;
};

const issueButton = (row: HTMLElement) => {
  const button = within(row).getByText("Xuất lại").closest("button");
  if (!button) throw new Error("Không tìm thấy nút Xuất lại");
  return button;
};

describe("findBuyerProblems", () => {
  it("accepts complete business details", () => {
    expect(findBuyerProblems(invoice({}))).toEqual([]);
  });

  it("lists every missing field of a business buyer", () => {
    const actual = findBuyerProblems(invoice({ partyA: " ", taxCode: "", address: "", email: "" }));

    expect(actual).toEqual(["Thiếu tên đơn vị, mã số thuế, địa chỉ, email nhận hóa đơn"]);
  });

  it("only needs name and email for an individual, and checks a given tax code", () => {
    const individual = invoice({ invoiceType: "personal", taxCode: "", address: "" });

    expect(findBuyerProblems(individual)).toEqual([]);
    expect(findBuyerProblems({ ...individual, taxCode: "12345" })).toEqual([
      "mã số thuế cá nhân phải gồm 10 hoặc 12 chữ số"
    ]);
  });

  it("accepts the 10-3 tax code of a branch", () => {
    expect(findBuyerProblems(invoice({ taxCode: "0100109106-501" }))).toEqual([]);
  });
});

describe("isInvoiceEditable", () => {
  it("only lets a failed automatic request be edited; the manual flow stays editable", () => {
    expect(isInvoiceEditable(invoice({ status: InvoiceStatus.FAILED }))).toBe(true);
    expect(isInvoiceEditable(invoice({ status: InvoiceStatus.PROCESSING }))).toBe(false);
    expect(isInvoiceEditable(invoice({ status: InvoiceStatus.COMPLETED }))).toBe(false);
    expect(isInvoiceEditable(invoice({ status: InvoiceStatus.NEW, issueMode: null }))).toBe(true);
  });
});

describe("PendingInvoicesTable", () => {
  beforeEach(async () => {
    await initApi(TEST_API);
  });

  it("shows Viettel's rejection and issues the request again after confirmation", async () => {
    // Arrange
    const issued: number[] = [];
    let items = [
      invoice({
        errorMessage: "INVOICE_VALID_INPUT_INVALID_BUYER_TAX_CODE"
      })
    ];
    server.use(
      http.get(PENDING_URL, () => HttpResponse.json({ total: items.length, items })),
      http.post(`${TEST_API}/api/pos/invoices/:id/issue`, ({ params }) => {
        issued.push(Number(params.id));
        items = [];
        return HttpResponse.json({ ...invoice({}), status: InvoiceStatus.PROCESSING });
      })
    );
    renderTable();
    const row = await findRow("10207315");

    // Act
    expect(within(row).getByText("INVOICE_VALID_INPUT_INVALID_BUYER_TAX_CODE")).toBeInTheDocument();
    expect(within(row).getByText("16:51 14/12/2026")).toBeInTheDocument();
    fireEvent.click(issueButton(row));
    const confirm = await screen.findByRole("dialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Xuất lại" }));

    // Assert
    await waitFor(() => expect(issued).toEqual([58]));
    expect(
      await screen.findByText("Đã gửi xuất hóa đơn. Kết quả có sau khoảng 1 phút.")
    ).toBeInTheDocument();
    expect(await screen.findByText("Không có hóa đơn nào bị lỗi")).toBeInTheDocument();
  });

  it("keeps Xuất lại disabled and says what is missing while details are incomplete", async () => {
    // Arrange
    server.use(
      http.get(PENDING_URL, () =>
        HttpResponse.json({ total: 1, items: [invoice({ taxCode: "", address: "" })] })
      )
    );

    // Act
    renderTable();
    const row = await findRow("10207315");

    // Assert
    expect(within(row).getByText("Thiếu mã số thuế, địa chỉ")).toBeInTheDocument();
    expect(issueButton(row)).toBeDisabled();
  });

  it("says when a request was never issued", async () => {
    server.use(
      http.get(PENDING_URL, () =>
        HttpResponse.json({ total: 1, items: [invoice({ status: InvoiceStatus.NEW })] })
      )
    );

    renderTable();
    const row = await findRow("10207315");

    expect(within(row).getByText("Chưa được xuất, hãy bấm Xuất lại")).toBeInTheDocument();
    expect(issueButton(row)).toBeEnabled();
  });

  it("shows the backend message when issuing is refused", async () => {
    // Arrange
    server.use(
      http.get(PENDING_URL, () => HttpResponse.json({ total: 1, items: [invoice({})] })),
      http.post(`${TEST_API}/api/pos/invoices/:id/issue`, () =>
        HttpResponse.json(
          { statusCode: 409, message: "Hóa đơn của đơn hàng này đang được xuất, vui lòng chờ" },
          { status: 409 }
        )
      )
    );
    renderTable();
    const row = await findRow("10207315");

    // Act
    fireEvent.click(issueButton(row));
    const confirm = await screen.findByRole("dialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Xuất lại" }));

    // Assert
    expect(
      await screen.findByText("Hóa đơn của đơn hàng này đang được xuất, vui lòng chờ")
    ).toBeInTheDocument();
  });

  it("hands the request to the edit dialog", async () => {
    // Arrange
    server.use(http.get(PENDING_URL, () => HttpResponse.json({ total: 1, items: [invoice({})] })));
    const { onEdit } = renderTable();
    const row = await findRow("10207315");

    // Act
    fireEvent.click(within(row).getByLabelText("Sửa hóa đơn đơn 10207315"));

    // Assert
    expect(onEdit).toHaveBeenCalledWith(expect.objectContaining({ id: 58 }));
  });

  it("hides edit and issue without update permission", async () => {
    // Arrange
    server.use(http.get(PENDING_URL, () => HttpResponse.json({ total: 1, items: [invoice({})] })));

    // Act
    renderTable({ canUpdate: false });
    const row = await findRow("10207315");

    // Assert
    expect(within(row).queryByLabelText("Sửa hóa đơn đơn 10207315")).toBeNull();
    expect(within(row).queryByText("Xuất lại")).toBeNull();
  });
});
