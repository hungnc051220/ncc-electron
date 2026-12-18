import { usePermissionStore } from "@renderer/store/permission.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { server } from "@renderer/test/msw/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it } from "vitest";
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
  ...patch
});
const debugTerminal = terminal({
  terminalCode: "SPOS-DEBUG-01",
  terminalName: "SmartPOS debug",
  posShortName: null
});
const FULL = { access: true, list: true, create: true, update: true };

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

const siteConfig = (patch: Record<string, unknown> = {}) => ({
  providerReady: true,
  available: false,
  posShortName: "SPOSQA",
  terminal: null,
  unavailableReason: "POS_NOT_MAPPED",
  pollIntervalSeconds: 3,
  serverTime: "2026-12-04T08:00:00.000Z",
  ...patch
});
const servePosConfig = (config: Record<string, unknown>) =>
  server.use(http.get(`${SPOS}/pos-config`, () => HttpResponse.json(config)));

const COUNTERS = [
  { posShortName: "M1", posName: "Quầy 1", terminalCode: "SPOS-01" },
  { posShortName: "M2", posName: "Quầy 2", terminalCode: "SPOS-01" },
  { posShortName: "M3", posName: "Quầy 3", terminalCode: "SPOS-Q3" },
  { posShortName: "M4", posName: "Quầy 4", terminalCode: null }
];
const serveCounters = (rows: Record<string, unknown>[] = COUNTERS) =>
  server.use(http.get(`${SPOS}/terminals/counters`, () => HttpResponse.json(rows)));

/** Mở ô chọn nhiều quầy của drawer, tìm theo mã rồi bấm vào quầy (nhãn đầy đủ của lựa chọn). */
const addCounter = async (code: string, label: string) => {
  const input = within(await screen.findByTestId("smartpos-counters-select")).getByRole("combobox");
  fireEvent.mouseDown(input);
  fireEvent.change(input, { target: { value: code } });
  fireEvent.click(await screen.findByTitle(label));
};

const openActions = async (code: string) => {
  fireEvent.click(await screen.findByLabelText(`Thao tác ${code}`));
};

describe("SmartPosTerminalsPage", () => {
  beforeEach(() => {
    useSettingPosStore.setState({ posName: "Quầy QA", posShortName: "SPOSQA" });
    servePosConfig(siteConfig());
    serveCounters();
  });

  it("warns at the top when the whole cinema cannot pay by SmartPOS, silent when ready", async () => {
    serveList([terminal()]);
    servePosConfig(
      siteConfig({ providerReady: false, unavailableReason: "PROVIDER_NOT_CONFIGURED" })
    );
    const { unmount } = renderPage();
    expect(await screen.findByText("Chưa cấu hình kết nối VNPay")).toBeTruthy();
    unmount();

    servePosConfig(siteConfig());
    renderPage();
    expect(await screen.findByText("SPOS-Q3")).toBeTruthy();
    await waitFor(() => expect(screen.queryByTestId("smartpos-site-warning")).toBeNull());
  });

  it("offers the counter code of this computer in the edit drawer (one click, then saved)", async () => {
    serveList([debugTerminal]);
    let body: Record<string, unknown> = {};
    server.use(
      http.put(`${SPOS}/terminals/:code`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json({ ...debugTerminal, posShortNames: ["SPOSQA"] });
      })
    );
    renderPage();
    await openActions("SPOS-DEBUG-01");
    fireEvent.click(await screen.findByText("Sửa"));
    expect(await screen.findByText(/Chọn hoặc gõ Mã máy POS trong Cài đặt/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Thêm quầy của máy này: SPOSQA" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Thêm quầy của máy này/ })).toBeNull()
    );
    fireEvent.click(screen.getByText("Lưu"));
    await waitFor(() => expect(body.posShortNames).toEqual(["SPOSQA"]));
    expect(body).not.toHaveProperty("moveFromOtherTerminals");
  }, 15_000);

  it("lists terminals with full VNPay codes, one cell per line", async () => {
    serveList([terminal(), debugTerminal]);
    renderPage();
    expect(await screen.findByText("SPOS-DEBUG-01")).toBeTruthy();
    expect(screen.getAllByText("NCC0145")).toHaveLength(2);
    expect(screen.getAllByText("SQ0003")).toHaveLength(2);
    const merchantHeader = screen.getAllByText("Merchant Code")[0].closest("th");
    expect(merchantHeader?.className).toContain("whitespace-nowrap");
    expect(screen.getAllByText("QR VNPay")).toHaveLength(2);
  });

  it("has no device key column, filter or action any more (Server-to-Server: no NCC app on the SmartPOS)", async () => {
    serveList([terminal(), debugTerminal]);
    renderPage();
    expect(await screen.findByText("SPOS-Q3")).toBeTruthy();
    expect(screen.queryByText("Khóa thiết bị")).toBeNull();
    expect(screen.queryByText("Chưa cấp khóa")).toBeNull();
    await openActions("SPOS-Q3");
    expect(await screen.findByText("Sửa")).toBeTruthy();
    expect(screen.queryByText(/Cấp (lại )?khóa/)).toBeNull();
  });

  it("explains a 403 from the backend (not in the Administrator group)", async () => {
    server.use(http.get(`${SPOS}/terminals`, () => HttpResponse.json({}, { status: 403 })));
    renderPage();
    expect(await screen.findByText(/không có quyền quản lý SmartPOS/)).toBeTruthy();
  });

  it("hides create and edit actions without the matching permissions", async () => {
    serveList([terminal()]);
    renderPage({ access: true, list: true });
    expect(await screen.findByText("SPOS-Q3")).toBeTruthy();
    expect(screen.queryByText("Thêm SmartPOS")).toBeNull();
    expect(screen.queryByLabelText("Thao tác SPOS-Q3")).toBeNull();
  });

  it("creates a terminal with trimmed values and a null counter, without any follow-up step", async () => {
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
      posShortNames: [],
      merchantId: "1234567",
      terminalId: "7654321",
      supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
      isActive: true
    });
    expect(screen.queryByText("Cấp khóa thiết bị ngay?")).toBeNull();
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
    expect(await screen.findByText(/Có quầy vừa được gán cho SmartPOS khác/)).toBeTruthy();
  });

  it("shows the counters sharing a SmartPOS, its state and the counter paying on it", async () => {
    serveList([
      terminal({
        terminalCode: "SPOS-01",
        terminalName: "SmartPOS 01",
        posShortName: null,
        posShortNames: ["M1", "M2", "M3"],
        status: "BUSY",
        busyPosShortName: "M2",
        busyPosName: "Quầy 2",
        busyOrderId: 77
      }),
      terminal({ terminalCode: "SPOS-02", posShortNames: ["M4"], status: "READY" }),
      terminal({ terminalCode: "SPOS-OFF", posShortNames: [], isActive: false, status: "INACTIVE" })
    ]);
    renderPage();
    const counters = await screen.findByTestId("smartpos-counters-SPOS-01");
    expect(counters.textContent).toContain("M1, M2, M3");
    expect(counters.textContent).toContain("3 quầy dùng chung");
    const busy = screen.getByTestId("smartpos-state-SPOS-01");
    expect(busy.textContent).toContain("Đang thanh toán");
    expect(busy.textContent).toContain("Quầy đang dùng: Quầy 2");
    expect(screen.getByTestId("smartpos-state-SPOS-02").textContent).toBe("Sẵn sàng");
    expect(screen.getByTestId("smartpos-state-SPOS-OFF").textContent).toBe("Không hoạt động");
  });

  it("keeps an older backend readable (one counter, no state field)", async () => {
    serveList([terminal()]);
    server.use(
      http.get(`${SPOS}/terminals/counters`, () => HttpResponse.json({}, { status: 404 }))
    );
    renderPage();
    expect((await screen.findByTestId("smartpos-counters-SPOS-Q3")).textContent).toContain("M3");
    expect(screen.getByTestId("smartpos-state-SPOS-Q3").textContent).toBe("Sẵn sàng");
  });

  it("adds a counter of another SmartPOS only after the administrator confirms the move", async () => {
    serveList([terminal({ posShortNames: ["M3"] })]);
    const bodies: Record<string, unknown>[] = [];
    server.use(
      http.put(`${SPOS}/terminals/:code`, async ({ request }) => {
        bodies.push((await request.json()) as Record<string, unknown>);
        return HttpResponse.json(terminal({ posShortNames: ["M1", "M3", "M4"] }));
      })
    );
    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Sửa"));
    await addCounter("M4", "Quầy 4 (M4)");
    await addCounter("M1", "Quầy 1 (M1) · đang dùng SPOS-01");
    expect((await screen.findByTestId("smartpos-counter-elsewhere")).textContent).toContain(
      "M1 đang dùng SPOS-01"
    );
    expect(screen.getByText("Quầy sử dụng máy (3 quầy dùng chung)")).toBeTruthy();
    fireEvent.click(screen.getByText("Lưu"));
    const confirm = await screen.findByTestId("smartpos-move-confirm");
    expect(confirm.textContent).toContain("Quầy 1 (M1): đang dùng SPOS-01");
    expect(bodies).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Chuyển quầy" }));
    await waitFor(() => expect(bodies).toHaveLength(1));
    expect(bodies[0]).toMatchObject({
      posShortNames: ["M3", "M4", "M1"],
      moveFromOtherTerminals: true
    });
  }, 15_000);

  it("explains in the drawer what cannot change while the SmartPOS takes a payment", async () => {
    serveList([
      terminal({
        posShortNames: ["M3", "M5"],
        status: "BUSY",
        busyPosShortName: "M5",
        busyPosName: null
      })
    ]);
    server.use(
      http.put(`${SPOS}/terminals/:code`, () =>
        HttpResponse.json(
          {
            code: "TERMINAL_BUSY",
            message:
              "quầy M5 đang thanh toán trên máy này, chưa thể bỏ quầy khỏi máy. Thử lại khi giao dịch kết thúc"
          },
          { status: 409 }
        )
      )
    );
    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Sửa"));
    expect((await screen.findByTestId("smartpos-busy-info")).textContent).toContain(
      "Máy đang thanh toán tại M5"
    );
    fireEvent.click(screen.getByText("Lưu"));
    expect(await screen.findByText(/chưa thể bỏ quầy khỏi máy/)).toBeTruthy();
  });

  it("turns a shared SmartPOS off with its whole counter list", async () => {
    serveList([terminal({ posShortName: null, posShortNames: ["M1", "M3"] })]);
    let body: Record<string, unknown> = {};
    server.use(
      http.put(`${SPOS}/terminals/:code`, async ({ request }) => {
        body = (await request.json()) as Record<string, unknown>;
        return HttpResponse.json(terminal({ isActive: false }));
      })
    );
    renderPage();
    await openActions("SPOS-Q3");
    fireEvent.click(await screen.findByText("Tắt"));
    fireEvent.click(await screen.findByRole("button", { name: "Tắt" }));
    await waitFor(() =>
      expect(body).toMatchObject({ posShortNames: ["M1", "M3"], isActive: false })
    );
    expect(body).not.toHaveProperty("posShortName");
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
    expect(
      filterTerminals(
        [terminal({ posShortName: null, posShortNames: ["M7", "M8"] })] as never[],
        "all",
        "m8"
      )
    ).toHaveLength(1);
    expect(filterTerminals(rows, "inactive", "")).toHaveLength(1);
    expect(filterTerminals(rows, "all", "m3")).toHaveLength(2);
    expect(filterTerminals(rows, "all", "debug")).toHaveLength(1);
  });
});
