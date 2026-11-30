/**
 * E2E "Cấu hình giá vé gốc": Electron thật → NestJS local (`scripts/dev/run-local.js`, nhánh
 * feature/revenue-split-base-price) → `CinemaTicketDev`. Chụp màn hình giao diện thật ở 1024×768 và 1920×1080 (sáng/tối).
 *
 * Opt-in, chỉ chạy với backend loopback. Cần `npm run build` trước (Electron chạy bản `out/`).
 * Env:
 *   E2E_REVENUE_SPLIT_API_BASE                     http://127.0.0.1:<port>
 *   E2E_REVENUE_SPLIT_USERNAME / _PASSWORD          tài khoản có quyền revenue_sharing (access, update)
 *   E2E_REVENUE_SPLIT_WRITE=1                      (tùy chọn) bật + lưu 70.000đ qua giao diện. Phiên bản cấu hình được
 *                                                  ghi thật vào DEV: người chạy tự xóa sau khi test.
 *   E2E_REVENUE_SPLIT_FILM                         (tùy chọn) tên phim để lọc tab "Phân chia doanh thu" trước khi chụp.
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

const openConfigTab = async (page: Page) => {
  const loaded = page.waitForResponse((response) =>
    response.url().includes("/api/pos/revenue-split-config")
  );
  await page.getByRole("tab", { name: "Cấu hình giá vé gốc" }).click();
  expect((await loaded).status()).toBe(200);
  await expect(page.getByText("Cách phân bổ doanh thu khi bật")).toBeVisible();
};

test("cấu hình giá vé gốc + bảng phân chia doanh thu (sáng/tối, 1024×768 + 1920×1080)", async () => {
  test.setTimeout(300_000);
  for (const theme of ["light", "dark"] as const) {
    const session = await launch(theme);
    try {
      await login(session.page);
      await openRevenueSharing(session.page);
      await expect(
        session.page.getByRole("columnheader", { name: "Doanh thu tính chia" })
      ).toBeVisible();
      await shotAllSizes(session, `01-revenue-sharing-${theme}`);

      await openConfigTab(session.page);
      await shotAllSizes(session, `02-config-${theme}`);

      const enabled = session.page.getByRole("switch", {
        name: "Tách phụ thu khỏi doanh thu chia"
      });
      if (!(await enabled.isChecked())) await enabled.click();
      await session.page.getByRole("spinbutton", { name: "Giá vé gốc" }).fill("70000");
      await expect(session.page.getByTestId("example-ncc-normal")).toContainText("60.000");
      await expect(session.page.getByTestId("example-owner-vip")).toContainText("35.000");
      await shotAllSizes(session, `03-config-draft-${theme}`);

      if (ALLOW_WRITE && theme === "light") {
        await session.page.getByRole("button", { name: "Lưu cấu hình" }).click();
        const dialog = session.page
          .locator(".ant-modal")
          .filter({ hasText: "Lưu cấu hình giá vé gốc?" });
        await expect(dialog).toBeVisible();
        await shotAllSizes(session, `04-confirm-${theme}`);
        await dialog.getByRole("button", { name: "Lưu" }).click();
        await expect(session.page.getByText(/Đã lưu cấu hình giá vé gốc/)).toBeVisible();
        await expect(session.page.getByTestId("revenue-split-current")).toContainText("Bật");
        await shotAllSizes(session, `05-saved-${theme}`);
      }
    } finally {
      await quit(session);
    }
  }
});
