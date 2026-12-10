/**
 * E2E "Quản lý đại lý" (smoke, hợp đồng HMAC + bảo mật kết nối): Electron thật, backend GIẢ trong tiến trình test bằng
 * `page.route` (không mở cổng mạng, không gọi backend/DB nào). Cửa sổ 1024×768:
 * 1. danh sách không cuộn ngang, nhãn "Đã khoá kết nối"; thêm đại lý: trùng mã (409) → sửa mã → bấm lại → tạo được;
 * 2. Bảo mật kết nối: cấp API Key có ngày hết hạn → Secret Key hiện một lần (che sẵn, không đóng bằng Esc, chỉ đóng
 *    sau khi xác nhận; đóng xong không còn trong DOM / storage / URL); sửa IP Whitelist + giới hạn request;
 * 3. Hoạt động & trạng thái: khoá kết nối (câu ảnh hưởng nguyên văn + số đơn đang giữ ghế) → băng "Đã khoá kết nối"
 *    → mở khoá; Hướng dẫn kết nối.
 *
 * Chạy (bản build riêng để không ghi đè `out/` của phiên dev):
 *   npx electron-vite build --outDir out-e2e-partners
 *   PARTNER_E2E=1 PARTNER_E2E_APP_DIR=out-e2e-partners \
 *     npx playwright test -c playwright.electron.config.ts e2e/electron/partner-management.spec.ts --trace off
 * Thư mục build cần `package.json` có `"main": "main/index.js"` (spec tự tạo nếu thiếu). Xoá thư mục build và
 * `test-results` sau khi chạy. Ảnh chỉ chụp khi đặt PARTNER_E2E_SHOTS (thư mục ngoài repo); không commit ảnh.
 * Windows/VS Code: spec tự bỏ `ELECTRON_RUN_AS_NODE`, `ELECTRON_RENDERER_URL`.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
  type Route
} from "@playwright/test";
import { existsSync } from "node:fs";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

test.skip(process.env.PARTNER_E2E !== "1", "Đặt PARTNER_E2E=1 (cần bản build)");
test.setTimeout(180_000);

const MOCK_BASE = "http://127.0.0.1:4598";
const SIZE = { width: 1024, height: 768 };
const SHOTS_DIR = process.env.PARTNER_E2E_SHOTS || "";
const APP_DIR = process.env.PARTNER_E2E_APP_DIR || ".";
/** Secret giả chỉ dùng trong test này. */
const SECRET = "nccs_E2E-ONLY-1b2c3d4e5f60718293a4";
const API_KEY = "ncc_sbx_zalopay_3f9a12bc";
const NEW_API_KEY = "ncc_sbx_zalopay_77aa01ff";
const BASE_URL = "https://partner-sandbox.example.com/api/partner-booking/v2";
const PARTNERS_API = "/api/pos/partners";

const ACTIONS = (actions: string[]) => Object.fromEntries(actions.map((action) => [action, true]));
const ASSIGNMENTS = [
  {
    permissionKey: "partners",
    actions: ACTIONS(["access", "list", "view", "create", "update", "approve"])
  },
  { permissionKey: "partner_credentials", actions: ACTIONS(["view", "create", "update", "delete"]) }
];

type Json = Record<string, unknown>;

const partner = (id: number, code: string, name: string, status: string, extra: Json = {}) => ({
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
  licensedDomains: [`${code.toLowerCase()}.example.vn`],
  redistributionAllowed: false,
  redistributionNote: null,
  ipWhitelistEnabled: true,
  allowedIps: ["203.0.113.10", "198.51.100.0/24"],
  ipWhitelistNote: null,
  connectionLocked: false,
  connectionLockReason: null,
  connectionLockedAt: null,
  connectionLockedBy: null,
  rateLimitPerMinute: null,
  effectiveRateLimitPerMinute: 120,
  lastAccessAt: status === "ACTIVE" ? "2026-12-10T10:40:00+07:00" : null,
  pendingOrderCount: status === "ACTIVE" ? 2 : 0,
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
  },
  ...extra
});

const credential = (id: number, apiKey: string, extra: Json = {}) => ({
  id,
  environment: "SANDBOX",
  apiKey,
  secretHint: "x9Qa",
  status: "ACTIVE",
  state: "ACTIVE",
  usable: true,
  expiresAt: null,
  replacedById: null,
  note: null,
  lastUsedAt: "2026-12-10T10:40:00+07:00",
  lastUsedIp: "203.0.113.10",
  createdAt: "2026-12-09T09:00:00+07:00",
  createdBy: "admin",
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  ...extra
});

const CONNECTION_INFO = {
  available: true,
  unavailableReason: null,
  environment: "SANDBOX",
  baseUrl: BASE_URL,
  specVersion: "2.0",
  signatureAlgorithm: "NCC-HMAC-SHA256",
  maxClockSkewSeconds: 300,
  defaultRateLimitPerMinute: 120
};

interface MockBackend {
  partners: Map<number, Json>;
  calls: { method: string; path: string; body: unknown }[];
  unknown: string[];
}

type Session = { app: ElectronApplication; page: Page; mock: MockBackend };

const fulfill = (route: Route, status: number, body: unknown) =>
  route.fulfill({ status, contentType: "application/json", body: JSON.stringify(body) });

const PARTNER_ROUTE = new RegExp(`^${PARTNERS_API}/(\\d+)(/.*)?$`);

/** Backend giả có trạng thái: ghi nhận body đã gửi để kiểm tra, tăng `version` như backend thật. */
const installMockBackend = async (page: Page): Promise<MockBackend> => {
  const mock: MockBackend = {
    partners: new Map(
      [
        partner(8, "ZALOPAY", "ZaloPay", "ACTIVE"),
        partner(9, "SAMPLE_AGENT", "Sample Agent", "PENDING_INTEGRATION"),
        partner(
          10,
          "SAMPLE_TICKET_AGENT_LONG_CODE",
          "Đại lý vé có tên khá dài để thử xuống dòng",
          "SUSPENDED",
          {
            connectionLocked: true,
            connectionLockReason: "Nghi lộ Secret Key",
            connectionLockedAt: "2026-12-10T11:00:00+07:00",
            connectionLockedBy: "secops"
          }
        )
      ].map((item) => [item.id, item as Json])
    ),
    calls: [],
    unknown: []
  };
  const credentials = [credential(31, API_KEY)];

  await page.route("**/*", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (url.origin !== MOCK_BASE) {
      if (/^https?:$/.test(url.protocol)) return route.abort();
      return route.continue();
    }
    const method = request.method();
    const pathname = url.pathname;
    const body = method === "GET" ? undefined : (request.postDataJSON() as Json | undefined);
    if (pathname.startsWith(PARTNERS_API)) mock.calls.push({ method, path: pathname, body });

    if (pathname === "/api/pos/permissions/staff")
      return fulfill(route, 200, { userId: 1, permissions: ASSIGNMENTS });
    if (/^\/api\/pos\/staff\/\d+$/.test(pathname))
      return fulfill(route, 200, { id: 1, fullname: "Quản trị E2E", username: "e2e" });
    if (pathname === `${PARTNERS_API}/connection-info`) return fulfill(route, 200, CONNECTION_INFO);
    if (pathname === PARTNERS_API && method === "GET") {
      const items = [...mock.partners.values()];
      return fulfill(route, 200, { items, current: 1, pageSize: 20, total: items.length });
    }
    if (pathname === PARTNERS_API && method === "POST") {
      if (body?.code === "ZALOPAY")
        return fulfill(route, 409, {
          statusCode: 409,
          code: "PARTNER_CODE_EXISTS",
          message: "Partner code already exists."
        });
      const created = partner(11, String(body?.code), String(body?.name), "PENDING_INTEGRATION");
      mock.partners.set(11, created);
      return fulfill(route, 201, created);
    }

    const match = PARTNER_ROUTE.exec(pathname);
    const current = match ? mock.partners.get(Number(match[1])) : undefined;
    if (match && current) {
      const sub = match[2] ?? "";
      const save = (changes: Json) => {
        const next = { ...current, ...changes, version: Number(current.version) + 1 };
        mock.partners.set(Number(current.id), next);
        return fulfill(route, 200, next);
      };
      if (sub === "" && method === "GET") return fulfill(route, 200, current);
      if (sub === "/credentials" && method === "GET")
        return fulfill(route, 200, { serverEnvironment: "SANDBOX", items: credentials });
      if (sub === "/credentials" && method === "POST") {
        const issued = credential(32, NEW_API_KEY, {
          secretHint: SECRET.slice(-4),
          expiresAt: (body?.expiresAt as string | null) ?? null,
          note: (body?.note as string | null) ?? null,
          lastUsedAt: null,
          lastUsedIp: null
        });
        credentials.unshift(issued);
        return fulfill(route, 201, { credential: issued, secretKey: SECRET });
      }
      if (sub === "/security" && method === "PUT") {
        const security = { ...body };
        delete security.version;
        return save({
          ...security,
          effectiveRateLimitPerMinute: security.rateLimitPerMinute ?? 120
        });
      }
      if (sub === "/lock" && method === "POST")
        return save({
          connectionLocked: true,
          connectionLockReason: body?.reason,
          connectionLockedAt: "2026-12-10T11:30:00+07:00",
          connectionLockedBy: "e2e"
        });
      if (sub === "/unlock" && method === "POST")
        return save({
          connectionLocked: false,
          connectionLockReason: null,
          connectionLockedAt: null,
          connectionLockedBy: null
        });
      if (sub === "/activity")
        return fulfill(route, 200, { items: [], current: 1, pageSize: 20, total: 0 });
      if (sub === "/transactions")
        return fulfill(route, 200, { items: [], page: 1, pageSize: 50, total: 0 });
    }
    mock.unknown.push(`${method} ${pathname}`);
    return fulfill(route, 404, { statusCode: 404, message: "e2e mock: not found" });
  });
  return mock;
};

/** Thư mục build riêng (`--outDir`) cần `package.json` trỏ tới `main/index.js` để Electron mở được. */
const prepareAppDir = async () => {
  if (APP_DIR === ".") return;
  const manifest = path.join(APP_DIR, "package.json");
  if (existsSync(manifest)) return;
  const root = JSON.parse(await readFile("package.json", "utf8")) as {
    name: string;
    version: string;
  };
  await writeFile(
    manifest,
    JSON.stringify({ name: root.name, version: root.version, main: "main/index.js" }, null, 2)
  );
};

const launch = async (): Promise<Session> => {
  await prepareAppDir();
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
  delete env.ELECTRON_RENDERER_URL;
  const app = await electron.launch({
    args: [
      `--user-data-dir=${profileDir}`,
      "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost",
      APP_DIR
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
  const mock = await installMockBackend(page);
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
  return { app, page, mock };
};

const close = (session: Session) =>
  session.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);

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

/**
 * Không có thanh cuộn ngang ở trang và ở bảng (mọi cột vừa 1024px). Không tính bảng "Lịch sử hoạt động": bảng dùng
 * chung `ActivityHistoryTable` của màn Lịch sử truy cập (cột cố định), cuộn ngang bên trong bảng như màn gốc.
 */
const expectNoHorizontalScroll = async (page: Page) => {
  const overflow = await page.evaluate(() => {
    const doc = document.documentElement;
    const isActivityHistory = (element: Element) =>
      element.closest("section")?.querySelector("h3")?.textContent?.trim() === "Lịch sử hoạt động";
    const tables = Array.from(
      document.querySelectorAll<HTMLElement>(".ant-table-body, .ant-table-content")
    ).filter((element) => !isActivityHistory(element));
    return {
      page: doc.scrollWidth - doc.clientWidth,
      tables: tables.map((element) => element.scrollWidth - element.clientWidth)
    };
  });
  expect(overflow.page).toBeLessThanOrEqual(0);
  for (const value of overflow.tables) expect(value).toBeLessThanOrEqual(1);
};

const modal = (page: Page, title: string) =>
  page.locator(".ant-modal").filter({ has: page.locator(".ant-modal-title", { hasText: title }) });

/**
 * Nút chính ở chân modal. Không tìm theo tên chính xác: sau khi lưu lỗi, biểu tượng "loading" của antd có thể còn trong
 * nút (hiệu ứng rời chưa chạy khi cửa sổ bị che) làm tên truy cập thành "loading Thêm đại lý".
 */
const primaryButton = (dialog: Locator) => dialog.locator(".ant-modal-footer .ant-btn-primary");

const lastCall = (mock: MockBackend, method: string, pathname: string) =>
  mock.calls.filter((call) => call.method === method && call.path === pathname).at(-1);

test("list at 1024×768 and create a partner after a duplicate code", async () => {
  const session = await launch();
  try {
    const { page, mock } = session;
    await go(session, "#/partners");
    await expect(page.getByText("ZaloPay", { exact: true })).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Tổng 3 đại lý")).toBeVisible();
    await expect(page.getByText("Đã khoá kết nối")).toBeVisible();
    await expect(page.getByText("Truy cập 10:40 10/12/2026")).toBeVisible();
    expect(await page.evaluate(() => [window.innerWidth, window.innerHeight])).toEqual([
      SIZE.width,
      SIZE.height
    ]);
    await expectNoHorizontalScroll(page);
    await shot(page, "01-partners-list-1024x768");

    await page.getByRole("button", { name: "Thêm đại lý" }).click();
    const form = modal(page, "Thêm đại lý");
    await expect(form).toBeVisible();
    await form.getByLabel("Mã đại lý").fill("zalopay");
    await form.getByLabel("Tên đại lý").fill("Zalo Hai");
    const domains = form.getByLabel("Tên miền / ứng dụng được cấp phép");
    await domains.fill("zalohai.example.vn");
    await domains.press("Enter");
    await primaryButton(form).click();
    await expect(form.getByText("Mã đại lý đã tồn tại.")).toBeVisible();

    await form.getByLabel("Mã đại lý").fill("zalo_hai");
    await primaryButton(form).click();
    await expect(page.getByRole("heading", { name: "Zalo Hai" })).toBeVisible({
      timeout: 30_000
    });
    expect(
      mock.calls.filter((call) => call.method === "POST" && call.path === PARTNERS_API)
    ).toHaveLength(2);
    expect(lastCall(mock, "POST", PARTNERS_API)?.body).toMatchObject({
      code: "ZALO_HAI",
      name: "Zalo Hai",
      licensedDomains: ["zalohai.example.vn"],
      redistributionAllowed: false,
      redistributionNote: null
    });
    expect(mock.unknown.filter((call) => call.includes("/partners"))).toEqual([]);
  } finally {
    await close(session);
  }
});

test("connection security: API key with expiry, one-time Secret Key, IP Whitelist", async () => {
  const session = await launch();
  try {
    const { page, mock } = session;
    await go(session, "#/partners/8?tab=security");
    await expect(page.getByText(API_KEY)).toBeVisible({ timeout: 30_000 });
    await expect(page.getByText("Credential #31")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await shot(page, "02-partner-security-1024x768");

    await page.getByRole("button", { name: "Cấp API Key" }).click();
    const issue = modal(page, "Cấp API Key cho ZaloPay");
    await expect(issue).toBeVisible();
    const expiry = issue.getByLabel("Ngày hết hạn (không bắt buộc)");
    await expiry.click();
    await expiry.fill("30/06/2027");
    await expiry.press("Enter");
    await expect(expiry).toHaveValue("30/06/2027");
    await primaryButton(issue).click();

    const secretModal = modal(page, "CHỈ HIỂN THỊ MỘT LẦN");
    await expect(secretModal).toBeVisible();
    expect(lastCall(mock, "POST", `${PARTNERS_API}/8/credentials`)?.body).toEqual({
      expiresAt: "2027-06-30T23:59:59+07:00",
      note: null
    });
    await expect(
      secretModal.getByText("Chỉ hiển thị một lần; NCC chỉ lưu bản mã hoá.")
    ).toBeVisible();
    await expect(secretModal.getByText(NEW_API_KEY)).toBeVisible();
    await expect(secretModal.getByLabel("Sao chép API Key")).toBeVisible();
    await expect(secretModal.getByLabel("Sao chép Secret Key")).toBeVisible();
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

    await page.getByRole("button", { name: "Sửa IP Whitelist / giới hạn" }).click();
    const security = modal(page, "IP Whitelist và giới hạn request: ZaloPay");
    await expect(security).toBeVisible();
    const ips = security.getByLabel("Danh sách IP được phép");
    await ips.fill("");
    await expect(
      security.getByText(
        "IP Whitelist đang bật nhưng danh sách trống. Mọi request của đại lý sẽ bị từ chối."
      )
    ).toBeVisible();
    await ips.fill("203.0.113.10\n10.0.0.0/8");
    await primaryButton(security).click();
    await expect(security.getByText(/^Không hợp lệ: 10\.0\.0\.0\/8\./)).toBeVisible();
    await ips.fill("203.0.113.10\n2001:DB8::/48");
    await security.getByRole("spinbutton", { name: "Giới hạn request/phút" }).fill("300");
    await shot(page, "04-security-modal-1024x768");
    await primaryButton(security).click();
    await expect(security).toHaveCount(0);
    expect(lastCall(mock, "PUT", `${PARTNERS_API}/8/security`)?.body).toEqual({
      version: 3,
      ipWhitelistEnabled: true,
      allowedIps: ["203.0.113.10", "2001:db8::/48"],
      ipWhitelistNote: null,
      rateLimitPerMinute: 300
    });
    await expect(page.getByText("2001:db8::/48")).toBeVisible();
    await expect(page.getByText("(riêng cho đại lý)")).toBeVisible();
    expect(mock.unknown.filter((call) => call.includes("/partners"))).toEqual([]);
  } finally {
    await close(session);
  }
});

test("lock / unlock the connection and read the connection guide", async () => {
  const session = await launch();
  try {
    const { page, mock } = session;
    await go(session, "#/partners/8?tab=status");
    await expect(page.getByRole("button", { name: "Khoá kết nối", exact: true })).toBeVisible({
      timeout: 30_000
    });
    await expect(page.getByText("2 đơn chờ đại lý xác nhận")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await shot(page, "05-partner-status-1024x768");

    await page.getByRole("button", { name: "Khoá kết nối", exact: true }).click();
    const lock = modal(page, "Khoá kết nối đại lý ZaloPay?");
    await expect(lock).toBeVisible();
    await expect(
      lock.getByText(
        "Mọi request Partner API của đại lý bị từ chối ngay trên tất cả server. Vé/đơn đã thanh toán KHÔNG bị huỷ, không hoàn tiền tự động. Hiện có 2 đơn đang giữ ghế: nếu khoá, đại lý không xác nhận được và các đơn này sẽ hết hạn theo thời gian giữ ghế. Khuyến nghị: Tạm dừng bán vé mới trước, chờ hết thời gian giữ ghế rồi mới khoá (trừ trường hợp khẩn cấp)."
      )
    ).toBeVisible();
    await shot(page, "06-lock-modal-1024x768");
    await lock.getByLabel("Lý do khoá").fill("Nghi lộ Secret Key");
    await lock.getByLabel("Mã đại lý xác nhận").fill("ZALOPAY");
    await primaryButton(lock).click();
    await expect(lock).toHaveCount(0);
    await expect(
      page.getByText(
        "Đã khoá kết nối: mọi request Partner API của đại lý đang bị từ chối trên tất cả server."
      )
    ).toBeVisible();
    expect(lastCall(mock, "POST", `${PARTNERS_API}/8/lock`)?.body).toEqual({
      version: 3,
      reason: "Nghi lộ Secret Key"
    });
    await shot(page, "07-locked-banner-1024x768");

    await page.getByRole("button", { name: "Mở khoá kết nối" }).click();
    const unlock = modal(page, "Mở khoá kết nối đại lý ZaloPay?");
    await expect(unlock).toBeVisible();
    await unlock.getByLabel("Lý do mở khoá (không bắt buộc)").fill("Đã thay API Key");
    await primaryButton(unlock).click();
    await expect(unlock).toHaveCount(0);
    await expect(page.getByRole("button", { name: "Khoá kết nối", exact: true })).toBeVisible();
    expect(lastCall(mock, "POST", `${PARTNERS_API}/8/unlock`)?.body).toEqual({
      version: 4,
      reason: "Đã thay API Key"
    });

    await page.getByRole("tab", { name: "Hướng dẫn kết nối" }).click();
    await expect(page.getByText(BASE_URL)).toBeVisible();
    await expect(page.getByText("NCC-HMAC-SHA256")).toBeVisible();
    await expect(page.getByText("300 giây (5 phút)")).toBeVisible();
    await expectNoHorizontalScroll(page);
    await shot(page, "08-partner-guide-1024x768");
    expect(mock.unknown.filter((call) => call.includes("/partners"))).toEqual([]);
  } finally {
    await close(session);
  }
});
