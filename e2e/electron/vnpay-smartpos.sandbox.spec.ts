/* eslint-disable no-empty-pattern */
/**
 * VNPay SmartPOS — chế độ THỬ TAY trên ứng dụng Electron thật (bản build `out/`), chỉ cho máy dev.
 *
 * Dùng chung backend giả và Socket.IO giả của E2E (`vnpay-smartpos.mock.ts`): mọi request của renderer bị
 * `page.route` chặn trong tiến trình Playwright, không mở cổng mạng, không gọi VNPay, không ghi DB nào,
 * máy in là máy in giả. Một cửa sổ "Bảng thử SmartPOS" (do tiến trình test tạo, không nằm trong code app)
 * cho người thử đóng vai máy SmartPOS / VNPay: khách quét, thành công, thất bại, hủy, mất mạng...
 *
 * Chạy: `npm run build`, rồi (Git Bash)
 *   SMARTPOS_SANDBOX=1 [SMARTPOS_SANDBOX_WIDTH=1024] env -u ELECTRON_RUN_AS_NODE \
 *     npx playwright test e2e/electron/vnpay-smartpos.sandbox.spec.ts --workers=1
 * Đóng app (hoặc bấm "Thoát" trên bảng) để kết thúc.
 */
import { _electron as electron, expect, test, type Page } from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  availableConfig,
  buildStatus,
  createMockState,
  FakeSocketIo,
  installMockBackend,
  MOCK_BASE,
  permissions,
  POS,
  SCREENING_ID,
  type PaymentState
} from "./vnpay-smartpos.mock";

test.skip(process.env.SMARTPOS_SANDBOX !== "1", "Đặt SMARTPOS_SANDBOX=1 để mở chế độ thử tay");
test.setTimeout(0);

const WIDTH = Number(process.env.SMARTPOS_SANDBOX_WIDTH || 1366);
const HEIGHT = 768;
const FAKE_PRINTER = "MAY-IN-GIA-SMARTPOS";
const SPOS = "/api/pos/vnpay/spos";

const configs: Record<string, unknown> = {
  ready: availableConfig(),
  qr: availableConfig(["VNPAY_QRCODE"]),
  card: availableConfig(["VNPAY_SPOS_CARD"]),
  notMapped: {
    ...availableConfig(),
    available: false,
    terminal: null,
    unavailableReason: "POS_NOT_MAPPED"
  },
  notConfigured: {
    ...availableConfig(),
    providerReady: false,
    available: false,
    unavailableReason: "PROVIDER_NOT_CONFIGURED"
  },
  terminalDisabled: {
    ...availableConfig(),
    available: false,
    terminal: { ...availableConfig().terminal, enabled: false },
    unavailableReason: "TERMINAL_DISABLED"
  },
  disabled: {
    ...availableConfig(),
    featureEnabled: false,
    available: false,
    terminal: null,
    unavailableReason: "FEATURE_DISABLED"
  },
  legacy: null
};

const sendErrors: Record<string, { status: number; code: string; details?: unknown } | null> = {
  none: null,
  busy: { status: 409, code: "TERMINAL_BUSY", details: { orderId: 412300 } },
  otherTerminal: { status: 409, code: "ORDER_ASSIGNED_TO_OTHER_TERMINAL" },
  otherStaff: { status: 409, code: "REQUEST_OWNED_BY_OTHER_STAFF" },
  provider: { status: 503, code: "PROVIDER_UNAVAILABLE" },
  notSupported: { status: 400, code: "PAYMENT_TYPE_NOT_SUPPORTED" }
};

const terminalsFixture = () => [
  {
    terminalCode: "SPOS-Q3",
    terminalName: "SmartPOS Quầy 3",
    posShortName: POS,
    merchantId: "NCC0145",
    terminalId: "SQ0003",
    supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: null,
    deviceKeyIssuedAt: null
  }
];

const statusButtons: { state: PaymentState; label: string; request?: string; tone: string }[] = [
  { state: "WAITING_PAYMENT", label: "Máy đã nhận yêu cầu", tone: "info" },
  { state: "PROCESSING", label: "Khách đang thanh toán", tone: "info" },
  { state: "PAID", label: "Thanh toán thành công", request: "COMPLETED", tone: "success" },
  { state: "FAILED", label: "Thất bại (ngân hàng từ chối)", tone: "error" },
  { state: "CANCELLED", label: "Khách hủy trên máy", request: "CANCELLED", tone: "error" },
  { state: "EXPIRED", label: "Hết hạn", request: "EXPIRED", tone: "error" },
  { state: "UNKNOWN", label: "Chưa rõ kết quả (UNKNOWN)", tone: "warning" },
  { state: "RECONCILE_REQUIRED", label: "Cần đối soát", tone: "warning" }
];

const panelHtml = () => `<!doctype html>
<html lang="vi"><head><meta charset="utf-8"><title>Bảng thử SmartPOS</title>
<style>
  :root { color-scheme: light; --bg: #f5f6fa; --card: #fff; --line: #e2e4ee; --input: #d0d3e2;
    --text: #1f2333; --muted: #6b7280; --accent: #464fb4; --note: #b45309; --log: #374151;
    --btn: #fff; }
  body.dark { color-scheme: dark; --bg: #0f1117; --card: #1a1d27; --line: #2c3040;
    --input: #3a3f52; --text: #e6e8f0; --muted: #9aa1b5; --accent: #8f97f0; --note: #f0b45a;
    --log: #c3c8d8; --btn: #222634; }
  * { box-sizing: border-box; }
  body { margin: 0; padding: 12px; font: 13px/1.4 "Segoe UI", system-ui, sans-serif;
    color: var(--text); background: var(--bg); }
  h1 { font-size: 15px; margin: 0 0 2px; }
  .sub { color: var(--muted); font-size: 11.5px; margin-bottom: 10px; }
  section { background: var(--card); border: 1px solid var(--line); border-radius: 10px;
    padding: 10px; margin-bottom: 10px; }
  h2 { font-size: 12px; text-transform: uppercase; letter-spacing: .04em; color: var(--accent);
    margin: 0 0 8px; }
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 6px; }
  button { font: inherit; color: inherit; padding: 7px 8px; border-radius: 7px;
    border: 1px solid var(--input); background: var(--btn); cursor: pointer; text-align: left; }
  button:hover { border-color: var(--accent); }
  button.info { border-left: 4px solid #1677ff; }
  button.success { border-left: 4px solid #52c41a; }
  button.error { border-left: 4px solid #ff4d4f; }
  button.warning { border-left: 4px solid #faad14; }
  select { width: 100%; font: inherit; color: inherit; padding: 6px; border-radius: 7px;
    border: 1px solid var(--input); background: var(--btn); }
  label.check { display: flex; gap: 6px; align-items: center; margin: 4px 0; }
  .kv { display: grid; grid-template-columns: auto 1fr; gap: 2px 10px; }
  .kv span { color: var(--muted); }
  .kv b { font-weight: 600; }
  #note { min-height: 18px; color: var(--note); font-size: 12px; margin-top: 6px; }
  #log { font: 11px/1.45 Consolas, monospace; color: var(--log); max-height: 150px; overflow: auto;
    white-space: pre; }
  .row { display: flex; gap: 6px; }
  .row button { flex: 1; text-align: center; }
</style></head><body>
<h1>Bảng thử SmartPOS</h1>
<div class="sub">Đóng vai máy SmartPOS / VNPay. Backend, socket, máy in đều là giả, không có giao dịch thật.</div>

<section>
  <h2>Đơn hiện tại</h2>
  <div class="kv">
    <span>Mã đơn</span><b id="orderId">—</b>
    <span>Trạng thái</span><b id="paymentState">—</b>
    <span>Hình thức</span><b id="paymentType">—</b>
    <span>Đơn đã tạo</span><b id="orders">0</b>
    <span>Yêu cầu đã gửi</span><b id="requests">0</b>
    <span>Lệnh in vé</span><b id="prints">0</b>
  </div>
</section>

<section>
  <h2>Máy SmartPOS báo về</h2>
  <div class="grid">
    ${statusButtons
      .map(
        (item) =>
          `<button class="${item.tone}" data-action="status" data-value="${item.state}">${item.label}</button>`
      )
      .join("")}
  </div>
  <label class="check"><input type="checkbox" id="socket" checked> Gửi tín hiệu socket ngay
    (tắt = chỉ polling 2 giây)</label>
  <div id="note"></div>
</section>

<section>
  <h2>Sự cố</h2>
  <label class="check"><input type="checkbox" id="offline"> Mất kết nối máy chủ (status + socket)</label>
  <label class="check"><input type="checkbox" id="printFail"> Máy in lỗi</label>
  <div style="margin-top:6px">Khi gửi yêu cầu sang máy:</div>
  <select id="sendError">
    <option value="none">Gửi thành công</option>
    <option value="busy">Máy đang xử lý đơn khác (TERMINAL_BUSY)</option>
    <option value="otherTerminal">Đơn đã gán máy khác</option>
    <option value="otherStaff">Đơn do nhân viên khác gửi</option>
    <option value="provider">VNPay không phản hồi (PROVIDER_UNAVAILABLE)</option>
    <option value="notSupported">Máy không hỗ trợ hình thức này</option>
  </select>
</section>

<section>
  <h2>Cấu hình quầy (app tải lại)</h2>
  <select id="config">
    <option value="ready">Sẵn sàng: QR + Thẻ</option>
    <option value="qr">Sẵn sàng: chỉ QR</option>
    <option value="card">Sẵn sàng: chỉ Thẻ</option>
    <option value="notMapped">Quầy chưa gán máy</option>
    <option value="notConfigured">Chưa cấu hình VNPay</option>
    <option value="terminalDisabled">Máy bị tắt</option>
    <option value="disabled">Feature flag tắt</option>
    <option value="legacy">Backend cũ (404)</option>
  </select>
  <label class="check"><input type="checkbox" id="admin"> Quyền quản trị (sửa liên kết ở Cài đặt)</label>
  <label class="check"><input type="checkbox" id="dark"> Giao diện tối</label>
</section>

<section>
  <h2>Đi tới</h2>
  <div class="row">
    <button data-action="go" data-value="screening">Suất chiếu thử</button>
    <button data-action="go" data-value="settings">Cài đặt SmartPOS</button>
  </div>
</section>

<section>
  <h2>Request gần nhất</h2>
  <div id="log"></div>
</section>

<div class="row"><button data-action="quit" data-value="">Thoát chế độ thử</button></div>

<script>
  const call = (action, value) =>
    window.spos(action, value).then((note) => {
      document.getElementById("note").textContent = note || "";
    });
  document.addEventListener("click", (event) => {
    const button = event.target.closest("button[data-action]");
    if (button) call(button.dataset.action, button.dataset.value);
  });
  for (const id of ["socket", "offline", "printFail", "admin", "dark"]) {
    document.getElementById(id).addEventListener("change", (event) =>
      call(id, String(event.target.checked))
    );
  }
  for (const id of ["sendError", "config"]) {
    document.getElementById(id).addEventListener("change", (event) => call(id, event.target.value));
  }
  window.renderState = (s) => {
    for (const key of ["orderId", "paymentState", "paymentType", "orders", "requests", "prints"]) {
      document.getElementById(key).textContent = s[key];
    }
    document.getElementById("log").textContent = s.log;
    // Theo theme của app (ô "Giao diện tối" hoặc nút sáng/tối trên thanh trên).
    document.body.classList.toggle("dark", s.dark);
    document.getElementById("dark").checked = s.dark;
  };
</script>
</body></html>`;

test("Bảng thử SmartPOS (thử tay)", async ({}, testInfo) => {
  const profileDir = testInfo.outputPath("profile");
  await mkdir(profileDir, { recursive: true });
  await writeFile(
    path.join(profileDir, "config.json"),
    JSON.stringify({
      apiBaseUrl: MOCK_BASE,
      socketUrl: MOCK_BASE.replace(/^http/, "ws"),
      theme: "light"
    })
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: [
      `--user-data-dir=${profileDir}`,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
      "."
    ],
    cwd: process.cwd(),
    env
  });
  const child = app.process();
  const exited = new Promise<void>((resolve) => {
    if (child.exitCode !== null) resolve();
    else child.once("exit", () => resolve());
  });

  const state = createMockState();
  state.nextOrderId = 600_000 + Math.floor(Math.random() * 300_000);
  const unknown: string[] = [];
  const socket = new FakeSocketIo();
  let emitSocket = true;

  const page = await app.firstWindow();
  await installMockBackend(page, state, unknown);
  await socket.install(page);
  // Cửa sổ màn hình khách cũng dùng backend/socket giả.
  app.on("window", (window: Page) => {
    if (window === page) return;
    void installMockBackend(window, state, unknown);
    void socket.install(window);
  });

  await app.evaluate(
    ({ app: electronApp, BrowserWindow, ipcMain, screen }, { printer, width, height }) => {
      const main = BrowserWindow.getAllWindows()[0];
      main.setKiosk(false);
      main.setFullScreen(false);
      if (main.isMaximized()) main.unmaximize();
      main.setContentSize(width, height);
      main.setPosition(16, 16);

      const store = globalThis as unknown as { e2ePrints: unknown[]; e2ePrintFail: boolean };
      store.e2ePrints = [];
      store.e2ePrintFail = false;
      ipcMain.removeHandler("print-tickets");
      ipcMain.handle("print-tickets", (_event, tickets: unknown[]) => {
        if (store.e2ePrintFail) throw new Error("Máy in giả: lỗi in");
        store.e2ePrints.push(tickets);
        return true;
      });
      ipcMain.removeHandler("get-printers");
      ipcMain.handle("get-printers", () => [
        {
          name: printer,
          displayName: printer,
          description: "Máy in giả",
          status: 0,
          isDefault: true,
          options: {}
        }
      ]);

      // Màn hình khách chỉ mở khi có màn hình ngoài: máy dev thường có một màn hình, nên giả lập thêm
      // một màn hình và đưa cửa sổ khách (kiosk) về cửa sổ thường 800×600 để không che app.
      const displays = screen.getAllDisplays();
      if (displays.length === 1) {
        const extra = { ...displays[0], id: 990001 };
        screen.getAllDisplays = () => [...displays, extra];
        electronApp.on("browser-window-created", (_event, window) => {
          setImmediate(() => {
            if (window.isDestroyed() || !window.isKiosk()) return;
            window.setKiosk(false);
            window.setBounds({ x: 120, y: 120, width: 800, height: 600 });
          });
        });
      }
    },
    { printer: FAKE_PRINTER, width: WIDTH, height: HEIGHT }
  );

  await page.evaluate(
    ({ printer, pos, assignments }) => {
      sessionStorage.setItem(
        "pos-auth",
        JSON.stringify({
          state: {
            token: "sandbox-token",
            refreshToken: "sandbox-refresh",
            userId: 1,
            isAuth: true
          },
          version: 0
        })
      );
      sessionStorage.setItem(
        "pos-permissions",
        JSON.stringify({ state: { assignments }, version: 0 })
      );
      localStorage.setItem(
        "pos-settings",
        JSON.stringify({ state: { posName: "Quầy 3", posShortName: pos }, version: 0 })
      );
      localStorage.setItem(
        "printer-storage",
        JSON.stringify({
          state: { printers: [], selectedPrinter: printer, loading: false },
          version: 0
        })
      );
    },
    { printer: FAKE_PRINTER, pos: POS, assignments: permissions }
  );

  const go = async (target: "screening" | "settings" | "current") => {
    if (target !== "current") {
      const hash =
        target === "screening"
          ? `#/plan-screening/${SCREENING_ID}`
          : "#/settings?section=settings-pos";
      await page.evaluate((value) => {
        window.location.hash = value;
      }, hash);
    }
    await page.reload();
  };
  await go("screening");

  const requestCount = () =>
    state.calls.filter((item) => item.method === "POST" && item.path === `${SPOS}/payment-requests`)
      .length;

  const handle = async (action: string, value: string): Promise<string> => {
    switch (action) {
      case "status": {
        if (requestCount() === 0) {
          return "Chưa có yêu cầu nào: chọn ghế, chọn SmartPOS, bấm In vé rồi Gửi sang SmartPOS.";
        }
        const item = statusButtons.find((button) => button.state === value);
        const sentAt =
          state.calls.filter((call) => call.path === `${SPOS}/payment-requests`).at(-1)?.at ??
          Date.now();
        state.status = buildStatus(value as PaymentState, {
          orderId: state.orderId,
          paymentType: state.paymentType,
          requestStatus: (item?.request ?? "ACTIVE") as "ACTIVE",
          startedAgoMs: Date.now() - sentAt
        });
        if (emitSocket && !socket.offline) socket.emitPaymentUpdated(null, state.orderId);
        return emitSocket ? "" : "Đã đổi trạng thái; app sẽ thấy ở lần polling tới (~2 giây).";
      }
      case "socket":
        emitSocket = value === "true";
        return "";
      case "offline":
        state.statusNetworkError = value === "true";
        socket.offline = value === "true";
        if (socket.offline) socket.dropAll();
        return socket.offline ? "Đang mất kết nối. Bỏ chọn để kết nối lại." : "";
      case "printFail":
        await app.evaluate((_electron, fail) => {
          (globalThis as unknown as { e2ePrintFail: boolean }).e2ePrintFail = fail;
        }, value === "true");
        return "";
      case "sendError":
        state.createError = sendErrors[value] ?? null;
        return "";
      case "config":
        state.posConfig = (configs[value] ?? null) as typeof state.posConfig;
        await go("current");
        return "";
      case "admin":
        state.terminals = value === "true" ? terminalsFixture() : "forbidden";
        await go("current");
        return "";
      case "dark":
        // Như nút sáng/tối trên thanh trên: main lưu và gửi cho cửa sổ chính + màn hình khách.
        await page.evaluate(
          (theme) =>
            (
              window as unknown as { api: { sendThemeUpdate: (next: string) => void } }
            ).api.sendThemeUpdate(theme),
          value === "true" ? "dark" : "light"
        );
        return "";
      case "go":
        await go(value === "settings" ? "settings" : "screening");
        return "";
      case "quit":
        await app.evaluate(({ app: electronApp }) => electronApp.exit(0)).catch(() => undefined);
        return "";
      default:
        return "";
    }
  };

  const panelPromise = app.waitForEvent("window");
  await app.evaluate(
    ({ BrowserWindow, screen }, url) => {
      const area = screen.getPrimaryDisplay().workArea;
      const width = 380;
      const panel = new BrowserWindow({
        width,
        height: Math.min(area.height - 32, 900),
        x: area.x + area.width - width - 16,
        y: area.y + 16,
        alwaysOnTop: true,
        title: "Bảng thử SmartPOS",
        autoHideMenuBar: true,
        webPreferences: { sandbox: true, contextIsolation: true }
      });
      void panel.loadURL(url);
    },
    `data:text/html;charset=utf-8,${encodeURIComponent(panelHtml())}`
  );
  const panel = await panelPromise;
  await panel.exposeFunction("spos", (action: string, value: string) =>
    handle(action, value).catch((error: unknown) => `Lỗi: ${String(error)}`)
  );

  const render = async () => {
    if (panel.isClosed()) return;
    const prints = await app
      .evaluate(() => (globalThis as unknown as { e2ePrints: unknown[] }).e2ePrints.length)
      .catch(() => 0);
    const status = state.status as {
      paymentState?: string;
      request?: { paymentType?: string } | null;
    };
    const dark = await page
      .evaluate(() => document.documentElement.classList.contains("dark"))
      .catch(() => false);
    const snapshot = {
      dark,
      orderId: state.createdOrders ? `#${state.orderId}` : "—",
      paymentState: state.createdOrders ? (status?.paymentState ?? "—") : "—",
      paymentType: state.createdOrders
        ? state.paymentType === "VNPAY_SPOS_CARD"
          ? "Thẻ"
          : "QR"
        : "—",
      orders: String(state.createdOrders),
      requests: String(requestCount()),
      prints: String(prints),
      log: state.calls
        .filter((call) => call.path.startsWith("/api/pos/order") || call.path.startsWith(SPOS))
        .filter((call) => !(call.method === "GET" && call.path.endsWith("/status")))
        .slice(-10)
        .map(
          (call) =>
            `${new Date(call.at).toLocaleTimeString("vi-VN")} ${call.method} ${call.path.replace(SPOS, "spos")}`
        )
        .join("\n")
    };
    await panel
      .evaluate((value) => {
        (window as unknown as { renderState?: (s: unknown) => void }).renderState?.(value);
      }, snapshot)
      .catch(() => undefined);
  };
  const timer = setInterval(() => void render(), 1000);

  if (process.env.SMARTPOS_SANDBOX_SELFTEST === "1") {
    // Tự kiểm tra bảng thử: một lượt bán QR bấm qua bảng, in đúng 1 lần, rồi thoát.
    await page.getByText("MINIONS & QUÁI VẬT (P)").first().waitFor({ timeout: 30_000 });
    for (const code of ["F12", "F13"]) {
      await page.locator(`[data-seat-code="${code}"]`).first().click();
    }
    await page.getByLabel("SmartPOS", { exact: true }).check({ timeout: 15_000 });
    await page.getByRole("button", { name: /In vé/ }).click();
    const chooser = page.locator(".ant-modal", { hasText: "Khách thanh toán trên máy bằng:" });
    await chooser.getByRole("radio", { name: /Quét mã QR/ }).click();
    await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).click();
    await page.getByText("Đang chờ máy SmartPOS nhận yêu cầu").waitFor();
    await panel.getByRole("button", { name: "Máy đã nhận yêu cầu" }).click();
    await page.getByText("Mời khách quét mã QR trên máy SmartPOS").waitFor();
    await panel.getByRole("button", { name: "Thanh toán thành công" }).click();
    await expect.poll(() => panel.locator("#prints").textContent(), { timeout: 15_000 }).toBe("1");
    await expect(panel.locator("#orderId")).toHaveText(`#${state.orderId}`);
    await panel.getByRole("button", { name: "Thoát chế độ thử" }).click();
  }

  await exited;
  clearInterval(timer);
  await testInfo.attach("unknown-endpoints", {
    body: [...new Set(unknown)].join("\n") || "(none)"
  });
});
