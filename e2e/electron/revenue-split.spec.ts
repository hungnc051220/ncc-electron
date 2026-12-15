/**
 * E2E "Cấu hình phân chia doanh thu" (trước 15/12/2026: "Cấu hình phụ thu vé") + báo cáo phân chia doanh thu + Lịch sử hoạt động: Electron thật → NestJS local
 * (`scripts/dev/run-local.js`) → `CinemaTicketDev`. Chụp màn hình giao diện thật ở 1024×768 và 1920×1080 (sáng/tối).
 *
 * Opt-in, chỉ chạy với backend loopback. Cần `npm run build` trước (Electron chạy bản `out/`).
 * Env:
 *   E2E_REVENUE_SPLIT_API_BASE                     http://127.0.0.1:<port>
 *   E2E_REVENUE_SPLIT_USERNAME / _PASSWORD          tài khoản có quyền ticket_surcharge_config (access, update),
 *                                                  revenue_sharing (access) và access_history (access)
 *   E2E_REVENUE_SPLIT_WRITE=1                      (tùy chọn) lưu cấu hình qua giao diện: bật phân chia 75.000đ + bật
 *                                                  phụ thu U22, rồi kiểm tra Lịch sử hoạt động. Phiên bản cấu hình và
 *                                                  dòng log được ghi thật vào DEV: người chạy tự dọn sau khi test.
 *
 * Ảnh lưu ở `test-results/revenue-split/` (git-ignore).
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page
} from "@playwright/test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_BASE = process.env.E2E_REVENUE_SPLIT_API_BASE || "";
const ACCOUNT = {
  username: process.env.E2E_REVENUE_SPLIT_USERNAME,
  password: process.env.E2E_REVENUE_SPLIT_PASSWORD
};
const ALLOW_WRITE = process.env.E2E_REVENUE_SPLIT_WRITE === "1";
const OUT_DIR = path.join("test-results", "revenue-split");
const SIZES = [
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1920x1080", width: 1920, height: 1080 }
];

const isConfigured =
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API_BASE) &&
  Boolean(ACCOUNT.username && ACCOUNT.password);

test.skip(!isConfigured, "Chỉ chạy khi cấu hình backend local (E2E_REVENUE_SPLIT_*)");
test.describe.configure({ mode: "serial" });

type Session = { app: ElectronApplication; page: Page };

const launch = async (theme: "light" | "dark"): Promise<Session> => {
  const profileDir = await mkdtemp(path.join(os.tmpdir(), "ncc-revenue-split-e2e-"));
  // Profile riêng: config.json trỏ backend local, không đụng cấu hình máy thật.
  await writeFile(
    path.join(profileDir, "config.json"),
    JSON.stringify({ apiBaseUrl: API_BASE, socketUrl: API_BASE.replace(/^http/, "ws"), theme })
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: [`--user-data-dir=${profileDir}`, "."],
    cwd: process.cwd(),
    env
  });
  return { app, page: await app.firstWindow() };
};

const quit = (session: Session) =>
  session.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);

const resize = async (session: Session, width: number, height: number) => {
  for (let attempt = 0; attempt < 20; attempt++) {
    const bounds = await session.app.evaluate(
      ({ BrowserWindow }, size) => {
        const window = BrowserWindow.getAllWindows().find(
          (item) => !item.webContents.getURL().includes("view=customer")
        )!;
        if (window.isKiosk()) window.setKiosk(false);
        if (window.isFullScreen()) window.setFullScreen(false);
        if (window.isMaximized()) window.unmaximize();
        window.setContentBounds({ x: 0, y: 0, width: size.width, height: size.height });
        return window.getContentBounds();
      },
      { width, height }
    );
    await session.page.waitForTimeout(300);
    const viewport = await session.page.evaluate(() => [window.innerWidth, window.innerHeight]);
    if (bounds.width === width && bounds.height === height && viewport[0] === width) return;
  }
  throw new Error(`Không đổi được cửa sổ về ${width}×${height}`);
};

const shotAllSizes = async (session: Session, name: string) => {
  await mkdir(OUT_DIR, { recursive: true });
  for (const size of SIZES) {
    await resize(session, size.width, size.height);
    await session.page.screenshot({ path: path.join(OUT_DIR, `${name}-${size.name}.png`) });
  }
};

const login = async (page: Page) => {
  await expect(page.getByRole("heading", { name: "Chào mừng trở lại" })).toBeVisible({
    timeout: 60000
  });
  await page.getByLabel("Tên đăng nhập").fill(ACCOUNT.username!);
  await page.getByLabel("Mật khẩu").fill(ACCOUNT.password!);
  const permissionsLoaded = page.waitForResponse(
    (response) => response.url().includes("/api/pos/permissions/staff") && response.ok(),
    { timeout: 60000 }
  );
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/#\/login/, { timeout: 30000 });
  await permissionsLoaded;
  await page.waitForTimeout(500);
};

const openRevenueSharing = async (page: Page) => {
  const listed = page.waitForResponse((response) =>
    response.url().includes("/api/reports/revenue-sharing")
  );
  await page.evaluate(() => {
    window.location.hash = "#/revenue-sharing";
  });
  expect((await listed).ok()).toBe(true);
};

/** Menu "Quản lý danh sách": "Cấu hình phân chia doanh thu" nằm ngay dưới "Danh sách giá vé", mở trang riêng. */
const openSurchargeConfigFromMenu = async (page: Page) => {
  await page.getByRole("menuitem", { name: "Quản lý danh sách" }).click();
  const items = page.locator(".ant-menu-submenu-popup .ant-menu-item");
  await expect(items.filter({ hasText: "Cấu hình phân chia doanh thu" })).toBeVisible();
  const labels = (await items.allInnerTexts()).map((text) => text.trim());
  const priceIndex = labels.indexOf("Danh sách giá vé");
  expect(priceIndex).toBeGreaterThanOrEqual(0);
  expect(labels[priceIndex + 1]).toBe("Cấu hình phân chia doanh thu");
  const loaded = page.waitForResponse((response) =>
    response.url().includes("/api/pos/revenue-split-config")
  );
  await items.filter({ hasText: "Cấu hình phân chia doanh thu" }).click();
  expect((await loaded).status()).toBe(200);
  await expect(page).toHaveURL(/#\/ticket-surcharge-config/);
  await expect(page.getByTestId("revenue-split-group")).toBeVisible();
  await expect(page.getByTestId("u22-surcharge-group")).toBeVisible();
};

const setSwitch = async (page: Page, name: string, checked: boolean) => {
  const control = page.getByRole("switch", { name });
  if ((await control.isChecked()) !== checked) await control.click();
};

const openActivityLogFiltered = async (page: Page) => {
  await page.evaluate(() => {
    window.location.hash = "#/access-history";
  });
  await page.getByRole("button", { name: /^Bộ lọc/ }).click();
  const filter = page.locator(".ant-modal").filter({ hasText: "Loại dữ liệu" });
  await filter.getByLabel("Loại dữ liệu").click();
  // Danh sách ảo của Select: đi xuống bằng phím đến lựa chọn (như người dùng), không phụ thuộc vị trí.
  const active = page.locator(".ant-select-dropdown:visible .ant-select-item-option-active");
  for (let step = 0; step < 60; step++) {
    if ((await active.textContent())?.trim() === "Cấu hình phân chia doanh thu") break;
    await page.keyboard.press("ArrowDown");
  }
  await expect(active).toHaveText("Cấu hình phân chia doanh thu");
  await page.keyboard.press("Enter");
  const listed = page.waitForResponse(
    (response) =>
      response.url().includes("/audit-log") && response.url().includes("RevenueSplitConfig")
  );
  await filter.getByRole("button", { name: "Tìm kiếm" }).click();
  expect((await listed).ok()).toBe(true);
};

/** Ngày theo giờ VN (YYYY-MM-DD) cách hôm nay `days` ngày. */
const vnDay = (days: number) =>
  new Date(Date.now() + 7 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);
const toDisplayDay = (day: string) => day.split("-").reverse().join("/");

const pickStartDay = async (page: Page, day: string) => {
  const input = page.getByTestId("revenue-split-group").locator(".ant-picker input");
  await input.click();
  await input.press("Control+a");
  await input.fill(toDisplayDay(day));
  await input.press("Enter");
  await expect(input).toHaveValue(toDisplayDay(day));
};

test("cấu hình phân chia doanh thu: lên lịch, hủy lịch, lịch sử hoạt động (sáng/tối, 1024×768 + 1920×1080)", async () => {
  test.setTimeout(400_000);
  const tomorrow = vnDay(1);
  for (const theme of ["dark", "light"] as const) {
    const session = await launch(theme);
    const { page } = session;
    try {
      await login(page);
      await openRevenueSharing(page);
      await expect(page.getByRole("columnheader", { name: "Doanh thu tính chia" })).toBeVisible();
      await expect(page.getByRole("tab", { name: /Cấu hình/ })).toHaveCount(0);
      await shotAllSizes(session, `01-revenue-sharing-${theme}`);

      await openSurchargeConfigFromMenu(page);
      await resize(session, 1024, 768);
      // Cả hai công tắc thấy ngay khi vào màn (không cần cuộn) ở 1024×768.
      for (const name of ["Phân chia doanh thu phụ thu", "Phụ thu cho vé U22"]) {
        const box = await page.getByRole("switch", { name }).boundingBox();
        expect(box && box.y + box.height <= 768).toBe(true);
      }
      await expect(page.getByTestId("revenue-split-status")).toHaveText("Đang tắt");
      await shotAllSizes(session, `02-config-${theme}`);

      await setSwitch(page, "Phân chia doanh thu phụ thu", true);
      await page.getByRole("spinbutton", { name: "Giá vé gốc" }).fill("75000");
      await pickStartDay(page, tomorrow);
      await page.getByRole("button", { name: "Xem ví dụ" }).click();
      await expect(page.getByTestId("example-ncc-normal")).toContainText("57.500");
      await shotAllSizes(session, `03-config-draft-${theme}`);
      await page.keyboard.press("Escape");

      if (!ALLOW_WRITE || theme !== "light") {
        // Lượt chỉ xem: kiểm tra hộp xác nhận cả U22 (không lưu, giá bán U22 không đổi).
        await setSwitch(page, "Phụ thu cho vé U22", true);
        await page.getByRole("button", { name: "Lưu cấu hình" }).click();
        const dialog = page
          .locator(".ant-modal")
          .filter({ hasText: "Lưu cấu hình phân chia doanh thu?" });
        await expect(dialog.getByTestId("surcharge-config-changes")).toContainText(
          "Thao tác: Lên lịch áp dụng"
        );
        await expect(dialog.getByTestId("surcharge-config-changes")).toContainText(
          "Phụ thu cho vé U22: Tắt → Bật"
        );
        await shotAllSizes(session, `04-confirm-${theme}`);
        await dialog.getByRole("button", { name: "Hủy" }).click();
        continue;
      }

      await page.getByRole("button", { name: "Lưu cấu hình" }).click();
      const dialog = page
        .locator(".ant-modal")
        .filter({ hasText: "Lưu cấu hình phân chia doanh thu?" });
      await expect(dialog.getByTestId("surcharge-config-changes")).toContainText(
        `Ngày bắt đầu áp dụng`
      );
      await expect(dialog.getByTestId("surcharge-config-changes")).toContainText(
        toDisplayDay(tomorrow)
      );
      await shotAllSizes(session, `04-confirm-${theme}`);
      await dialog.getByRole("button", { name: "Lưu" }).click();
      await expect(page.getByText("Đã lưu cấu hình phân chia doanh thu.")).toBeVisible();
      await expect(page.getByTestId("revenue-split-status")).toHaveText(
        `Chờ áp dụng từ ${toDisplayDay(tomorrow)}`
      );
      await shotAllSizes(session, `05-pending-${theme}`);

      // Hủy lịch: tắt công tắc (cấu hình hiện hành đang tắt) rồi lưu.
      await setSwitch(page, "Phân chia doanh thu phụ thu", false);
      await page.getByRole("button", { name: "Lưu cấu hình" }).click();
      const cancelDialog = page
        .locator(".ant-modal")
        .filter({ hasText: "Lưu cấu hình phân chia doanh thu?" });
      await expect(cancelDialog.getByTestId("surcharge-config-changes")).toContainText(
        "Thao tác: Hủy lịch chờ áp dụng"
      );
      await cancelDialog.getByRole("button", { name: "Lưu" }).click();
      await expect(page.getByTestId("revenue-split-status")).toHaveText("Đang tắt");
      await shotAllSizes(session, `06-cancelled-${theme}`);

      await openActivityLogFiltered(page);
      const rows = page.locator(".ant-table-tbody tr.ant-table-row");
      await expect(rows.nth(0)).toContainText("Hủy lịch chờ áp dụng");
      await expect(rows.nth(1)).toContainText("Lên lịch áp dụng");
      await expect(rows.nth(1)).toContainText(`Ngày bắt đầu áp dụng`);
      await expect(rows.nth(1)).toContainText(toDisplayDay(tomorrow));
      await shotAllSizes(session, `07-activity-log-${theme}`);
      await rows
        .nth(1)
        .getByRole("button", { name: /Xem chi tiết hoạt động/ })
        .click();
      const drawer = page.getByRole("dialog");
      await expect(drawer).toContainText("Giá vé gốc");
      await expect(drawer).toContainText("75.000đ");
      await expect(drawer).toContainText(toDisplayDay(tomorrow));
      await shotAllSizes(session, `08-activity-log-detail-${theme}`);
    } finally {
      await quit(session);
    }
  }
});
