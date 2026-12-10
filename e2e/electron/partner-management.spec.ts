/**
 * E2E "Quản lý đại lý" (smoke): Electron thật (bản `out/`), backend GIẢ trong tiến trình test bằng `page.route`
 * (không mở cổng mạng, không gọi backend/DB nào). Kiểm tra ở cửa sổ 1024×768:
 * - danh sách đại lý không cuộn ngang;
 * - cấp thông tin kết nối → modal client secret hiện một lần, mặc định che, không đóng bằng Esc, chỉ đóng sau khi
 *   xác nhận; sau khi đóng, secret không còn trong DOM, sessionStorage, localStorage.
 *
 * Chạy: `npx electron-vite build` (hoặc `npm run build`), rồi
 *   PARTNER_E2E=1 [PARTNER_E2E_SHOTS=<thư mục ngoài repo hoặc test-results/...>] \
 *     npx playwright test -c playwright.electron.config.ts e2e/electron/partner-management.spec.ts
 * (Windows/VS Code: bỏ `ELECTRON_RUN_AS_NODE`). Ảnh chỉ chụp khi đặt PARTNER_E2E_SHOTS; không commit ảnh.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
  type Route
} from "@playwright/test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test.skip(process.env.PARTNER_E2E !== "1", "Đặt PARTNER_E2E=1 (cần bản build out/)");
test.setTimeout(180_000);

const MOCK_BASE = "http://127.0.0.1:4598";
const SIZE = { width: 1024, height: 768 };
const SHOTS_DIR = process.env.PARTNER_E2E_SHOTS || "";
/** Secret giả chỉ dùng trong test này. */
const SECRET = "nccs_E2E-ONLY-1b2c3d4e5f60718293a4";

const ACTIONS = (actions: string[]) => Object.fromEntries(actions.map((action) => [action, true]));
const ASSIGNMENTS = [
  {
    permissionKey: "partners",
    actions: ACTIONS(["access", "list", "view", "create", "update", "approve"])
  },
  { permissionKey: "partner_credentials", actions: ACTIONS(["view", "create", "update", "delete"]) }
];

const partner = (id: number, code: string, name: string, status: string) => ({
  id,
  code,
  name,
  status,
  contactName: "Nguyễn Văn Liên Hệ Dài Tên",
  contactEmail: `tech@${code.toLowerCase()}.example.vn`,
  contactPhone: "0901 234 567",
  note: null,
  statusReason: status === "SUSPENDED" ? "Đối soát lệch, tạm dừng bán chờ xử lý" : null,
  statusChangedAt: "2026-12-10T09:00:00+07:00",
  version: 3,
  createdAt: "2026-12-09T08:00:00+07:00",
  createdBy: "admin",
  updatedAt: "2026-12-10T09:00:00+07:00",
  updatedBy: "admin",
  activeCredentialCount: status === "PENDING_INTEGRATION" ? 0 : 1,
  channel: {
    platformDetail: `partner_${code.toLowerCase()}`,
    paymentMethodSystemName: `Payments.Partner.${code}`,
    reportLabel: `Đại lý ${name}`
  }
});

const PARTNERS = [
  partner(8, "ZALOPAY", "ZaloPay", "ACTIVE"),
  partner(9, "SAMPLE_AGENT", "Sample Agent", "PENDING_INTEGRATION"),
  partner(
    10,
    "SAMPLE_TICKET_AGENT_LONG_CODE",
    "Đại lý vé có tên khá dài để thử xuống dòng",
    "SUSPENDED"
  )
];

const credential = (id: number, clientId: string, hint: string) => ({
  id,
  environment: "SANDBOX",
  clientId,
  secretHint: hint,
  status: "ACTIVE",
  usable: true,
  allowedIps: ["203.0.113.10", "198.51.100.0/24", "2001:db8::1"],
  expiresAt: null,
  replacedById: null,
  note: null,
  lastTokenIssuedAt: "2026-12-10T10:42:00+07:00",
  createdAt: "2026-12-09T09:00:00+07:00",
  createdBy: "admin",
  revokedAt: null,
  revokedBy: null,
  revokeReason: null
});

type Session = { app: ElectronApplication; page: Page; unknown: string[] };

const fulfill = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const installMockBackend = async (page: Page, unknown: string[]) => {
  const credentials = [credential(31, "ncc_sbx_zalopay_3f9a12bc", "x9Qa")];
  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== MOCK_BASE) {
      if (/^https?:$/.test(url.protocol)) return route.abort();
      return route.continue();
    }
    const method = request.method();
    const pathname = url.pathname;
    const base = "/api/pos/partners";

    if (pathname === "/api/pos/permissions/staff")
      return fulfill(route, 200, { userId: 1, permissions: ASSIGNMENTS });
    if (/^\/api\/pos\/staff\/\d+$/.test(pathname))
      return fulfill(route, 200, { id: 1, fullname: "Quản trị E2E", username: "e2e" });
    if (pathname === base)
      return fulfill(route, 200, { items: PARTNERS, current: 1, pageSize: 20, total: 3 });
    if (pathname === `${base}/connection-info`)
      return fulfill(route, 200, {
        available: true,
        environment: "SANDBOX",
        baseUrl: "https://partner-sandbox.example.com/api/partner-booking/v2",
        tokenUrl: "https://partner-sandbox.example.com/api/partner-booking/v2/auth/token",
        specVersion: "1.0",
        tokenTtlSeconds: 3600,
        rateLimitPerMinute: 120,
        ipAllowlistEnforced: true
      });
    if (pathname === `${base}/8`) return fulfill(route, 200, PARTNERS[0]);
    if (pathname === `${base}/8/credentials` && method === "GET")
      return fulfill(route, 200, { serverEnvironment: "SANDBOX", items: credentials });
    if (pathname === `${base}/8/credentials` && method === "POST") {
      const issued = { ...credential(32, "ncc_sbx_zalopay_77aa01ff", SECRET.slice(-4)) };
      credentials.unshift(issued);
      return fulfill(route, 201, { credential: issued, clientSecret: SECRET });
    }
    unknown.push(`${method} ${pathname}`);
    return fulfill(route, 404, { statusCode: 404, message: "e2e mock: not found" });
  });
};

const launch = async (): Promise<Session> => {
  const profileDir = await mkdtemp(path.join(os.tmpdir(), "ncc-partner-e2e-"));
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
  await app.evaluate(({ BrowserWindow }, size) => {
    const main = BrowserWindow.getAllWindows()[0];
    main.setKiosk(false);
    main.setFullScreen(false);
    if (main.isMaximized()) main.unmaximize();
    main.setContentBounds({ x: 0, y: 0, width: size.width, height: size.height });
  }, SIZE);
  await page.setViewportSize(SIZE);
  const unknown: string[] = [];
  await installMockBackend(page, unknown);
  await page.evaluate((assignments) => {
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
  }, ASSIGNMENTS);
  return { app, page, unknown };
};

const go = async (session: Session, hash: string) => {
  await session.page.evaluate((target) => {
    window.location.hash = target;
  }, hash);
  await session.page.reload();
  await session.page.setViewportSize(SIZE);
};

const shot = async (page: Page, name: string) => {
  if (!SHOTS_DIR) return;
  await mkdir(SHOTS_DIR, { recursive: true });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS_DIR, `${name}.png`), animations: "disabled" });
};

/** Không có thanh cuộn ngang ở trang và ở bảng (mọi cột vừa 1024px). */
const expectNoHorizontalScroll = async (page: Page) => {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const tables = Array.from(
      document.querySelectorAll<HTMLElement>(".ant-table-body, .ant-table-content")
    );
    return {
      page: doc.scrollWidth - doc.clientWidth,
      tables: tables.map((element) => element.scrollWidth - element.clientWidth)
    };
  });
  expect(overflow.page).toBeLessThanOrEqual(0);
  for (const value of overflow.tables) expect(value).toBeLessThanOrEqual(1);
};

test("list + issue credential with the one-time secret modal at 1024×768", async () => {
  const session = await launch();
  try {
    const { page } = session;
    await go(session, "#/partners");
    await expect(page.getByText("ZaloPay", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Tổng 3 đại lý")).toBeVisible();
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([
      SIZE.width,
      SIZE.height
    ]);
    await expectNoHorizontalScroll(page);
    await shot(page, "01-partners-list-1024x768");

    await go(session, "#/partners/8?tab=connection");
    await expect(page.getByText("ncc_sbx_zalopay_3f9a12bc")).toBeVisible({ timeout: 30_000 });
    await expectNoHorizontalScroll(page);
    await shot(page, "02-partner-connection-1024x768");

    await page.getByRole("button", { name: "Cấp thông tin kết nối" }).click();
    const issueModal = page
      .locator(".ant-modal")
      .filter({ hasText: "Cấp thông tin kết nối cho ZaloPay" });
    await expect(issueModal).toBeVisible();
    await issueModal.getByLabel("Danh sách IP được phép").fill("203.0.113.10");
    await issueModal.getByRole("button", { name: "Cấp thông tin kết nối" }).click();

    const secretModal = page.locator(".ant-modal").filter({ hasText: "CHỈ HIỂN THỊ MỘT LẦN" });
    await expect(secretModal).toBeVisible();
    expect(await page.content()).not.toContain(SECRET);
    await shot(page, "03-secret-modal-masked-1024x768");

    await page.keyboard.press("Escape");
    await expect(secretModal).toBeVisible();
    const closeButton = secretModal.getByRole("button", { name: "Đóng" });
    await expect(closeButton).toBeDisabled();
    await secretModal.getByRole("button", { name: "Hiện" }).click();
    await expect(secretModal.getByTestId("partner-secret-value")).toHaveText(SECRET);
    await secretModal.getByRole("checkbox").check();
    await closeButton.click();
    await expect(secretModal).toHaveCount(0);

    const leaks = await page.evaluate((secret) => {
      const storages = [sessionStorage, localStorage].flatMap((storage) =>
        Object.keys(storage).map((key) => storage.getItem(key) ?? "")
      );
      return {
        dom: document.documentElement.outerHTML.includes(secret),
        storage: storages.some((value) => value.includes(secret)),
        url: window.location.href.includes(secret)
      };
    }, SECRET);
    expect(leaks).toEqual({ dom: false, storage: false, url: false });
    // Màn khác của app có thể gọi API ngoài phạm vi mock; riêng API đại lý phải được mock đủ.
    expect(session.unknown.filter((call) => call.includes("/partners"))).toEqual([]);
  } finally {
    await session.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);
  }
});
