import { initApi } from "@renderer/api/client";
import type { InvoiceRequestDto } from "@renderer/api/invoice.api";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { findTaxCodeProblem } from "../invoiceRequest.utils";
import InvoiceRequestDialog from "./InvoiceRequestDialog";

const TEST_API = "http://invoice-request.test";

const setup = (
  options: {
    customerId?: number;
    latestBuyer?: unknown;
    initialRequest?: InvoiceRequestDto;
  } = {}
) => {
  const latestBuyerCalls: string[] = [];
  server.use(
    http.get(`${TEST_API}/api/pos/invoices/latest-buyer`, ({ request }) => {
      latestBuyerCalls.push(new URL(request.url).searchParams.get("customerId") ?? "");
      return options.latestBuyer
        ? HttpResponse.json(options.latestBuyer)
        : new HttpResponse(null, { status: 200 });
    })
  );
  const onConfirm = vi.fn();
  const onCancel = vi.fn();
  const { unmount } = render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <InvoiceRequestDialog
            open
            customerId={options.customerId}
            initialRequest={options.initialRequest}
            onCancel={onCancel}
            onConfirm={onConfirm}
          />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { latestBuyerCalls, onConfirm, onCancel, unmount };
};

const save = () => fireEvent.click(screen.getByRole("button", { name: "Lưu thông tin" }));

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

  it("has no Xuất sau and blocks saving until the business details are valid", async () => {
    const { onConfirm } = setup();

    expect(screen.queryByText("Xuất sau")).toBeNull();
    type("Mã số thuế", "1234567890");
    save();

    expect(await screen.findByText("Vui lòng nhập tên đơn vị")).toBeInTheDocument();
    expect(
      await screen.findByText("Mã số thuế không đúng, vui lòng kiểm tra lại từng số")
    ).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập địa chỉ đơn vị")).toBeInTheDocument();
    expect(screen.getByText("Vui lòng nhập email nhận hóa đơn")).toBeInTheDocument();
    expect(onConfirm).not.toHaveBeenCalled();
  });

  it("returns complete details to send with the order", async () => {
    const { onConfirm } = setup();

    type("Tên đơn vị", "Công ty ABC");
    type("Mã số thuế", "0107 003 437");
    type("Địa chỉ", "123 Nguyễn Huệ");
    type("Email nhận hóa đơn", "ketoan@abc.vn");
    save();

    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm).toHaveBeenCalledWith({
      issueMode: "now",
      invoiceType: "business",
      partyA: "Công ty ABC",
      taxCode: "0107003437",
      address: "123 Nguyễn Huệ",
      email: "ketoan@abc.vn"
    });
  });

  it("requires only name and email from an individual", async () => {
    const { onConfirm } = setup();

    fireEvent.click(screen.getByLabelText("Cá nhân"));
    await screen.findByLabelText("Họ tên người mua");
    type("Họ tên người mua", "Nguyễn Văn A");
    save();
    expect(await screen.findByText("Vui lòng nhập email nhận hóa đơn")).toBeInTheDocument();

    type("Email nhận hóa đơn", "a@abc.vn");
    save();
    await waitFor(() => expect(onConfirm).toHaveBeenCalledTimes(1));
    expect(onConfirm.mock.calls[0][0]).toMatchObject({
      invoiceType: "personal",
      partyA: "Nguyễn Văn A",
      email: "a@abc.vn"
    });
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

  it("reopens with the details already typed for this sale, not the customer's latest buyer", () => {
    const { latestBuyerCalls } = setup({
      customerId: 512,
      initialRequest: {
        issueMode: "now",
        invoiceType: "personal",
        partyA: "Nguyễn Văn A",
        email: "a@abc.vn"
      }
    });

    expect(screen.getByLabelText("Họ tên người mua")).toHaveValue("Nguyễn Văn A");
    expect(latestBuyerCalls).toEqual([]);
  });

  it("cancels with Không lấy hóa đơn", () => {
    const { onCancel, onConfirm } = setup();

    fireEvent.click(screen.getByRole("button", { name: "Không lấy hóa đơn" }));

    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onConfirm).not.toHaveBeenCalled();
  });
});

describe("InvoiceRequestDialog on the customer screen", () => {
  const sendQrOpen = vi.fn();
  const sendQrClose = vi.fn();

  beforeEach(async () => {
    await initApi(TEST_API);
    sendQrOpen.mockReset();
    sendQrClose.mockReset();
    vi.stubGlobal("api", { ...window.api, sendQrOpen, sendQrClose });
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  const lastShown = () => sendQrOpen.mock.lastCall?.[0];

  it("shows what the cashier types, as it will be sent, without the note for the accountant", async () => {
    setup();

    type("Tên đơn vị", "  Công ty ABC ");
    type("Mã số thuế", "0107 003 437");
    type("Email nhận hóa đơn", "ketoan@abc.vn");
    type("Ghi chú cho kế toán", "khách quen");

    await waitFor(() =>
      expect(lastShown()).toEqual({
        kind: "invoice",
        invoiceType: "business",
        partyA: "Công ty ABC",
        taxCode: "0107003437",
        email: "ketoan@abc.vn"
      })
    );
    expect(JSON.stringify(sendQrOpen.mock.calls)).not.toContain("khách quen");
  });

  it("shows only an individual's fields after switching to Cá nhân", async () => {
    setup();
    type("Địa chỉ", "123 Nguyễn Huệ");
    fireEvent.click(screen.getByLabelText("Cá nhân"));
    await screen.findByLabelText("Họ tên người mua");
    type("Họ tên người mua", "Nguyễn Văn A");

    await waitFor(() =>
      expect(lastShown()).toMatchObject({ invoiceType: "personal", partyA: "Nguyễn Văn A" })
    );
    expect(lastShown().address).toBeUndefined();
  });

  it("gives the customer screen back when the form closes", async () => {
    const { unmount } = setup();
    await waitFor(() => expect(sendQrOpen).toHaveBeenCalled());
    expect(sendQrClose).not.toHaveBeenCalled();

    unmount();

    expect(sendQrClose).toHaveBeenCalledTimes(1);
  });
});
