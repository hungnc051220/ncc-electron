/* eslint-disable no-empty-pattern */
/**
 * VNPay SmartPOS — E2E trên ứng dụng Electron thật (bản build `out/`), môi trường cô lập:
 * - HTTP: mọi request của renderer bị `page.route` chặn; backend giả trong tiến trình test
 *   (`vnpay-smartpos.mock.ts`), không mở cổng mạng, không gọi VNPay, không ghi DB nào.
 * - Socket.IO: giả lập bằng `page.routeWebSocket` (Engine.IO v4) để phát `vnpaySposPaymentUpdated`.
 * - Máy in: IPC `print-tickets` / `get-printers` của main process thay bằng máy in giả (đếm lệnh in).
 * Không có Simulator, không endpoint thanh toán giả công khai, không mock nào nằm trong code app.
 *
 * Chạy: `npm run build`, rồi
 *   SMARTPOS_E2E=1 [SMARTPOS_E2E_WIDTH=1366] [SMARTPOS_E2E_SHOTS=<thư mục>] \
 *     npx playwright test e2e/electron/vnpay-smartpos.spec.ts --workers=1
 * (Windows/VS Code: bỏ `ELECTRON_RUN_AS_NODE`). Mặc định khung 1024×768 (màn POS chuẩn).
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
  type TestInfo
} from "@playwright/test";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  availableConfig,
  buildStatus,
  createMockState,
  FakeSocketIo,
  installMockBackend,
  MOCK_BASE,
  ORDER_ID,
  permissions,
  planScreening,
  POS,
  SCREENING_ID,
  type MockState,
  type PaymentState
} from "./vnpay-smartpos.mock";

test.skip(process.env.SMARTPOS_E2E !== "1", "Đặt SMARTPOS_E2E=1 (cần bản build out/)");
test.setTimeout(180_000);

const WIDTH = Number(process.env.SMARTPOS_E2E_WIDTH || 1024);
const SIZE = { width: WIDTH, height: 768 };
const SHOTS_DIR = process.env.SMARTPOS_E2E_SHOTS
  ? path.join(process.env.SMARTPOS_E2E_SHOTS, String(WIDTH))
  : null;
const FAKE_PRINTER = "E2E-SMARTPOS-PRINTER";

type Pos = {
  app: ElectronApplication;
  page: Page;
  state: MockState;
  socket: FakeSocketIo;
  unknown: string[];
  errors: string[];
};

const printCount = (pos: Pos) =>
  pos.app.evaluate(() => (globalThis as unknown as { e2ePrints: unknown[] }).e2ePrints.length);

const quit = async (pos: Pos, { flush = false } = {}) => {
  // Thoát thẳng (app.exit), không qua hộp "xác nhận thoát" của close(). `flush`: ghi localStorage xuống
  // đĩa như khi đóng app bình thường (app.exit bỏ qua bước này).
  if (flush) {
    await pos.app.evaluate(({ session }) => session.defaultSession.flushStorageData());
    await pos.page.waitForTimeout(2000);
  }
  const child = pos.app.process();
  const exited = new Promise<void>((resolve) => {
    if (child.exitCode !== null) resolve();
    else child.once("exit", () => resolve());
  });
  await pos.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);
  // Chờ thoát hẳn: lần mở lại cùng profile cần khóa thư mục dữ liệu (localStorage).
  await Promise.race([exited, new Promise((resolve) => setTimeout(resolve, 10_000))]);
  if (child.exitCode === null) child.kill();
  await new Promise((resolve) => setTimeout(resolve, 1500));
};

const launch = async (
  testInfo: TestInfo,
  { state = createMockState(), profileDir = testInfo.outputPath("profile") } = {}
): Promise<Pos> => {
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
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow, ipcMain }, printer) => {
    const main = BrowserWindow.getAllWindows()[0];
    main.setKiosk(false);
    main.setFullScreen(false);
    const store = globalThis as unknown as { e2ePrints: unknown[] };
    store.e2ePrints = [];
    ipcMain.removeHandler("print-tickets");
    ipcMain.handle("print-tickets", (_event, tickets: unknown[]) => {
      store.e2ePrints.push(tickets);
      return true;
    });
    ipcMain.removeHandler("get-printers");
    ipcMain.handle("get-printers", () => [
      {
        name: printer,
        displayName: printer,
        description: "E2E",
        status: 0,
        isDefault: true,
        options: {}
      }
    ]);
  }, FAKE_PRINTER);
  await page.setViewportSize(SIZE);
  const unknown: string[] = [];
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await installMockBackend(page, state, unknown);
  const socket = new FakeSocketIo();
  await socket.install(page);
  await page.evaluate(
    ({ printer, pos, assignments }) => {
      sessionStorage.setItem(
        "pos-auth",
        JSON.stringify({
          state: { token: "e2e-token", refreshToken: "e2e-refresh", userId: 1, isAuth: true },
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
  return { app, page, state, socket, unknown, errors };
};

const go = async (pos: Pos, hash: string) => {
  await pos.page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
  await pos.page.reload();
  await pos.page.setViewportSize(SIZE);
};

const openScreening = async (pos: Pos) => {
  await go(pos, `#/plan-screening/${SCREENING_ID}`);
  await expect(pos.page.getByText("MINIONS & QUÁI VẬT (P)").first()).toBeVisible({
    timeout: 30_000
  });
  await expect.poll(() => pos.socket.connected, { timeout: 15_000 }).toBeGreaterThan(0);
};

const shot = async (pos: Pos, name: string) => {
  if (!SHOTS_DIR) return;
  await mkdir(SHOTS_DIR, { recursive: true });
  await pos.page.waitForTimeout(500);
  await pos.page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), animations: "disabled" });
};

const selectSeats = async (pos: Pos, codes = ["F12", "F13"]) => {
  for (const code of codes) {
    await pos.page.locator(`[data-seat-code="${code}"]`).first().click();
  }
};

const smartPosRadio = (pos: Pos) => pos.page.getByLabel("SmartPOS", { exact: true });
const modal = (pos: Pos, text: string): Locator =>
  pos.page.locator(".ant-modal", { hasText: text }).last();
const waitingDialog = (pos: Pos) => modal(pos, "Thanh toán VNPay SmartPOS");

const setStatus = (
  pos: Pos,
  paymentState: PaymentState,
  options?: Parameters<typeof buildStatus>[1]
) => {
  pos.state.status = buildStatus(paymentState, options);
};

const count = (pos: Pos, method: string, pathname: string) =>
  pos.state.calls.filter((call) => call.method === method && call.path === pathname).length;
const orderCalls = (pos: Pos) => count(pos, "POST", "/api/pos/order");
const requestCalls = (pos: Pos) => count(pos, "POST", "/api/pos/vnpay/spos/payment-requests");
const createQrCalls = (pos: Pos) => count(pos, "POST", "/api/pos/order/create-qr");

/** Chọn ghế + SmartPOS, In vé, chọn hình thức, Gửi sang SmartPOS (bấm hai lần liên tiếp). */
const sendToSmartPos = async (
  pos: Pos,
  method: "Quét mã QR" | "Thanh toán thẻ" = "Quét mã QR",
  { shotName }: { shotName?: string } = {}
) => {
  await selectSeats(pos);
  await expect(smartPosRadio(pos)).toBeEnabled({ timeout: 15_000 });
  await smartPosRadio(pos).check();
  if (shotName) await shot(pos, "01-checkout-smartpos-selected");
  await pos.page.getByRole("button", { name: /In vé/ }).click();
  const chooser = modal(pos, "Khách thanh toán trên máy bằng:");
  await expect(chooser).toBeVisible();
  if (shotName) await shot(pos, `${shotName}-select-method`);
  await chooser.getByRole("radio", { name: new RegExp(method) }).click();
  if (shotName) await shot(pos, `${shotName}-method-selected`);
  await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).dblclick();
  await expect(waitingDialog(pos)).toBeVisible();
};

const emitTwice = (pos: Pos) => {
  pos.socket.emitPaymentUpdated();
  pos.socket.emitPaymentUpdated();
};

const messages = (pos: Pos) => pos.page.locator(".ant-message-notice").allInnerTexts();

let current: Pos | null = null;
const run = async (testInfo: TestInfo, body: (pos: Pos) => Promise<void>, state?: MockState) => {
  const pos = await launch(testInfo, { state });
  current = pos;
  try {
    await body(current);
  } finally {
    await testInfo.attach("unknown-endpoints", {
      body: [...new Set(current.unknown)].join("\n") || "(none)"
    });
    await testInfo.attach("page-errors", { body: current.errors.join("\n") || "(none)" });
  }
};

test.afterEach(async () => {
  if (current) await quit(current);
  current = null;
});

test("chưa có khóa VNPay / backend cũ: SmartPOS khóa, bán vé như hiện tại", async ({}, testInfo) => {
  const state = createMockState();
  state.posConfig = {
    ...availableConfig(),
    providerReady: false,
    available: false,
    terminal: null,
    unavailableReason: "PROVIDER_NOT_CONFIGURED"
  };
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await selectSeats(pos);
      await expect(smartPosRadio(pos)).toBeDisabled();
      await expect(pos.page.getByLabel("Quét VietQR")).toBeEnabled();
      await smartPosRadio(pos).hover({ force: true });
      await expect(
        pos.page.getByText(
          "Rạp chưa cấu hình kết nối VNPay SmartPOS. Chọn phương thức khác và báo quản trị."
        )
      ).toBeVisible();
      await shot(pos, "10-not-configured");

      // Backend cũ (404 pos-config): giữ nguyên như develop.
      pos.state.posConfig = null;
      await openScreening(pos);
      await selectSeats(pos);
      await expect(smartPosRadio(pos)).toBeDisabled();
      await smartPosRadio(pos).hover({ force: true });
      await expect(pos.page.getByText("SmartPOS chưa được hỗ trợ")).toBeVisible();
      expect(requestCalls(pos)).toBe(0);
    },
    state
  );
});

test("chưa gán máy: radio khóa với lý do", async ({}, testInfo) => {
  const state = createMockState();
  state.posConfig = {
    ...availableConfig(),
    available: false,
    terminal: null,
    unavailableReason: "POS_NOT_MAPPED"
  };
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await selectSeats(pos);
      await expect(smartPosRadio(pos)).toBeDisabled();
      await smartPosRadio(pos).hover({ force: true });
      await expect(
        pos.page.getByText(
          `Máy bán vé ${POS} chưa được gán máy SmartPOS. Báo quản trị viên gán ở Hệ thống › Quản lý SmartPOS.`
        )
      ).toBeVisible();
      await shot(pos, "11-not-mapped");
    },
    state
  );
});

test("QR thành công: 1 đơn, 1 yêu cầu (double click), không create-qr; PAID qua socket trùng + polling in 1 lần", async ({}, testInfo) => {
  await run(testInfo, async (pos) => {
    await openScreening(pos);
    await sendToSmartPos(pos, "Quét mã QR", { shotName: "02" });

    const dialog = waitingDialog(pos);
    await expect(dialog.getByText("Đang gửi yêu cầu thanh toán sang VNPay")).toBeVisible();
    expect(orderCalls(pos)).toBe(1);
    expect(requestCalls(pos)).toBe(1);
    expect(createQrCalls(pos)).toBe(0);
    const order = pos.state.calls.find((call) => call.path === "/api/pos/order");
    expect(order?.body).toMatchObject({ paymentMethodSystemName: "Payments.VNPay.SmartPOS" });
    expect(pos.state.calls.find((call) => call.path.endsWith("/payment-requests"))?.body).toEqual({
      orderId: ORDER_ID,
      posShortName: POS,
      paymentType: "VNPAY_QRCODE"
    });
    await shot(pos, "03-waiting-device");

    setStatus(pos, "WAITING_PAYMENT");
    pos.socket.emitPaymentUpdated();
    await expect(dialog.getByText("Mời khách quét mã QR trên máy SmartPOS")).toBeVisible();
    await shot(pos, "04-waiting-payment-qr");
    // Tên máy dài: dòng "Máy" cắt "…" trong khung; icon QR căn giữa theo chiều dọc với chữ.
    const terminal = dialog.getByTestId("spos-terminal");
    const terminalBox = await terminal.boundingBox();
    const asideBox = await terminal.locator("xpath=ancestor::aside[1]").boundingBox();
    expect(terminalBox!.x + terminalBox!.width).toBeLessThanOrEqual(asideBox!.x + asideBox!.width);
    const typeTag = dialog.getByTestId("spos-payment-type");
    const middle = (box: { y: number; height: number } | null) => box!.y + box!.height / 2;
    const tagMiddle = middle(await typeTag.boundingBox());
    expect(
      Math.abs(middle(await typeTag.locator("svg").boundingBox()) - tagMiddle)
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(middle(await typeTag.locator("span").last().boundingBox()) - tagMiddle)
    ).toBeLessThanOrEqual(1);
    expect(await printCount(pos)).toBe(0);

    // IPN về: backend PAID. Socket lặp 3 lần + polling 2 giây chạy song song.
    setStatus(pos, "PAID");
    emitTwice(pos);
    pos.socket.emitPaymentUpdated();
    await expect.poll(() => printCount(pos), { timeout: 15_000 }).toBe(1);
    await shot(pos, "05-success-printing");
    await pos.page.waitForTimeout(5000);
    pos.socket.emitPaymentUpdated();
    await pos.page.waitForTimeout(1000);
    expect(await printCount(pos)).toBe(1);
    expect(pos.state.printCalls).toBe(1);
    await expect(dialog).toBeHidden();
    expect(orderCalls(pos)).toBe(1);
  });
});

for (const [label, statusCode, method, paymentType] of [
  ["Liên hoan phim", "FESTIVAL", "Quét mã QR", "VNPAY_QRCODE"],
  ["Liên hoan phim", "FESTIVAL", "Thanh toán thẻ", "VNPAY_SPOS_CARD"],
  ["thường", "SHOWING", "Quét mã QR", "VNPAY_QRCODE"],
  ["thường", "SHOWING", "Thanh toán thẻ", "VNPAY_SPOS_CARD"]
] as const) {
  test(`suất ${label} · ${method}: đúng giá vé từ POS tới SmartPOS, trả tiền xong in 1 lần`, async ({}, testInfo) => {
    const isFestival = statusCode === "FESTIVAL";
    const originalStatusCode = planScreening.filmInfo.statusCode;
    planScreening.filmInfo.statusCode = statusCode;
    const state = createMockState();
    state.status = buildStatus("WAITING_PAYMENT", { paymentType });
    try {
      await run(
        testInfo,
        async (pos) => {
          await openScreening(pos);
          await selectSeats(pos);
          const voucherButton = pos.page.getByRole("button", { name: "Voucher giấy" });
          const discountButton = pos.page.getByText("Chọn giảm giá", { exact: true });
          if (isFestival) {
            await expect(voucherButton).toBeDisabled();
            await expect(discountButton).toHaveCount(0);
          } else {
            await expect(voucherButton).toBeEnabled();
            await expect(discountButton).toBeVisible();
          }
          await smartPosRadio(pos).check();
          await pos.page.getByRole("button", { name: /In vé/ }).click();
          const chooser = modal(pos, "Khách thanh toán trên máy bằng:");
          await chooser.getByRole("radio", { name: new RegExp(method) }).click();
          await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).dblclick();
          const dialog = waitingDialog(pos);
          await expect(dialog).toBeVisible();
          await expect(dialog).toContainText("180.000");

          const order = pos.state.calls.find((call) => call.path === "/api/pos/order");
          expect(order?.body).toMatchObject({ paymentMethodSystemName: "Payments.VNPay.SmartPOS" });
          const promotionKeys = [
            "discountGroups",
            "voucherCode",
            "expectedU22Price",
            "pointCard",
            "pointReward",
            "paperVouchers"
          ];
          if (isFestival) {
            const sent = Object.keys((order?.body ?? {}) as Record<string, unknown>);
            expect(sent.filter((key) => promotionKeys.includes(key))).toEqual([]);
          }
          const request = pos.state.calls.find((call) => call.path.endsWith("/payment-requests"));
          expect(request?.body).toEqual({ orderId: ORDER_ID, posShortName: POS, paymentType });

          setStatus(pos, "PAID", { paymentType });
          emitTwice(pos);
          await expect.poll(() => printCount(pos), { timeout: 15_000 }).toBe(1);
          expect(orderCalls(pos)).toBe(1);
          expect(requestCalls(pos)).toBe(1);
        },
        state
      );
    } finally {
      planScreening.filmInfo.statusCode = originalStatusCode;
    }
  });
}

test("Thẻ: đang xử lý → kiểm tra lại → hủy yêu cầu → chờ xác nhận hủy → đã hủy → Đóng trả ghế", async ({}, testInfo) => {
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT", { paymentType: "VNPAY_SPOS_CARD" });
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await sendToSmartPos(pos, "Thanh toán thẻ");
      const dialog = waitingDialog(pos);
      await expect(dialog.getByText("Mời khách thanh toán thẻ trên máy SmartPOS")).toBeVisible();
      await shot(pos, "06-waiting-payment-card");

      setStatus(pos, "PROCESSING", { paymentType: "VNPAY_SPOS_CARD" });
      pos.socket.emitPaymentUpdated();
      await expect(dialog.getByText("VNPay đang xử lý giao dịch")).toBeVisible();
      await shot(pos, "07-processing");

      await dialog.getByRole("button", { name: /Hủy yêu cầu/ }).click();
      const confirm = modal(pos, "Hủy yêu cầu thanh toán trên SmartPOS?");
      await expect(confirm).toBeVisible();
      await shot(pos, "08-cancel-confirm");
      await confirm.getByRole("button", { name: "Hủy yêu cầu" }).click();
      await expect(dialog.getByText("Đã gửi yêu cầu hủy — chờ VNPay xác nhận")).toBeVisible();
      await expect(dialog.getByRole("button", { name: /Đã gửi yêu cầu hủy/ })).toBeDisabled();
      await shot(pos, "09-cancel-requested");
      expect(count(pos, "POST", `/api/pos/vnpay/spos/orders/${ORDER_ID}/cancel-payment`)).toBe(1);

      setStatus(pos, "CANCELLED", { paymentType: "VNPAY_SPOS_CARD", requestStatus: "CANCELLED" });
      pos.socket.emitPaymentUpdated();
      await expect(dialog.getByText("Đã hủy yêu cầu thanh toán")).toBeVisible();
      await shot(pos, "12-cancelled");
      await dialog.locator("aside").getByRole("button", { name: "Đóng", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(count(pos, "PUT", `/api/pos/order/${ORDER_ID}/status`)).toBe(1);
      expect(await printCount(pos)).toBe(0);
    },
    state
  );
});

test("máy bận → Gửi lại cùng đơn; thất bại → Thử lại; hết hạn → Đóng", async ({}, testInfo) => {
  const state = createMockState();
  // Máy dùng chung: đang thanh toán ở Quầy 01 (backend nêu tên quầy, không nêu đơn của quầy khác).
  state.createError = {
    status: 409,
    code: "TERMINAL_BUSY",
    details: { terminalCode: "SPOS-Q3", busyPosShortName: "M1", busyPosName: "Quầy 01" }
  };
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await selectSeats(pos);
      await smartPosRadio(pos).check();
      await pos.page.getByRole("button", { name: /In vé/ }).click();
      const chooser = modal(pos, "Khách thanh toán trên máy bằng:");
      await chooser.getByRole("radio", { name: /Quét mã QR/ }).click();
      await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).click();
      const busy = modal(pos, "Máy SmartPOS đang được sử dụng");
      await expect(busy).toBeVisible();
      await expect(busy.getByText(/đang được sử dụng tại Quầy 01/)).toBeVisible();
      await expect(busy.getByText(/[Mm]ất kết nối/)).toHaveCount(0);
      await shot(pos, "13-terminal-busy");

      pos.state.createError = null;
      setStatus(pos, "FAILED");
      await busy.getByRole("button", { name: /Gửi lại/ }).click();
      const dialog = waitingDialog(pos);
      await expect(dialog.getByText("Thanh toán không thành công")).toBeVisible();
      await expect(dialog.getByText("Mã lỗi: 51")).toBeVisible();
      await shot(pos, "14-failed");
      expect(orderCalls(pos)).toBe(1);
      expect(requestCalls(pos)).toBe(2);

      setStatus(pos, "WAITING_PAYMENT");
      await dialog.getByRole("button", { name: /Thử lại trên SmartPOS/ }).click();
      await expect(dialog.getByText("Mời khách quét mã QR trên máy SmartPOS")).toBeVisible();
      expect(requestCalls(pos)).toBe(3);
      expect(orderCalls(pos)).toBe(1);

      setStatus(pos, "EXPIRED", { requestStatus: "EXPIRED" });
      pos.socket.emitPaymentUpdated();
      await expect(dialog.getByText("Yêu cầu thanh toán đã hết hạn")).toBeVisible();
      await shot(pos, "15-expired");
      await dialog.locator("aside").getByRole("button", { name: "Đóng", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(await printCount(pos)).toBe(0);
    },
    state
  );
});

test("gửi yêu cầu thất bại (chưa cấu hình VNPay): Đóng kết thúc đơn", async ({}, testInfo) => {
  const state = createMockState();
  state.createError = { status: 503, code: "SPOS_PROVIDER_NOT_CONFIGURED" };
  // 5xx: Electron không biết yêu cầu đã được ghi hay chưa → đọc lại trạng thái (không có yêu cầu).
  state.status = buildStatus("NOT_REQUESTED", { requestStatus: "CANCELLED" });
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await selectSeats(pos);
      await smartPosRadio(pos).check();
      await pos.page.getByRole("button", { name: /In vé/ }).click();
      const chooser = modal(pos, "Khách thanh toán trên máy bằng:");
      await chooser.getByRole("radio", { name: /Quét mã QR/ }).click();
      await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).click();
      // 503 = lỗi tạm thời: vẫn theo dõi, không tạo đơn mới. Sau đó backend trả lỗi nghiệp vụ.
      const dialog = waitingDialog(pos);
      await expect(dialog.getByText("Yêu cầu thanh toán đã kết thúc")).toBeVisible({
        timeout: 15_000
      });
      expect(orderCalls(pos)).toBe(1);
      await dialog.locator("aside").getByRole("button", { name: "Đóng", exact: true }).click();
      await expect(dialog).toBeHidden();
      expect(count(pos, "PUT", `/api/pos/order/${ORDER_ID}/status`)).toBe(1);
      expect(await printCount(pos)).toBe(0);
    },
    state
  );
});

test("mất mạng + UNKNOWN: không coi là thất bại; đóng chạy nền; IPN muộn in đúng 1 lần", async ({}, testInfo) => {
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT");
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await sendToSmartPos(pos);
      const dialog = waitingDialog(pos);
      await expect(dialog.getByText("Mời khách quét mã QR trên máy SmartPOS")).toBeVisible();

      pos.state.statusNetworkError = true;
      pos.socket.emitPaymentUpdated();
      await expect(dialog.getByText("Mất kết nối máy chủ — đang thử kết nối lại")).toBeVisible({
        timeout: 15_000
      });
      await expect(dialog.getByRole("button", { name: /Hủy yêu cầu/ })).toBeDisabled();
      await expect(dialog.getByText("Thanh toán không thành công")).toHaveCount(0);
      await shot(pos, "16-connection-lost");

      pos.state.statusNetworkError = false;
      setStatus(pos, "UNKNOWN", { startedAgoMs: 15 * 60_000 + 40_000 });
      await dialog.getByRole("button", { name: /Kiểm tra lại/ }).click();
      await expect(dialog.getByText("Chưa xác định kết quả thanh toán")).toBeVisible({
        timeout: 15_000
      });
      await expect(dialog.getByRole("button", { name: /Thử lại/ })).toHaveCount(0);
      await shot(pos, "17-unknown");

      await dialog.getByRole("button", { name: /Đóng, chờ quản lý xử lý/ }).click();
      await expect(dialog).toBeHidden();
      await expect(pos.page.getByLabel("Có giao dịch SmartPOS đang chờ")).toBeVisible();
      await shot(pos, "18-unknown-background");

      setStatus(pos, "PAID");
      emitTwice(pos);
      await expect.poll(() => printCount(pos), { timeout: 15_000 }).toBe(1);
      await pos.page.waitForTimeout(4000);
      expect(await printCount(pos)).toBe(1);
    },
    state
  );
});

test("cần đối soát: không in vé", async ({}, testInfo) => {
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT");
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await sendToSmartPos(pos);
      setStatus(pos, "RECONCILE_REQUIRED");
      pos.socket.emitPaymentUpdated();
      const notice = modal(pos, "Cần đối soát — không in vé");
      await expect(notice).toBeVisible();
      await shot(pos, "19-reconcile-required");
      await notice.getByRole("button", { name: "Đã báo quản lý" }).click();
      expect(await printCount(pos)).toBe(0);
    },
    state
  );
});

test("tạo đơn timeout: tìm lại đơn vừa tạo, không tạo đơn thứ hai", async ({}, testInfo) => {
  const state = createMockState();
  state.orderCreateNetworkError = true;
  state.screeningOrders = [
    {
      id: ORDER_ID,
      paymentMethodSystemName: "Payments.VNPay.SmartPOS",
      orderStatusId: 10,
      paymentStatusId: 10,
      posShortName: POS,
      items: [{ listChairValueF1: "F12,F13", listChairValueF2: "", listChairValueF3: "" }]
    }
  ];
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await sendToSmartPos(pos);
      await expect.poll(() => requestCalls(pos)).toBe(1);
      expect(orderCalls(pos)).toBe(1);
      expect(
        pos.state.calls.find((call) => call.path.endsWith("/payment-requests"))?.body
      ).toMatchObject({ orderId: ORDER_ID });
    },
    state
  );
});

test("sơ đồ ghế: ghế của đơn đang chờ thanh toán màu cam nhấp nháy, khác ghế đã bán", async ({}, testInfo) => {
  const state = createMockState();
  state.screeningOrders = [
    {
      id: 412399,
      paymentMethodSystemName: "Payments.VNPay.SmartPOS",
      orderStatusId: 10,
      paymentStatusId: 10,
      posShortName: POS,
      items: [
        {
          planScreenId: SCREENING_ID,
          listChairValueF1: "B1,B2",
          listChairValueF2: "",
          listChairValueF3: ""
        }
      ]
    }
  ];
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      const pending = pos.page.locator('[data-seat-code="B1"]').first();
      const sold = pos.page.locator('[data-seat-code="A1"]').first();
      await expect(pending).toHaveClass(/\bseat-pending-payment\b/);
      await expect(pending).toHaveClass(/\bbg-orange-500\b/);
      await expect(sold).toHaveClass(/\bbg-trunks\b/);
      await expect(sold).not.toHaveClass(/\bseat-pending-payment\b/);
      expect(await pending.evaluate((el) => getComputedStyle(el).animationName)).toBe(
        "seat-pending-blink"
      );
      await expect(pos.page.getByText("Đang chờ thanh toán", { exact: true })).toBeVisible();
      await shot(pos, "26-seat-pending-payment");
    },
    state
  );
});

test("khởi động lại Electron: mở lại giao dịch đang chờ; PAID in 1 lần", async ({}, testInfo) => {
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT");
  const profileDir = testInfo.outputPath("profile-restart");
  let pos = await launch(testInfo, { state, profileDir });
  current = pos;
  await openScreening(pos);
  await sendToSmartPos(pos);
  await expect(
    waitingDialog(pos).getByText("Mời khách quét mã QR trên máy SmartPOS")
  ).toBeVisible();
  await quit(pos, { flush: true });

  pos = await launch(testInfo, { state, profileDir });
  current = pos;
  await openScreening(pos);
  const dialog = waitingDialog(pos);
  await expect(dialog.getByText("Mời khách quét mã QR trên máy SmartPOS")).toBeVisible();
  await expect(dialog.getByText("F12, F13")).toBeVisible();
  await shot(pos, "20-restart-restored");
  expect(orderCalls(pos)).toBe(1);

  setStatus(pos, "PAID");
  emitTwice(pos);
  await expect.poll(() => printCount(pos), { timeout: 15_000 }).toBe(1);
});

test("màn khác: notification đã thanh toán; In vé từ thông báo", async ({}, testInfo) => {
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT");
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await sendToSmartPos(pos);
      await expect(
        waitingDialog(pos).getByText("Mời khách quét mã QR trên máy SmartPOS")
      ).toBeVisible();
      // Thu ngân chuyển sang Cài đặt (màn chờ đóng theo màn bán vé, giao dịch vẫn đang chờ).
      await go(pos, "#/settings?section=settings-pos");
      await expect(pos.page.getByText("Cấu hình máy POS").first()).toBeVisible({ timeout: 20_000 });
      // Liên kết SmartPOS không còn ở Cài đặt (quản lý tập trung ở Hệ thống › Quản lý SmartPOS).
      await expect(pos.page.getByText("Liên kết SmartPOS")).toHaveCount(0);
      await expect.poll(() => pos.socket.connected, { timeout: 15_000 }).toBeGreaterThan(0);
      await shot(pos, "21-settings-pos");

      setStatus(pos, "PAID");
      emitTwice(pos);
      const notice = pos.page.locator(".ant-notification-notice", {
        hasText: "Thanh toán thành công"
      });
      await expect(notice).toBeVisible({ timeout: 15_000 });
      await expect(notice).toHaveCount(1);
      await shot(pos, "22-toast-other-screen");
      expect(await printCount(pos)).toBe(0);
      await notice.getByRole("button", { name: /In vé/ }).click();
      await expect.poll(() => printCount(pos), { timeout: 15_000 }).toBe(1);
      await expect(notice).toBeHidden();
    },
    state
  );
});

test("Quản lý SmartPOS: cảnh báo rạp chưa sẵn sàng; gán máy bán vé bằng mã của máy này", async ({}, testInfo) => {
  const state = createMockState();
  state.terminals = [
    {
      terminalCode: "SPOS-Q3",
      terminalName: "SmartPOS debug VNPay Quầy 3",
      posShortName: null,
      merchantId: "NCC0145",
      terminalId: "SQ0003",
      supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
      isActive: true,
      createdAt: new Date().toISOString(),
      updatedAt: null
    }
  ];
  state.posConfig = {
    ...availableConfig(),
    available: false,
    providerReady: false,
    terminal: null,
    unavailableReason: "PROVIDER_NOT_CONFIGURED"
  };
  await run(
    testInfo,
    async (pos) => {
      await go(pos, "#/smartpos-terminals");
      await expect(pos.page.getByText("Chưa cấu hình kết nối VNPay")).toBeVisible({
        timeout: 20_000
      });
      await shot(pos, "23-admin-not-ready");
      await pos.page.getByLabel("Thao tác SPOS-Q3").click();
      await pos.page.getByText("Sửa", { exact: true }).click();
      await pos.page.getByRole("button", { name: `Thêm quầy của máy này: ${POS}` }).click();
      await expect(
        pos.page.getByTestId("smartpos-counters-select").getByText(POS, { exact: true })
      ).toBeVisible();
      await shot(pos, "24-admin-assign");
      await pos.page.getByRole("button", { name: "Lưu" }).click();
      await expect
        .poll(
          () =>
            pos.state.calls.find(
              (call) => call.method === "PUT" && call.path.includes("/terminals/")
            )?.body
        )
        .toMatchObject({
          posShortNames: [POS],
          merchantId: "NCC0145",
          terminalId: "SQ0003",
          isActive: true
        });
    },
    state
  );
});

test("Quản lý SmartPOS dùng chung: nhiều quầy, trạng thái, quầy đang dùng; chuyển quầy phải xác nhận", async ({}, testInfo) => {
  const state = createMockState();
  const base = {
    merchantId: "NCC0145",
    supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
    isActive: true,
    createdAt: new Date().toISOString(),
    updatedAt: null
  };
  state.terminals = [
    {
      ...base,
      terminalCode: "SPOS-01",
      terminalName: "SmartPOS 01",
      terminalId: "SQ0001",
      posShortName: null,
      posShortNames: ["M1", "M2", POS],
      status: "BUSY",
      busyPosShortName: "M2",
      busyPosName: "Quầy 02",
      busyOrderId: 412300
    },
    {
      ...base,
      terminalCode: "SPOS-02",
      terminalName: "SmartPOS 02",
      terminalId: "SQ0002",
      posShortName: "M4",
      posShortNames: ["M4"],
      status: "READY"
    }
  ];
  state.counters = [
    { posShortName: "M1", posName: "Quầy 01", terminalCode: "SPOS-01" },
    { posShortName: "M2", posName: "Quầy 02", terminalCode: "SPOS-01" },
    { posShortName: POS, posName: "Quầy 03", terminalCode: "SPOS-01" },
    { posShortName: "M4", posName: "Quầy 04", terminalCode: "SPOS-02" },
    { posShortName: "M5", posName: "Quầy 05", terminalCode: null }
  ];
  await run(
    testInfo,
    async (pos) => {
      await go(pos, "#/smartpos-terminals");
      const counters = pos.page.getByTestId("smartpos-counters-SPOS-01");
      await expect(counters).toContainText(`M1, M2, ${POS}`, { timeout: 20_000 });
      await expect(counters).toContainText("3 quầy dùng chung");
      const busy = pos.page.getByTestId("smartpos-state-SPOS-01");
      await expect(busy).toContainText("Đang thanh toán");
      await expect(busy).toContainText("Quầy đang dùng: Quầy 02");
      await expect(pos.page.getByTestId("smartpos-state-SPOS-02")).toHaveText("Sẵn sàng");
      // 1024×768: bảng không tràn khỏi màn hình (cuộn ngang trong bảng nếu cần).
      const width = await pos.page.evaluate(() => document.documentElement.scrollWidth);
      expect(width).toBeLessThanOrEqual(SIZE.width);
      await shot(pos, "25-admin-shared-list");

      await pos.page.getByLabel("Thao tác SPOS-02").click();
      await pos.page.getByText("Sửa", { exact: true }).click();
      const select = pos.page.getByTestId("smartpos-counters-select");
      await select.click();
      await pos.page.keyboard.type("M1");
      await pos.page.getByTitle("Quầy 01 (M1) · đang dùng SPOS-01").click();
      await pos.page.keyboard.type("M5");
      await pos.page.getByTitle("Quầy 05 (M5)").click();
      await pos.page.keyboard.press("Escape");
      await expect(pos.page.getByTestId("smartpos-counter-elsewhere")).toContainText(
        "M1 đang dùng SPOS-01"
      );
      await shot(pos, "26-admin-shared-edit");
      await pos.page.getByRole("button", { name: "Lưu" }).click();
      await expect(pos.page.getByTestId("smartpos-move-confirm")).toContainText(
        "Quầy 01 (M1): đang dùng SPOS-01"
      );
      expect(pos.state.calls.filter((call) => call.method === "PUT")).toHaveLength(0);
      await shot(pos, "27-admin-shared-move-confirm");
      await pos.page.getByRole("button", { name: "Chuyển quầy" }).click();
      await expect
        .poll(
          () =>
            pos.state.calls.find(
              (call) => call.method === "PUT" && call.path.endsWith("/terminals/SPOS-02")
            )?.body
        )
        .toMatchObject({ posShortNames: ["M4", "M1", "M5"], moveFromOtherTerminals: true });

      await pos.page.getByLabel("Thao tác SPOS-01").click();
      await pos.page
        .locator(".ant-dropdown:not(.ant-dropdown-hidden)")
        .getByText("Sửa", { exact: true })
        .click();
      await expect(pos.page.getByTestId("smartpos-busy-info")).toContainText(
        "Máy đang thanh toán tại Quầy 02"
      );
      await shot(pos, "28-admin-shared-busy");
    },
    state
  );
});

test("SmartPOS dùng chung đang bận ở quầy khác: báo tên quầy, không tạo đơn, không báo mất kết nối", async ({}, testInfo) => {
  const state = createMockState();
  state.orderCreateError = {
    status: 409,
    code: "TERMINAL_BUSY",
    message:
      "Máy SmartPOS đang được sử dụng tại Quầy 01. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác",
    details: { terminalCode: "SPOS-Q3", busyPosShortName: "M1", busyPosName: "Quầy 01" }
  };
  await run(
    testInfo,
    async (pos) => {
      await openScreening(pos);
      await selectSeats(pos);
      await expect(smartPosRadio(pos)).toBeEnabled({ timeout: 15_000 });
      await smartPosRadio(pos).check();
      await pos.page.getByRole("button", { name: /In vé/ }).click();
      const chooser = modal(pos, "Khách thanh toán trên máy bằng:");
      await chooser.getByRole("radio", { name: /Quét mã QR/ }).click();
      await chooser.getByRole("button", { name: /Gửi sang SmartPOS/ }).click();
      await expect
        .poll(() => messages(pos))
        .toContain(
          "Máy SmartPOS đang được sử dụng tại Quầy 01. Vui lòng thử lại sau hoặc chọn phương thức thanh toán khác."
        );
      expect((await messages(pos)).join(" ")).not.toMatch(/[Mm]ất kết nối/);
      await expect(waitingDialog(pos)).toHaveCount(0);
      expect(pos.state.createdOrders).toBe(0);
      expect(requestCalls(pos)).toBe(0);
      await shot(pos, "29-shared-busy-at-order");
    },
    state
  );
});

test("màn hình khách (bản xem tĩnh)", async ({}, testInfo) => {
  test.skip(!SHOTS_DIR, "Chỉ chụp ảnh");
  const state = createMockState();
  state.status = buildStatus("WAITING_PAYMENT");
  await run(
    testInfo,
    async (pos) => {
      // Cửa sổ khách chỉ mở khi có màn hình ngoài: máy chạy test có thể chỉ có một màn hình, nên giả
      // lập thêm một màn hình (chỉ trong tiến trình test) như quầy thật có màn hình phụ.
      await pos.app.evaluate(({ screen }, size) => {
        const displays = screen.getAllDisplays();
        if (displays.length > 1) return;
        const extra = { ...displays[0], id: 990001, bounds: { x: 0, y: 0, ...size } };
        screen.getAllDisplays = () => [...displays, extra];
      }, SIZE);
      await openScreening(pos);
      await sendToSmartPos(pos);
      const customer = await expect
        .poll(() => pos.app.windows().length, { timeout: 15_000 })
        .toBeGreaterThan(1)
        .then(() => pos.app.windows().find((window) => window.url().includes("view=customer")));
      if (!customer) return;
      await customer.setViewportSize(SIZE);
      const visible = await customer
        .getByText("Vui lòng thanh toán trên máy SmartPOS")
        .waitFor({ timeout: 20_000 })
        .then(() => true)
        .catch(() => false);
      testInfo.annotations.push({ type: "customer-display", description: String(visible) });
      if (!visible) return;
      await customer.waitForTimeout(500);
      await customer.screenshot({ path: path.join(SHOTS_DIR!, "25-customer-display.png") });
    },
    state
  );
});

export { messages };
