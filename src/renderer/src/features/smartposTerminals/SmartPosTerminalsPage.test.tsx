import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { describe, expect, it } from "vitest";
import SmartPosTerminalsPage from "./SmartPosTerminalsPage";
import { filterTerminals } from "./smartPosTerminals.utils";

const SPOS = "*/api/pos/vnpay/spos";
const terminal = (patch: Record<string, unknown> = {}) => ({
  terminalCode: "SPOS-Q3",
  terminalName: "SmartPOS Quầy 3",
  posShortName: "M3",
  merchantId: "NCC0145",
  terminalId: "SQ0003",
  supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: null,
  deviceKeyIssuedAt: "2026-12-03T03:20:00.000Z",
  ...patch
});
const debugTerminal = terminal({
  terminalCode: "SPOS-DEBUG-01",
  terminalName: "SmartPOS debug",
  posShortName: null,
  deviceKeyIssuedAt: null
});
const FULL = { access: true, list: true, create: true, update: true, configure: true };

const renderPage = (actions: Record<string, boolean> = FULL) => {
  usePermissionStore.setState({ assignments: [{ permissionKey: "smartpos_terminals", actions }] });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter initialEntries={["/smartpos-terminals"]}>
            <SmartPosTerminalsPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

const serveList = (rows: Record<string, unknown>[]) =>
  server.use(http.get(`${SPOS}/terminals`, () => HttpResponse.json(rows)));

const openActions = async (code: string) => {
  fireEvent.click(await screen.findByLabelText(`Thao tác ${code}`));
};

describe("SmartPosTerminalsPage", () => {
  it("lists terminals with full VNPay codes, one cell per line, and the device key state", async () => {
    serveList([terminal(), debugTerminal]);
    renderPage();
    expect(await screen.findByText("SPOS-DEBUG-01")).toBeTruthy();
    expect(screen.getByText("Chưa cấp")).toBeTruthy();
    expect(screen.getByText("Đã cấp")).toBeTruthy();
    expect(screen.getAllByText("NCC0145")).toHaveLength(2);
    expect(screen.getAllByText("SQ0003")).toHaveLength(2);
    const merchantHeader = screen.getAllByText("Merchant Code")[0].closest("th");
    expect(merchantHeader?.className).toContain("whitespace-nowrap");
    expect(screen.getAllByText("QR VNPay")).toHaveLength(2);
  });

  it("explains a 403 from the backend (not in the Administrator group)", async () => {
    server.use(http.get(`${SPOS}/terminals`, () => HttpResponse.json({}, { status: 403 })));
    renderPage();
    expect(await screen.findByText(/không có quyền quản lý SmartPOS/)).toBeTruthy();
  });

  it("hides create, edit and key actions without the matching permissions", async () => {
    serveList([terminal()]);
    renderPage({ access: true, list: true });
    expect(await screen.findByText("SPOS-Q3")).toBeTruthy();
    expect(screen.queryByText("Thêm SmartPOS")).toBeNull();
    expect(screen.queryByLabelText("Thao tác SPOS-Q3")).toBeNull();
  });

  it("creates a terminal with trimmed values and a null counter, then offers a device key", async () => {
    serveList([]);
    let body: Record<string, unknown> | null = null;
    let path = "";
    server.use(
      http.put(`${SPOS}/terminals/:code`, async ({ request, params }) => {
        body = (await request.json()) as Record<string, unknown>;
        path = String(params.code);
        return HttpResponse.json(debugTerminal);
      })
    );
    renderPage();
    fireEvent.click(await screen.findByText("Thêm SmartPOS"));
    fireEvent.change(screen.getByLabelText("Mã SmartPOS (NCC)"), {
      target: { value: " SPOS-DEBUG-01 " }
    });
    fireEvent.change(screen.getByLabelText("Tên máy"), { target: { value: "SmartPOS debug" } });
    fireEvent.change(screen.getByLabelText("Merchant Code (VNPay)"), {
      target: { value: "1234567" }
    });
    fireEvent.change(screen.getByLabelText("Terminal Code (VNPay)"), {
      target: { value: "7654321" }
    });
    fireEvent.click(screen.getByText("Lưu"));
    await waitFor(() => expect(path).toBe("SPOS-DEBUG-01"));
    expect(body).toEqual({
      terminalName: "SmartPOS debug",
      posShortName: null,
      merchantId: "1234567",
      terminalId: "7654321",
      supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
      isActive: true
    });
    expect((await screen.findAllByText("Cấp khóa thiết bị ngay?")).length).toBeGreaterThan(0);
  });

  it("asks before overwriting an existing code from the create drawer", async () => {
    serveList([terminal()]);
    renderPage();
    fireEvent.click(await screen.findByText("Thêm SmartPOS"));
    fireEvent.change(screen.getByLabelText("Mã SmartPOS (NCC)"), { target: { value: "SPOS-Q3" } });
    fireEvent.change(screen.getByLabelText("Tên máy"), { target: { value: "x" } });
    fireEvent.change(screen.getByLabelText("Merchant Code (VNPay)"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Terminal Code (VNPay)"), { target: { value: "2" } });
    fireEvent.click(screen.getByText("Lưu"));
    expect((await screen.findAllByText("Mã SmartPOS đã tồn tại")).length).toBeGreaterThan(0);
  });

  it("shows POS_ALREADY_MAPPED in plain words", async () => {
    serveList([terminal()]);
    server.use(
      http.put(`${SPOS}/terminals/:code`, () =>
        HttpResponse.json({ code: "POS_ALREADY_MAPPED", message: "x" }, { status: 409 })
      )
    );
    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Sửa"));
    fireEvent.click(await screen.findByText("Lưu"));
    expect(await screen.findByText(/Máy bán vé này đã gắn với một SmartPOS khác/)).toBeTruthy();
  });

  it("issues a first device key without retyping the code and shows it once", async () => {
    serveList([debugTerminal]);
    let issued = 0;
    server.use(
      http.post(`${SPOS}/terminals/:code/device-key`, () => {
        issued += 1;
        return HttpResponse.json({
          terminalCode: "SPOS-DEBUG-01",
          deviceKey: "q0Yx5mJ8tH3vKp2sLr9WbN7cF4dG6zA1eU8iO2wQyTo",
          issuedAt: "2026-12-03T05:00:00.000Z"
        });
      })
    );
    renderPage();
    await openActions("SPOS-DEBUG-01");
    fireEvent.click(await screen.findByText("Cấp khóa thiết bị"));
    fireEvent.click(await screen.findByRole("button", { name: /Cấp khóa/ }));
    const keyInput = (await screen.findByLabelText("Khóa thiết bị")) as HTMLInputElement;
    expect(keyInput.value).toBe("q0Yx5mJ8tH3vKp2sLr9WbN7cF4dG6zA1eU8iO2wQyTo");
    expect(issued).toBe(1);
    fireEvent.click(screen.getByText("Tôi đã lưu khóa — Đóng"));
    await waitFor(() => expect(screen.queryByLabelText("Khóa thiết bị")).toBeNull());
  });

  it("requires the terminal code to be retyped before a reissue", async () => {
    serveList([terminal()]);
    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Cấp lại khóa"));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", {
      name: /Cấp lại khóa/
    }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(true);
    fireEvent.change(within(dialog).getByLabelText("Xác nhận mã máy"), {
      target: { value: "SPOS-Q3" }
    });
    expect(confirm.disabled).toBe(false);
  });

  it("does not show a key when the issue outcome is unknown (server error)", async () => {
    serveList([debugTerminal]);
    server.use(
      http.post(`${SPOS}/terminals/:code/device-key`, () => HttpResponse.json({}, { status: 500 }))
    );
    renderPage();
    await openActions("SPOS-DEBUG-01");
    fireEvent.click(await screen.findByText("Cấp khóa thiết bị"));
    fireEvent.click(await screen.findByRole("button", { name: /Cấp khóa/ }));
    expect(await screen.findByText(/Không rõ khóa mới đã được cấp hay chưa/)).toBeTruthy();
    expect(screen.queryByLabelText("Khóa thiết bị")).toBeNull();
  });

  it("keeps the reissue dialog open until the one-time device key is displayed", async () => {
    serveList([terminal()]);
    let finishRequest!: () => void;
    const pending = new Promise<void>((resolve) => {
      finishRequest = resolve;
    });
    let requests = 0;
    server.use(
      http.post(`${SPOS}/terminals/:code/device-key`, async () => {
        requests += 1;
        await pending;
        return HttpResponse.json({
          terminalCode: "SPOS-Q3",
          deviceKey: "test-device-key",
          issuedAt: "2026-12-03T05:00:00.000Z"
        });
      })
    );

    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Cấp lại khóa"));
    const dialog = await screen.findByRole("dialog");
    const cancel = within(dialog).getByRole("button", { name: /^(cancel|hủy)$/i });
    expect(cancel).toBeEnabled();
    expect(within(dialog).getByRole("button", { name: /^(close|đóng)$/i })).toBeEnabled();
    fireEvent.change(within(dialog).getByLabelText("Xác nhận mã máy"), {
      target: { value: "SPOS-Q3" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: "Cấp lại khóa" }));

    try {
      await waitFor(() => expect(requests).toBe(1));
      expect(cancel).toBeDisabled();
      fireEvent.keyDown(dialog, { key: "Escape", code: "Escape", keyCode: 27 });
      expect(screen.getByRole("dialog")).toBe(dialog);
      expect(within(dialog).queryByRole("button", { name: /^(close|đóng)$/i })).toBeNull();
    } finally {
      finishRequest();
    }

    expect(await screen.findByLabelText("Khóa thiết bị")).toHaveValue("test-device-key");
    fireEvent.click(screen.getByText("Tôi đã lưu khóa — Đóng"));
    await waitFor(() => expect(screen.queryByLabelText("Khóa thiết bị")).toBeNull());
  });
});

describe("filterTerminals", () => {
  const rows = [
    terminal(),
    debugTerminal,
    terminal({ terminalCode: "SPOS-OFF", isActive: false })
  ] as never[];

  it("filters by group and searches code, name and counter", () => {
    expect(filterTerminals(rows, "unassigned", "")).toHaveLength(1);
    expect(filterTerminals(rows, "noKey", "")).toHaveLength(1);
    expect(filterTerminals(rows, "inactive", "")).toHaveLength(1);
    expect(filterTerminals(rows, "all", "m3")).toHaveLength(2);
    expect(filterTerminals(rows, "all", "debug")).toHaveLength(1);
  });
});
