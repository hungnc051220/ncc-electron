/**
 * E2E "Phân nhóm quyền người dùng – Ứng dụng Check-in": Electron thật ở 1024x768, backend NestJS chạy local trỏ DB DEV
 * (repo backend, `scripts/dev/checkin-app-e2e.js`: nhóm "QA-CHECKIN …" và tài khoản QA đã tạo bằng `setup`).
 *
 * Chạy (backend local cổng 4100, xem docs/agents/checkin-app-notifications/04-qa-report.md của repo backend):
 *   npx electron-vite build
 *   CHECKIN_E2E=1 CHECKIN_E2E_QA_ENV=<repo backend>/.checkin-app-qa.env \
 *     CHECKIN_E2E_LEGACY_APP_DIR=<worktree POS bản cũ đã build, không có 2 quyền Check-in> \
 *     npx playwright test -c playwright.electron.config.ts e2e/electron/checkin-app-permissions.spec.ts --trace off
 * Backend khác địa chỉ mặc định: CHECKIN_E2E_API. Ảnh chỉ chụp khi đặt CHECKIN_E2E_SHOTS (thư mục ngoài repo).
 * Mật khẩu chỉ đọc từ file QA (gitignored), không in ra.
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

const IS_ENABLED = process.env.CHECKIN_E2E === "1";
const API = process.env.CHECKIN_E2E_API || "http://127.0.0.1:4100";
const SHOTS = process.env.CHECKIN_E2E_SHOTS;
const LEGACY_DIR = process.env.CHECKIN_E2E_LEGACY_APP_DIR;
const ROLE_NAME = "QA-CHECKIN Lịch chiếu";
const GROUP_ROW = "group:Ứng dụng Check-in";
const SCHEDULE = "checkin_app_schedule";
const CHECKIN = "checkin_app_checkin";
/** Cột ô chọn: Chọn tất, rồi Truy cập. */
const ACCESS = 1;
const SIZE = { width: 1024, height: 768 };

test.skip(!IS_ENABLED, "Đặt CHECKIN_E2E=1 (cần backend local trỏ DEV và tài khoản QA Check-in)");
test.describe.configure({ mode: "serial" });
test.setTimeout(240_000);

const qa: Record<string, string> = IS_ENABLED
  ? Object.fromEntries(
      readFileSync(process.env.CHECKIN_E2E_QA_ENV!, "utf8")
        .split(/\r?\n/)
        .filter((line) => /^[A-Z0-9_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])
    )
  : {};
const ADMIN = qa.QA_ADMIN_USERNAME || "admin";

interface RolePermissions {
  roleId: number;
  permissions: { permissionKey: string; actions: Record<string, boolean> }[];
}

const request = async <T>(method: string, route: string, body?: object, token?: string) => {
  const response = await fetch(`${API}${route}`, {
    method,
    headers: {
      ...(body ? { "Content-Type": "application/json" } : {}),
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: body && JSON.stringify(body)
  });
  return (await response.json()) as T;
};

const adminToken = async () =>
  (
    await request<{ access_token: string }>("POST", "/api/pos/staff/login", {
      username: ADMIN,
      password: qa.QA_ADMIN_PASSWORD
    })
  ).access_token;

const roleId = async (token: string): Promise<number> => {
  const roles = await request<
    { id: number; name: string }[] | { data: { id: number; name: string }[] }
  >("GET", "/api/pos/customer-role", undefined, token);
  const list = Array.isArray(roles) ? roles : roles.data;
  return list.find((role) => role.name === ROLE_NAME)!.id;
};

/** Quyền đã lưu của nhóm QA, đọc thẳng từ backend (không qua UI). */
const storedAccess = async (key: string): Promise<boolean | undefined> => {
  const token = await adminToken();
  const id = await roleId(token);
  const [role] = await request<RolePermissions[]>(
    "POST",
    "/api/pos/permissions/roles",
    { roleIds: [id] },
    token
  );
  return role?.permissions.find((item) => item.permissionKey === key)?.actions.access;
};

const setStored = async (grants: Record<string, boolean>) => {
  const token = await adminToken();
  await request(
    "POST",
    "/api/pos/permissions/roles/update",
    [
      {
        roleId: await roleId(token),
        permissions: Object.entries(grants).map(([permissionKey, access]) => ({
          permissionKey,
          actions: { access }
        }))
      }
    ],
    token
  );
};

const launch = async (cwd: string): Promise<{ app: ElectronApplication; page: Page }> => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "ncc-checkin-e2e-"));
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
    cwd,
    env
  });
  const page = await app.firstWindow();
  await app.evaluate(({ BrowserWindow }, size) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setKiosk(false);
    window.setContentBounds({ x: 0, y: 0, ...size });
  }, SIZE);
  await page.evaluate(() =>
    localStorage.setItem(
      "pos-settings",
      JSON.stringify({ state: { posName: "E2E Check-in", posShortName: "E2ECI" }, version: 0 })
    )
  );
  await page.reload();
  await page.getByLabel("Tên đăng nhập").fill(ADMIN);
  await page.getByLabel("Mật khẩu").fill(qa.QA_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/#\/login/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");
  return { app, page };
};

const openRole = async (page: Page) => {
  await page.evaluate(() => {
    window.location.hash = "#/user-roles";
  });
  await page.getByRole("menuitem", { name: ROLE_NAME }).click();
  // Ma trận đã tải khi dòng quyền "films" có mặt
  await expect(page.locator('tr[data-row-key="films"]')).toBeVisible({ timeout: 30_000 });
};

const accessBox = (page: Page, rowKey: string) =>
  page.locator(`tr[data-row-key="${rowKey}"]`).locator('input[type="checkbox"]').nth(ACCESS);

const save = async (page: Page) => {
  await page.getByRole("button", { name: "Lưu thay đổi" }).click();
  await expect(page.getByText("Lưu thông tin quyền người dùng thành công").last()).toBeVisible();
};

/** App POS chặn đóng cửa sổ thông thường: thoát hẳn tiến trình như các spec Electron khác. */
const quit = (app: ElectronApplication) =>
  app.evaluate((electronApp) => electronApp.app.exit(0)).catch(() => undefined);

const shot = async (page: Page, name: string) => {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
};

test.beforeAll(async () => {
  // Trạng thái đầu của nhóm QA: có Lịch chiếu, không có Check-in
  await setStored({ [SCHEDULE]: true, [CHECKIN]: false });
});

test("POS mới ở 1024x768: nhóm Ứng dụng Check-in, cấp / thu hồi Check-in, lưu và tải lại", async () => {
  const { app, page } = await launch(process.cwd());
  try {
    await openRole(page);
    const size = await page.evaluate(() => ({
      width: window.innerWidth,
      height: window.innerHeight,
      overflowX: document.documentElement.scrollWidth - window.innerWidth
    }));
    expect(size).toEqual({ ...SIZE, overflowX: 0 });

    const group = page.locator(`tr[data-row-key="${GROUP_ROW}"]`);
    await group.scrollIntoViewIfNeeded();
    await expect(group).toContainText("Ứng dụng Check-in");
    await expect(page.locator(`tr[data-row-key="${SCHEDULE}"]`)).toContainText("Lịch chiếu");
    await expect(page.locator(`tr[data-row-key="${CHECKIN}"]`)).toContainText("Check-in");
    await expect(accessBox(page, SCHEDULE)).toBeChecked();
    await expect(accessBox(page, CHECKIN)).not.toBeChecked();
    // Các ô hành động khác của hai quyền không dùng được
    await expect(
      page
        .locator(`tr[data-row-key="${CHECKIN}"]`)
        .locator('input[type="checkbox"]')
        .nth(ACCESS + 1)
    ).toBeDisabled();
    const saveBox = await page.getByRole("button", { name: "Lưu thay đổi" }).boundingBox();
    expect(saveBox && saveBox.x + saveBox.width <= SIZE.width).toBe(true);
    await shot(page, "01-user-roles-checkin-group-1024x768");

    await accessBox(page, CHECKIN).check();
    await save(page);
    await expect.poll(() => storedAccess(CHECKIN)).toBe(true);
    expect(await storedAccess(SCHEDULE)).toBe(true);

    await page.reload();
    await page.waitForLoadState("networkidle");
    await openRole(page);
    await page.locator(`tr[data-row-key="${GROUP_ROW}"]`).scrollIntoViewIfNeeded();
    await expect(accessBox(page, CHECKIN)).toBeChecked();
    await shot(page, "02-after-save-reload-1024x768");

    await accessBox(page, CHECKIN).uncheck();
    await save(page);
    await expect.poll(() => storedAccess(CHECKIN)).toBe(false);
    expect(await storedAccess(SCHEDULE)).toBe(true);
  } finally {
    await quit(app);
  }
});

test("POS bản cũ (không biết 2 quyền Check-in) lưu ma trận: quyền Check-in đã cấp vẫn còn", async () => {
  test.skip(!LEGACY_DIR, "Đặt CHECKIN_E2E_LEGACY_APP_DIR (worktree POS bản cũ đã build)");
  await setStored({ [SCHEDULE]: true, [CHECKIN]: true });
  const { app, page } = await launch(LEGACY_DIR!);
  try {
    await openRole(page);
    await expect(page.locator(`tr[data-row-key="${GROUP_ROW}"]`)).toHaveCount(0);
    await shot(page, "03-legacy-pos-user-roles-1024x768");
    await save(page);
    expect(await storedAccess(SCHEDULE)).toBe(true);
    expect(await storedAccess(CHECKIN)).toBe(true);
  } finally {
    await quit(app);
    await setStored({ [SCHEDULE]: true, [CHECKIN]: false });
  }
});
