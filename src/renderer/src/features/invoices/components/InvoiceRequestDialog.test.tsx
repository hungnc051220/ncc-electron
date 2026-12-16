import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { findTaxCodeProblem } from "../invoiceRequest.utils";
import InvoiceRequestDialog from "./InvoiceRequestDialog";

const TEST_API = "http://invoice-request.test";
const ORDER_ID = 10207348;

const setup = (options: { customerId?: number | null; latestBuyer?: unknown } = {}) => {
  const created: Record<string, unknown>[] = [];
  const latestBuyerCalls: string[] = [];
  server.use(
    http.get(`${TEST_API}/api/pos/order/${ORDER_ID}`, () =>
      HttpResponse.json({ order: { id: ORDER_ID, customerId: options.customerId ?? null } })
    ),
    http.get(`${TEST_API}/api/pos/invoices/latest-buyer`, ({ request }) => {
      latestBuyerCalls.push(new URL(request.url).searchParams.get("customerId") ?? "");
      return options.latestBuyer
        ? HttpResponse.json(options.latestBuyer)
        : new HttpResponse(null, { status: 200 });
    }),
    http.post(`${TEST_API}/api/pos/invoices`, async ({ request }) => {
      created.push((await request.json()) as Record<string, unknown>);
      return HttpResponse.json({ id: 60 });
    })
  );
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <InvoiceRequestDialog open onOpenChange={onOpenChange} orderId={ORDER_ID} />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { created, latestBuyerCalls, onOpenChange };
};

const type = (label: string, value: string) =>
  fireEvent.change(screen.getByLabelText(label), { target: { value } });

describe("findTaxCodeProblem", () => {
  it.each([
    ["business", "0107003437", null],
    ["business", "0107 003 437", null],
    ["business", "0100109106-501", null],
    ["business", "", null],
    ["business", "1234567890", "Mã số thuế không đúng, vui lòng kiểm tra lại từng số"],
    ["business", "12345", "Mã số thuế đơn vị phải gồm 10 chữ số hoặc dạng 10-3 chữ số"],
    ["personal", "079123456789", null]
  ] as const)("checks %s %s", (invoiceType, taxCode, expected) => {
    expect(findTaxCodeProblem({ invoiceType, taxCode })).toBe(expected);
  });
});

describe("InvoiceRequestDialog", () => {
  beforeEach(async () => {
    await initApi(TEST_API);
  });

  it("blocks Xuất ngay until the required business details are valid", async () => {
    const { created } = setup();

    type("Mã số thuế", "1234567890");
    fireEvent.click(screen.getByRole("button", { name: "Xuất hóa đơn" }));

    expect(await screen.findByText("Vui lòng nhập tên đơn vị")).toBeInTheDocument();
    expect(
      await screen.findByText("Mã số thuế không đúng, vui lòng kiểm tra lại từng số")
    ).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập địa chỉ đơn vị")).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập email nhận hóa đơn")).toBeInTheDocument();
    expect(created).toEqual([]);
  });

  it("issues now with complete details", async () => {
    const { created, onOpenChange } = setup();

    type("Tên đơn vị", "Công ty ABC");
    type("Mã số thuế", "0107 003 437");
    type("Địa chỉ", "123 Nguyễn Huệ");
    type("Email nhận hóa đơn", "ketoan@abc.vn");
    fireEvent.click(screen.getByRole("button", { name: "Xuất hóa đơn" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(created).toEqual([
      {
        orderId: ORDER_ID,
        issueMode: "now",
        invoiceType: "business",
        partyA: "Công ty ABC",
        taxCode: "0107003437",
        address: "123 Nguyễn Huệ",
        email: "ketoan@abc.vn"
      }
    ]);
  });

  it("saves a partial request for accounting with Xuất sau", async () => {
    const { created, onOpenChange } = setup();

    fireEvent.click(screen.getByLabelText("Xuất sau"));
    type("Tên đơn vị", "Công ty ABC");
    fireEvent.click(await screen.findByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(created).toEqual([
      {
        orderId: ORDER_ID,
        issueMode: "later",
        invoiceType: "business",
        partyA: "Công ty ABC"
      }
    ]);
  });

  it("prefills a member's latest buyer and clears the company when switching to Cá nhân", async () => {
    const { latestBuyerCalls } = setup({
      customerId: 512,
      latestBuyer: {
        invoiceType: "business",
        partyA: "Công ty ABC",
        taxCode: "0107003437",
        address: "123 Nguyễn Huệ",
        email: "ketoan@abc.vn"
      }
    });

    await waitFor(() => expect(screen.getByLabelText("Tên đơn vị")).toHaveValue("Công ty ABC"));
    expect(latestBuyerCalls).toEqual(["512"]);

    fireEvent.click(screen.getByLabelText("Cá nhân"));

    expect(await screen.findByLabelText("Họ tên người mua")).toHaveValue("");
    expect(screen.getByLabelText("Mã số thuế")).toHaveValue("");
    expect(screen.getByLabelText("Email nhận hóa đơn")).toHaveValue("ketoan@abc.vn");
  });

  it("never asks for the latest buyer of a walk-in order", async () => {
    const { latestBuyerCalls } = setup({ customerId: null });

    await waitFor(() =>
      expect(queryClient.getQueryData(["order", ORDER_ID])).toMatchObject({
        order: { customerId: null }
      })
    );
    expect(latestBuyerCalls).toEqual([]);
  });

  it("warns before closing without a request", async () => {
    const { onOpenChange } = setup();

    fireEvent.click(screen.getByRole("button", { name: "Đóng" }));
    expect(
      await screen.findByText("Đơn này chưa có hóa đơn", { selector: ".ant-modal-confirm-title" })
    ).toBeInTheDocument();
    expect(onOpenChange).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole("button", { name: "Vẫn đóng" }));
    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
  });
});
