/**
 * E2E "Quản lý khách hàng": Electron thật, backend và CRM thật trên máy này, dữ liệu của bộ UAT trong repo backend
 * (`test/customer-management/uat`, xem `docs/agents/customer-management/04-moi-truong-local.md` mục 5). Các bước ghi dữ
 * liệu nên mỗi lần chạy cần `uat.js reset` trước.
 *
 * Chạy:
 *   npx electron-vite build
 *   CUSTOMER_E2E=1 CUSTOMER_E2E_STAFF=<repo backend>/test/customer-management/uat/staff.local.json \
 *     npx playwright test -c playwright.electron.config.ts e2e/electron/customer-management.spec.ts --trace off
 * Backend khác địa chỉ mặc định: CUSTOMER_E2E_API. Ảnh chỉ chụp khi đặt CUSTOMER_E2E_SHOTS (thư mục ngoài repo).
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from "@playwright/test";
import { readFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const IS_ENABLED = process.env.CUSTOMER_E2E === "1";
const API = process.env.CUSTOMER_E2E_API || "http://127.0.0.1:4024";
const SHOTS = process.env.CUSTOMER_E2E_SHOTS;
const PRINTER = "Máy in giả E2E";
/** Suất chiếu 20:00 ngày mai và hai ghế trống của dữ liệu UAT. */
const SCREENING = { id: 410026, seat: "H11", freeSeat: "K11" };

test.skip(!IS_ENABLED, "Đặt CUSTOMER_E2E=1 (cần bộ UAT của backend đang chạy)");
test.describe.configure({ mode: "serial" });
test.setTimeout(180_000);

const passwords: Record<string, string> = IS_ENABLED
  ? JSON.parse(readFileSync(process.env.CUSTOMER_E2E_STAFF!, "utf8"))
  : {};

interface Customer {
  cardCode: string | null;
  tier: string | null;
  phone: string | null;
  u22: { status: string };
  sync: { status: string };
}

const request = async <T>(method: string, route: string, body?: object, token?: string) => {
  const response = await fetch(`${API}${route}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body && JSON.stringify(body)
  });
  return (await response.json()) as T;
};

const readCustomer = async (id: number) => {
  const { access_token: token } = await request<{ access_token: string }>(
    "POST",
    "/api/pos/staff/login",
    { username: "uat_quanly", password: passwords.uat_quanly }
  );
  return request<Customer>("GET", `/api/pos/customers/${id}`, undefined, token);
};
const expectSynced = (id: number) =>
  expect.poll(async () => (await readCustomer(id)).sync.status, { timeout: 40_000 }).toBe("SYNCED");

const launch = async (username: string) => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "ncc-customer-e2e-"));
  await writeFile(
    path.join(profile, "config.json"),
    JSON.stringify({ apiBaseUrl: API, socketUrl: API.replace(/^http/, "ws"), theme: "light" })
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  const app = await electron.launch({
    args: [
      `--user-data-dir=${profile}`,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
      "."
    ],
    cwd: process.cwd(),
    env
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow, ipcMain }, printer) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setKiosk(false);
    window.setContentBounds({ x: 0, y: 0, width: 1366, height: 768 });
    // Không in ra giấy
    ipcMain.removeHandler("print-tickets");
    ipcMain.handle("print-tickets", () => true);
    ipcMain.removeHandler("get-printers");
    ipcMain.handle("get-printers", () => [
      { name: printer, displayName: printer, isDefault: true }
    ]);
  }, PRINTER);
  await page.evaluate((printer) => {
    const save = (key: string, state: object) =>
      localStorage.setItem(key, JSON.stringify({ state, version: 0 }));
    save("pos-settings", { posName: "E2E Khách hàng", posShortName: "E2EKH" });
    save("printer-storage", { printers: [], selectedPrinter: printer, loading: false });
  }, PRINTER);
  await page.reload();
  await page.getByLabel("Tên đăng nhập").fill(username);
  await page.getByLabel("Mật khẩu").fill(passwords[username]);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/#\/login/, { timeout: 30_000 });
  // Trang chủ tự chuyển tiếp sau đăng nhập: chờ xong rồi mới đi trang khác
  await page.waitForLoadState("networkidle");
  return { app, page };
};

const go = async (page: Page, hash: string) => {
  await page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
};
const openForm = async (page: Page, button: "Thêm khách hàng" | "Sửa hồ sơ") => {
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog.getByLabel("Số điện thoại")).toBeVisible();
  return dialog;
};
const openReview = async (page: Page, name: string) => {
  await go(page, "#/customers/u22-requests");
  await page.getByRole("button", { name: `Xử lý yêu cầu của ${name}` }).click();
  const dialog = page.getByRole("dialog").last();
  await expect(dialog.getByText(name)).toBeVisible();
  return dialog;
};
const approve = async (page: Page, name: string) => {
  const dialog = await openReview(page, name);
  await dialog.getByRole("checkbox").check();
  await dialog.getByRole("button", { name: "Duyệt U22" }).click();
  await expect(page.getByText(`Đã duyệt U22 cho ${name}`)).toBeVisible();
};

const pickSeat = async (page: Page, code: string) => {
  await go(page, `#/plan-screening/${SCREENING.id}`);
  const seat = page.locator(`[data-seat-code="${code}"]`);
  await expect(seat).toBeVisible({ timeout: 30_000 });
  await seat.click();
  await expect(seat).toHaveAttribute("data-seat-selection-state", "confirmed");
};
const openCard = async (page: Page, cardCode: string) => {
  await page.getByRole("button", { name: "Quẹt thẻ VIP" }).click();
  const dialog = page.locator(".ant-modal").filter({ has: page.getByPlaceholder("Nhập số thẻ") });
  await dialog.getByPlaceholder("Nhập số thẻ").fill(cardCode);
  await dialog.getByRole("button", { name: "Tìm kiếm" }).click();
  await expect(dialog.getByText("Hạng thẻ")).toBeVisible();
  return { dialog, u22: dialog.getByRole("radio", { name: /thành viên U22/ }) };
};
const changeLock = async (page: Page, id: number, button: string, reason: string) => {
  await go(page, `#/customers/${id}`);
  await page.getByRole("button", { name: button }).click();
  const dialog = page.getByRole("dialog").last();
  await dialog.getByLabel(/Lý do/).fill(reason);
  await dialog.getByRole("button", { name: /tài khoản$/ }).click();
  await expect(dialog).toBeHidden();
};

test.describe("Quản lý khách hàng", () => {
  let app: ElectronApplication;
  let page: Page;

  const signInAs = async (username: string) => {
    await app?.evaluate((electronApp) => electronApp.app.exit(0)).catch(() => undefined);
    ({ app, page } = await launch(username));
  };

  test.afterEach(async () => {
    const title = test
      .info()
      .title.replace(/[^\p{L}\d]+/gu, "-")
      .slice(0, 60);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${title}.png`) });
  });
  test.afterAll(async () => {
    await app?.evaluate((electronApp) => electronApp.app.exit(0)).catch(() => undefined);
  });

  test("lễ tân tạo khách chỉ với SĐT: có mã thẻ, MEMBER, sang được CRM", async () => {
    await signInAs("uat_letan");
    await go(page, "#/customers");
    const form = await openForm(page, "Thêm khách hàng");
    await form.getByLabel("Số điện thoại").fill("0912 345 601");
    await form.getByLabel("Họ và tên").fill("Phan Thị Uyên");
    await form.getByRole("button", { name: "Thêm khách hàng" }).click();

    await expect(page).toHaveURL(/#\/customers\/\d+$/);
    const id = Number(page.url().split("/").pop());
    expect(await readCustomer(id)).toMatchObject({
      tier: "MEMBER",
      cardCode: expect.stringMatching(/^\d{13}$/)
    });
    await expectSynced(id);
    for (const name of ["Sửa hồ sơ", "Đồng bộ lại", "Duyệt U22"])
      await expect(page.getByRole("button", { name })).toHaveCount(0);
    await expect(page.getByRole("tab", { name: "Đồng bộ CRM" })).toHaveCount(0);
  });

  test("SĐT của khách khác, gõ dạng +84: chỉ ra khách đó và không tạo mới", async () => {
    await go(page, "#/customers");
    const form = await openForm(page, "Thêm khách hàng");
    await form.getByLabel("Họ và tên").fill("Người Trùng Số");
    await form.getByLabel("Số điện thoại").fill("+84 912 000 003");
    await form.getByLabel("Email").click();
    await expect(form.getByText(/đang là của Lê Hoàng Cường/)).toBeVisible();
    await form.getByRole("button", { name: "Thêm khách hàng" }).click();

    await expect(form.getByText("Số điện thoại này đã có khách hàng sử dụng.")).toBeVisible();
  });

  test("cấp mã thẻ và bổ sung SĐT cho khách cũ: mã thẻ không đổi, khách sang được CRM", async () => {
    await signInAs("uat_quanly");
    await go(page, "#/customers/8");
    await page.getByRole("button", { name: "Cấp mã thẻ" }).click();
    await expect(page.getByText("Đã cấp mã thẻ")).toBeVisible();
    const { cardCode } = await readCustomer(8);

    const form = await openForm(page, "Sửa hồ sơ");
    await form.getByLabel("Số điện thoại").fill("0912000008");
    await form.getByRole("button", { name: "Lưu" }).click();
    await expectSynced(8);

    expect(await readCustomer(8)).toMatchObject({ cardCode, phone: "0912000008", tier: "MEMBER" });
  });

  test("duyệt U22: khách VIP vẫn là VIP, khách MEMBER lên U22, mã thẻ không đổi", async () => {
    const before = [await readCustomer(11), await readCustomer(9)];
    await approve(page, "Dương Bảo Ngọc");
    await approve(page, "Đỗ Gia Minh");

    expect([await readCustomer(11), await readCustomer(9)]).toMatchObject([
      { tier: "VIP", u22: { status: "ACTIVE" }, cardCode: before[0].cardCode },
      { tier: "U22", u22: { status: "ACTIVE" }, cardCode: before[1].cardCode }
    ]);
  });

  test("từ chối khách đã đủ 22 tuổi, và khoá nút duyệt khi CCCD đã có thẻ U22", async () => {
    let dialog = await openReview(page, "Lý Hải Phong");
    await expect(dialog.getByRole("button", { name: "Duyệt U22" })).toBeDisabled();
    await dialog.getByRole("button", { name: "Từ chối" }).click();
    await expect(dialog.getByRole("button", { name: "Từ chối yêu cầu" })).toBeDisabled();
    await dialog.getByText("Đã đủ 22 tuổi", { exact: true }).click();
    await dialog.getByRole("button", { name: "Từ chối yêu cầu" }).click();
    await expect(page.getByText("Đã từ chối yêu cầu U22 của Lý Hải Phong")).toBeVisible();

    dialog = await openReview(page, "Trịnh Diễm Quỳnh");
    await expect(dialog.getByText(/đã được duyệt U22 ở khách hàng khác/)).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Duyệt U22" })).toBeDisabled();
    await page.keyboard.press("Escape");
  });

  test("khách bị CRM từ chối vì trùng SĐT: sửa SĐT thì tự đồng bộ", async () => {
    await go(page, "#/customers/15?tab=sync");
    await expect(page.getByText("Cần xử lý").first()).toBeVisible();
    const form = await openForm(page, "Sửa hồ sơ");
    await form.getByLabel("Số điện thoại").fill("0912000015");
    await form.getByRole("button", { name: "Lưu" }).click();

    await expectSynced(15);
    await expect(page.getByText("Tạo mới trên CRM")).toBeVisible();
  });

  test("bán vé: VIP có ưu đãi U22 mua giá U22, VIP không có thì không", async () => {
    await pickSeat(page, SCREENING.seat);

    const vip = await openCard(page, "1700000000003");
    await expect(vip.u22).toBeDisabled();
    await page.keyboard.press("Escape");
    await expect(vip.dialog).toBeHidden();

    const vipWithU22 = await openCard(page, "1700000000011");
    await expect(vipWithU22.dialog.getByText(/Giá vé U22 của suất chiếu này/)).toBeVisible();
    await vipWithU22.u22.check();
    const created = page.waitForResponse(
      (response) =>
        response.url() === `${API}/api/pos/order` && response.request().method() === "POST"
    );
    await vipWithU22.dialog.getByRole("button", { name: "Đồng ý" }).click();

    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).toMatchObject({
      voucherCode: "U22Ticket",
      memberCardCode: "1700000000011"
    });
    expect((await readCustomer(11)).tier).toBe("VIP");
  });

  test("khóa tài khoản: thẻ không dùng được ở màn bán vé, mở khóa thì dùng lại, mã thẻ và hạng giữ nguyên", async () => {
    const before = await readCustomer(3);
    await changeLock(page, 3, "Khóa tài khoản", "Khách báo mất thẻ");
    await expect(page.getByText(/Tài khoản bị khóa lúc .* Lý do: Khách báo mất thẻ/)).toBeVisible();

    await pickSeat(page, SCREENING.freeSeat);
    const locked = await openCard(page, "1700000000003");
    await expect(locked.dialog.getByText(/Tài khoản này đang bị khóa/)).toBeVisible();
    await expect(locked.dialog.getByRole("button", { name: "Đồng ý" })).toBeDisabled();
    await page.keyboard.press("Escape");

    await changeLock(page, 3, "Mở khóa", "Đã xác minh");
    await pickSeat(page, SCREENING.freeSeat);
    const unlocked = await openCard(page, "1700000000003");
    await expect(unlocked.dialog.getByRole("button", { name: "Đồng ý" })).toBeEnabled();
    const { cardCode, tier } = await readCustomer(3);
    expect({ cardCode, tier }).toEqual({ cardCode: before.cardCode, tier: before.tier });
  });
});
