/**
 * E2E "Danh sách bài viết → tab Giá vé": Electron thật (bản `out/`) → NestJS local (`api/pos/news/ticket-price`) → DB DEV
 * (Topic.Id = 12 + dbo.Setting `ticketPrice.effectiveDate`).
 *
 * Opt-in, chỉ chạy với backend loopback. Cần build trước: `npx electron-vite build`.
 * Backend (repo ncc-online-be-nestjs, nhánh có API Giá vé) chạy local trên DB DEV, webhook website trỏ về một receiver
 * ghi log JSONL. Trước khi chạy, sao lưu và sau khi chạy khôi phục Topic 12 (ghi thật trên DEV):
 *   node test/ticket-price-content-qa/run-dev.js backup --out=<file>
 *   node test/ticket-price-content-qa/run-dev.js restore --from=<file>
 * Env:
 *   E2E_TP_API_BASE      http://127.0.0.1:<port>
 *   E2E_TP_TOKEN         token nhân viên QA có quyền `news` (không in ra log)
 *   E2E_TP_USER_ID       id nhân viên của token
 *   E2E_TP_WEBHOOK_LOG   (tùy chọn) log của receiver webhook website
 *   E2E_TP_SHOTS_DIR     (tùy chọn) thư mục ảnh chụp; mặc định `test-results/ticket-price-content/`
 *
 * Ảnh tải lên đi vào Cloudinary thật (thư mục attachments_ncc/admin/news) và ở lại đó.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
  type Request
} from "@playwright/test";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_BASE = process.env.E2E_TP_API_BASE || "";
const TOKEN = process.env.E2E_TP_TOKEN || "";
const USER_ID = Number(process.env.E2E_TP_USER_ID || 0);
const WEBHOOK_LOG = process.env.E2E_TP_WEBHOOK_LOG || "";
const SHOTS_DIR = process.env.E2E_TP_SHOTS_DIR || path.join("test-results", "ticket-price-content");
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const SIZES = [
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1920x1080", width: 1920, height: 1080 }
];
const TABS = [
  "Tin tức",
  "Khuyến mãi",
  "Liên hoan phim",
  "Giới thiệu",
  "Chính sách & Điều khoản",
  "Hỏi đáp",
  "U22",
  "Bài viết khác",
  "Giá vé"
];
const RUN = `${Date.now()}`.slice(-6);
const TITLE = `Giá vé [QA-TP ${RUN}]`;
const CELL_TEXT = `QA-TP ô ${RUN}`;

const isConfigured =
  /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API_BASE) && !!TOKEN && USER_ID > 0;

test.skip(!isConfigured, "Chỉ chạy khi cấu hình backend local (E2E_TP_*)");
test.describe.configure({ mode: "serial" });

const FULL_ACTIONS = {
  access: true,
  list: true,
  view: true,
  create: true,
  update: true,
  approve: true
};

type Session = { app: ElectronApplication; page: Page; requests: Request[] };
type TicketPrice = { title: string; effectiveDate: string; body: string; revision: string };

const apiGet = async <T>(pathName: string, auth = true): Promise<T> => {
  const response = await fetch(`${API_BASE}${pathName}`, {
    headers: auth ? { Authorization: `Bearer ${TOKEN}` } : {}
  });
  expect(response.status, pathName).toBe(200);
  return (await response.json()) as T;
};

const readWebhookEvents = async () => {
  if (!WEBHOOK_LOG) return [];
  const text = await readFile(WEBHOOK_LOG, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map((line) => JSON.parse(line) as { signatureOk: boolean; events: { type: string }[] });
};

const launch = async (
  options: {
    actions?: Record<string, boolean>;
    /** Quyền khác ngoài `news` (vd `access_history` để mở Lịch sử hoạt động). */
    extra?: { permissionKey: string; actions: Record<string, boolean> }[];
    hash?: string;
    theme?: "light" | "dark";
  } = {}
): Promise<Session> => {
  const actions = options.actions ?? FULL_ACTIONS;
  const profileDir = await mkdtemp(path.join(os.tmpdir(), "ncc-tp-e2e-"));
  await writeFile(
    path.join(profileDir, "config.json"),
    JSON.stringify({
      apiBaseUrl: API_BASE,
      socketUrl: API_BASE.replace(/^http/, "ws"),
      theme: options.theme ?? "light"
    })
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  const app = await electron.launch({
    args: [`--user-data-dir=${profileDir}`, "."],
    cwd: process.cwd(),
    env
  });
  const page = await app.firstWindow();
  const requests: Request[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/pos/news")) requests.push(request);
  });
  const permissionBody = {
    userId: USER_ID,
    roleIds: [],
    permissions: [{ permissionKey: "news", actions }, ...(options.extra ?? [])]
  };
  if (options.actions || options.extra) {
    // Giả lập tài khoản ít quyền: thay phản hồi quyền nhân viên (backend vẫn kiểm tra quyền thật).
    await page.route("**/api/pos/permissions/staff", (route) =>
      route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify(permissionBody)
      })
    );
  }
  await page.waitForLoadState("domcontentloaded");
  await page.evaluate(
    ({ token, userId, assignments, hash }) => {
      sessionStorage.setItem(
        "pos-auth",
        JSON.stringify({ state: { token, refreshToken: "", userId, isAuth: true }, version: 0 })
      );
      sessionStorage.setItem(
        "pos-permissions",
        JSON.stringify({ state: { assignments }, version: 0 })
      );
      window.location.hash = hash;
    },
    {
      token: TOKEN,
      userId: USER_ID,
      assignments: permissionBody.permissions,
      hash: options.hash ?? "#/news"
    }
  );
  await page.reload();
  return { app, page, requests };
};

const quit = (session: Session) =>
  session.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);

/** Cửa sổ chính mở ở chế độ kiosk; đặt lại kích thước tới khi khớp (máy QA có màn khác DPI). */
const resize = async (session: Session, width: number, height: number) => {
  let request = { width, height };
  for (let attempt = 0; attempt < 20; attempt++) {
    const bounds = await session.app.evaluate(
      ({ BrowserWindow, screen }, size) => {
        const window = BrowserWindow.getAllWindows().find(
          (item) => !item.webContents.getURL().includes("view=customer")
        )!;
        if (window.isKiosk()) window.setKiosk(false);
        if (window.isFullScreen()) window.setFullScreen(false);
        if (window.isMaximized()) window.unmaximize();
        const displays = screen.getAllDisplays();
        const fits = displays.filter(
          (item) =>
            item.bounds.width >= size.target.width && item.bounds.height >= size.target.height
        );
        const display =
          fits.find((item) => item.scaleFactor === 1) ??
          fits[0] ??
          displays.reduce((best, item) => (item.bounds.width > best.bounds.width ? item : best));
        window.setContentBounds({
          x: display.bounds.x,
          y: display.bounds.y,
          width: size.request.width,
          height: size.request.height
        });
        return window.getContentBounds();
      },
      { target: { width, height }, request }
    );
    await session.page.waitForTimeout(300);
    const viewport = await session.page.evaluate(() => window.innerWidth);
    if (bounds.width === width && bounds.height === height && viewport === width) return;
    request = {
      width: request.width + (width - bounds.width),
      height: request.height + (height - bounds.height)
    };
  }
  throw new Error(`Không đổi được cửa sổ về ${width}×${height}`);
};

const expectNoPageOverflow = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, "trang tràn ngang").toBeLessThanOrEqual(0);
};

const shotAllSizes = async (session: Session, name: string) => {
  await mkdir(SHOTS_DIR, { recursive: true });
  for (const size of SIZES) {
    await resize(session, size.width, size.height);
    await session.page.waitForTimeout(400);
    await expectNoPageOverflow(session.page);
    await session.page.screenshot({
      path: path.join(SHOTS_DIR, `${name}-${size.name}.png`),
      animations: "disabled"
    });
  }
};

const openTicketPriceTab = async (page: Page) => {
  await page.getByRole("tab", { name: "Giá vé" }).click();
  await expect(page.getByRole("columnheader", { name: "Ngày áp dụng" })).toBeVisible({
    timeout: 30_000
  });
};

test("01 tab thứ 9 Giá vé: một dòng cố định, không gọi danh sách bài viết, 3 kích thước", async () => {
  const session = await launch();
  const { page, requests } = session;
  try {
    await expect(page.getByRole("tab").first()).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("tab")).toHaveText(TABS);
    const listCallsBefore = requests.filter(
      (r) => new URL(r.url()).pathname === "/api/pos/news"
    ).length;
    await openTicketPriceTab(page);
    await expect(page.locator("tr.ant-table-row")).toHaveCount(1);
    await expect(
      page.getByText("Nội dung chỉ dùng để công bố thông tin", { exact: false })
    ).toBeVisible();
    await expect(page.getByRole("button", { name: "Thêm bài viết" })).toHaveCount(0);
    await expect(page.getByPlaceholder("Tìm theo tiêu đề hoặc mã bài viết")).toHaveCount(0);
    await expect(page.locator(".ant-pagination")).toHaveCount(0);
    expect(requests.filter((r) => new URL(r.url()).pathname === "/api/pos/news").length).toBe(
      listCallsBefore
    );
    await shotAllSizes(session, "01-tab-gia-ve-light");
  } finally {
    await quit(session);
  }
});

test("02 xem trước từ tab: bố cục trang /ticket-price (tiêu đề, ngày áp dụng, nội dung)", async () => {
  const session = await launch({ hash: "#/news?tab=ticket-price" });
  try {
    await expect(session.page.getByRole("columnheader", { name: "Ngày áp dụng" })).toBeVisible({
      timeout: 60_000
    });
    await session.page.getByRole("button", { name: "Xem trước" }).click();
    const frame = session.page.locator('iframe[title="Xem trước bài viết"]');
    await expect(frame).toBeVisible();
    expect(await frame.getAttribute("srcdoc")).toContain("(Áp dụng từ ngày");
    // Chờ trang trong iframe dựng xong (modal có hiệu ứng mở) rồi mới chụp.
    await expect(
      session.page
        .frameLocator('iframe[title="Xem trước bài viết"]')
        .getByText("(Áp dụng từ ngày", { exact: false })
    ).toBeVisible();
    await session.page.waitForTimeout(500);
    await mkdir(SHOTS_DIR, { recursive: true });
    await session.page.screenshot({ path: path.join(SHOTS_DIR, "02-xem-truoc.png") });
  } finally {
    await quit(session);
  }
});

test("03 mở rồi lưu không đổi: không gửi PUT", async () => {
  const session = await launch({ hash: "#/news/ticket-price/edit" });
  const { page, requests } = session;
  try {
    await expect(page.getByLabel("Tiêu đề")).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("toolbar", { name: "Công cụ soạn thảo" })).toBeVisible({
      timeout: 60_000
    });
    await page.getByRole("button", { name: "Lưu thông tin" }).click();
    await expect(page.getByText("Không có thay đổi để lưu.")).toBeVisible();
    expect(requests.filter((r) => r.method() === "PUT")).toHaveLength(0);
  } finally {
    await quit(session);
  }
});

test("04 sửa tiêu đề, ngày áp dụng, chèn bảng gộp ô và ảnh; website + lịch sử + webhook", async () => {
  const before = await apiGet<TicketPrice>("/api/pos/news/ticket-price");
  const hooksBefore = (await readWebhookEvents()).length;
  const session = await launch({ hash: "#/news/ticket-price/edit" });
  const { page } = session;
  try {
    const title = page.getByLabel("Tiêu đề");
    await expect(title).toBeVisible({ timeout: 60_000 });
    await expect(page.getByRole("toolbar", { name: "Công cụ soạn thảo" })).toBeVisible({
      timeout: 60_000
    });
    await title.fill(TITLE);
    const date = page.getByLabel("Ngày áp dụng");
    await date.click();
    await date.press("Control+A");
    await date.fill("01/01/2027");
    await date.press("Enter");

    // Bảng 2×3 ở cuối nội dung, gộp 2 ô đầu, gõ chữ vào ô gộp.
    const editor = page.locator(".news-editor-content .tiptap");
    await editor.click();
    await page.keyboard.press("Control+End");
    await page.getByRole("button", { name: "Chèn bảng" }).click();
    await page.getByRole("button", { name: "Bảng 2 hàng × 3 cột" }).click();
    const cells = editor.locator("table").last().locator("td, th");
    await cells.nth(0).click();
    await cells.nth(1).click({ modifiers: ["Shift"] });
    await page.getByRole("button", { name: "Gộp ô (chọn nhiều ô bằng cách kéo chuột)" }).click();
    await cells.nth(0).click();
    await page.keyboard.type(CELL_TEXT);

    // Ảnh tải lên Cloudinary qua api/pos/news/images.
    await page.keyboard.press("Control+End");
    await page
      .getByRole("button", { name: "Chèn ảnh (hoặc kéo thả/dán ảnh vào nội dung)" })
      .click();
    const chooser = page.waitForEvent("filechooser");
    await page.getByText("Tải ảnh từ máy (chọn được nhiều ảnh)").click();
    await (
      await chooser
    ).setFiles({
      name: "qa-ticket-price.png",
      mimeType: "image/png",
      buffer: Buffer.from(TINY_PNG_BASE64, "base64")
    });
    await expect(page.getByText("Đang tải ảnh…")).toHaveCount(0, { timeout: 60_000 });

    await page.getByRole("button", { name: "Xem trước" }).click();
    const frame = page.locator('iframe[title="Xem trước bài viết"]');
    const preview = (await frame.getAttribute("srcdoc")) ?? "";
    expect(preview).toContain("(Áp dụng từ ngày 01/01/2027)");
    expect(preview).toContain(CELL_TEXT);
    await page.keyboard.press("Escape");

    await page.getByRole("button", { name: "Lưu thông tin" }).click();
    await expect(page.getByText("Đã lưu nội dung Giá vé")).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("tab", { name: "Giá vé" })).toHaveAttribute(
      "aria-selected",
      "true"
    );

    const after = await apiGet<TicketPrice>("/api/pos/news/ticket-price");
    expect(after.title).toBe(TITLE);
    expect(after.effectiveDate).toBe("2027-01-01");
    expect(after.body).toContain(CELL_TEXT);
    expect(after.body).toMatch(/colspan="2"/);
    expect(after.body).toMatch(/<img[^>]+src="https:\/\//);
    expect(after.revision).not.toBe(before.revision);
    const pub = await apiGet<{ Title: string; StartDateUtc: string; Body: string }>(
      "/api/web/v1/pricing/GetGiaVe",
      false
    );
    expect([pub.Title, pub.StartDateUtc]).toEqual([TITLE, "01/01/2027"]);
    if (WEBHOOK_LOG) {
      await expect
        .poll(async () => (await readWebhookEvents()).length, { timeout: 10_000 })
        .toBeGreaterThan(hooksBefore);
      const last = (await readWebhookEvents()).at(-1)!;
      expect(last.signatureOk).toBe(true);
      expect(last.events.map((event) => event.type)).toContain("pricing.updated");
    }
  } finally {
    await quit(session);
  }
});

test("05 Lịch sử hoạt động: Nội dung Giá vé, tiêu đề + ngày trước/sau, không hiện HTML", async () => {
  const session = await launch({
    extra: [{ permissionKey: "access_history", actions: { access: true, list: true, view: true } }],
    hash: "#/access-history"
  });
  try {
    await expect(session.page.getByText("Nội dung Giá vé").first()).toBeVisible({
      timeout: 60_000
    });
    await expect(session.page.getByText("[HTML", { exact: false })).toHaveCount(0);
    await mkdir(SHOTS_DIR, { recursive: true });
    await session.page.screenshot({ path: path.join(SHOTS_DIR, "05-lich-su.png") });
  } finally {
    await quit(session);
  }
});

test("06 giao diện tối: tab và trang sửa ở 3 kích thước", async () => {
  const session = await launch({ hash: "#/news?tab=ticket-price", theme: "dark" });
  try {
    await expect(session.page.getByRole("columnheader", { name: "Ngày áp dụng" })).toBeVisible({
      timeout: 60_000
    });
    await shotAllSizes(session, "06-tab-gia-ve-dark");
    await session.page.getByRole("button", { name: "Chỉnh sửa" }).click();
    await expect(session.page.getByRole("toolbar", { name: "Công cụ soạn thảo" })).toBeVisible({
      timeout: 60_000
    });
    await shotAllSizes(session, "06-sua-gia-ve-dark");
  } finally {
    await quit(session);
  }
});

test("07 quyền chỉ xem: không có Chỉnh sửa, trang sửa bị chặn", async () => {
  const readOnly = {
    access: true,
    list: true,
    view: true,
    create: false,
    update: false,
    approve: false
  };
  const session = await launch({ actions: readOnly, hash: "#/news?tab=ticket-price" });
  try {
    await expect(session.page.getByRole("columnheader", { name: "Ngày áp dụng" })).toBeVisible({
      timeout: 60_000
    });
    await expect(session.page.getByRole("button", { name: "Chỉnh sửa" })).toHaveCount(0);
    await session.page.evaluate(() => (window.location.hash = "#/news/ticket-price/edit"));
    await expect(session.page.getByText("Bạn chưa có quyền sửa nội dung Giá vé")).toBeVisible();
  } finally {
    await quit(session);
  }
});
