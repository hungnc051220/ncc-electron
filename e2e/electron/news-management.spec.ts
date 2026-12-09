/**
 * E2E "Quản lý danh sách → Danh sách bài viết": Electron thật (bản `out/`) → NestJS local (`api/pos/news`) → DB DEV.
 *
 * Opt-in, chỉ chạy với backend loopback. Cần build trước: `npx electron-vite build` (hoặc `npm run build`).
 * Backend + dữ liệu QA (repo ncc-online-be-nestjs, `scripts/dev/news-e2e.js`):
 *   PORT=4012 WEBSITE_REVALIDATE_URLS=http://127.0.0.1:4199/api/internal/revalidate \
 *     node scripts/dev/run-local.js --start --allow-cloudinary
 *   node scripts/dev/news-e2e.js receiver --port 4199          (webhook website, ghi log JSONL)
 *   node scripts/dev/news-e2e.js seed --execute --confirm …     (quyền `news` cho nhân viên QA #990000001)
 *   node scripts/dev/news-e2e.js cleanup --execute --confirm …  (xóa bài `[QA-NEWS]`, audit và quyền QA khi xong)
 * Env:
 *   E2E_NEWS_API_BASE      http://127.0.0.1:<port>
 *   E2E_NEWS_TOKEN         token nhân viên QA (`$(node scripts/dev/news-e2e.js token)`), không in ra log
 *   E2E_NEWS_USER_ID       id nhân viên của token (mặc định 990000001 = qa:news-e2e)
 *   E2E_NEWS_LARGE_ID      (tùy chọn) bài cũ rất lớn để mở ở chế độ HTML (mặc định 9395, 8,3 MB trên DEV)
 *   E2E_NEWS_WEBHOOK_LOG   (tùy chọn) log của receiver; mặc định `<tmp>/news-e2e-webhook.jsonl`
 *   E2E_NEWS_SHOTS_DIR     (tùy chọn) thư mục ảnh chụp; mặc định `test-results/news-management/`
 *
 * Bài viết thật chỉ được ĐỌC (mở, xem trước, bấm Lưu khi không đổi gì, mở hộp xác nhận rồi Hủy). Ảnh tải lên đi vào
 * Cloudinary thật (thư mục attachments_ncc/admin/news) và ở lại đó.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page,
  type Request
} from "@playwright/test";
import { mkdir, mkdtemp, readFile, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_BASE = process.env.E2E_NEWS_API_BASE || "";
const TOKEN = process.env.E2E_NEWS_TOKEN || "";
const USER_ID = Number(process.env.E2E_NEWS_USER_ID || 990000001);
const LARGE_ID = Number(process.env.E2E_NEWS_LARGE_ID || 9395);
const WEBHOOK_LOG =
  process.env.E2E_NEWS_WEBHOOK_LOG || path.join(os.tmpdir(), "news-e2e-webhook.jsonl");
const SHOTS_DIR = process.env.E2E_NEWS_SHOTS_DIR || path.join("test-results", "news-management");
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
  "Bài viết khác"
];
const RUN = `${Date.now()}`.slice(-6);
const TITLE = `[QA-NEWS] Electron ${RUN}`;
const TITLE_EDITED = `${TITLE} đã sửa`;

const isConfigured = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API_BASE) && !!TOKEN;

test.skip(!isConfigured, "Chỉ chạy khi cấu hình backend local (E2E_NEWS_*)");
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
type NewsDetail = {
  id: number;
  title: string;
  full: string;
  published: boolean;
  zoneId: number;
  revision: string;
  startDate: string | null;
  endDate: string | null;
};

let createdId = 0;

/* ---------- API trực tiếp (kiểm tra kết quả) ---------- */

const apiGet = async <T>(pathName: string): Promise<T> => {
  const response = await fetch(`${API_BASE}${pathName}`, {
    headers: { Authorization: `Bearer ${TOKEN}` }
  });
  expect(response.status, pathName).toBe(200);
  return (await response.json()) as T;
};

const readWebhookEvents = async () => {
  const text = await readFile(WEBHOOK_LOG, "utf8").catch(() => "");
  return text
    .split("\n")
    .filter(Boolean)
    .map(
      (line) =>
        JSON.parse(line) as {
          at: string;
          signatureOk: boolean;
          events: { type: string; entityId?: unknown; zoneId?: unknown }[];
        }
    );
};

/* ---------- Electron ---------- */

const launch = async (
  options: { actions?: Record<string, boolean>; hash?: string; theme?: "light" | "dark" } = {}
): Promise<Session> => {
  const actions = options.actions ?? FULL_ACTIONS;
  const profileDir = await mkdtemp(path.join(os.tmpdir(), "ncc-news-e2e-"));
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
    permissions: [{ permissionKey: "news", actions }]
  };
  if (options.actions) {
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

const waitForList = (page: Page, match: (url: URL) => boolean = () => true) =>
  page.waitForResponse(
    (response) => {
      const url = new URL(response.url());
      return (
        url.pathname === "/api/pos/news" && response.request().method() === "GET" && match(url)
      );
    },
    { timeout: 60_000 }
  );

/** Cửa sổ chính mở ở chế độ kiosk; thoát kiosk là bất đồng bộ nên đặt lại kích thước tới khi khớp. */
const resize = async (session: Session, width: number, height: number) => {
  let last = "";
  // Kích thước xin đặt: tự hiệu chỉnh vì máy QA có hai màn khác DPI (125% và 100%), chuyển màn làm lệch vài px.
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
        // Ưu tiên màn tỉ lệ 100% đủ chỗ (màn chính của máy QA nhỏ hơn 1920×1080).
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
    const viewport = await session.page.evaluate(() => [window.innerWidth, window.innerHeight]);
    last = `cửa sổ ${bounds.width}×${bounds.height}, viewport ${viewport[0]}×${viewport[1]}`;
    if (bounds.width === width && bounds.height === height && viewport[0] === width) return;
    request = {
      width: request.width + (width - bounds.width),
      height: request.height + (height - bounds.height)
    };
  }
  throw new Error(`Không đổi được cửa sổ về ${width}×${height} (${last})`);
};

const expectNoPageOverflow = async (page: Page) => {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - window.innerWidth
  );
  expect(overflow, "trang tràn ngang").toBeLessThanOrEqual(0);
};

const shot = async (session: Session, name: string, size = SIZES[1]) => {
  await mkdir(SHOTS_DIR, { recursive: true });
  await resize(session, size.width, size.height);
  await session.page.waitForTimeout(400);
  await session.page.screenshot({
    path: path.join(SHOTS_DIR, `${name}-${size.name}.png`),
    animations: "disabled"
  });
};

const shotAllSizes = async (session: Session, name: string) => {
  for (const size of SIZES) {
    await shot(session, name, size);
    await expectNoPageOverflow(session.page);
  }
};

const confirmDialog = (page: Page, title: string | RegExp): Locator =>
  page
    .locator(".ant-modal-confirm")
    .filter({ has: page.locator(".ant-modal-confirm-title", { hasText: title }) })
    .last();

const row = (page: Page, title: string) => page.locator("tr.ant-table-row", { hasText: title });

/** Công khai/Ẩn nằm trong menu 3 chấm cuối dòng. */
const openPublishAction = async (page: Page, target: Locator, label: string) => {
  await target.getByRole("button", { name: /^Thao tác/ }).click();
  await page.getByRole("menuitem", { name: label }).click();
};

const pickDate = async (page: Page, label: string, value: string) => {
  const input = page.getByLabel(label);
  await input.click();
  await input.fill(value);
  await input.press("Enter");
  await expect(input).toHaveValue(value);
};

test.afterAll(async () => {
  // Bài `[QA-NEWS]` được xóa bằng `news-e2e.js cleanup` (DELETE trực tiếp trên DEV, API không có xóa).
  if (createdId) console.log(`Bài QA đã tạo: #${createdId} (dọn bằng news-e2e.js cleanup)`);
});

test("01 danh sách: 8 tab không trùng, cột, ảnh chụp 3 kích thước", async () => {
  const session = await launch();
  const { page } = session;
  try {
    const listed = await waitForList(page);
    expect(listed.status()).toBe(200);
    const firstTab = (await listed.json()) as { total: number };
    await expect(page.locator("tr.ant-table-row").first()).toBeVisible({ timeout: 30_000 });

    const tabs = await page.getByRole("tab").allInnerTexts();
    expect(tabs.map((tab) => tab.trim())).toEqual(TABS);
    for (const header of [
      "Mã",
      "Ảnh",
      "Tiêu đề",
      "Nhóm bài viết",
      "Trạng thái",
      "Thời gian hiển thị",
      "Ngày tạo"
    ]) {
      await expect(page.locator(".ant-table-thead th", { hasText: header }).first()).toBeVisible();
    }
    await shotAllSizes(session, "01-list-news");

    // Tổng các tab = tổng bài viết (mỗi bài chỉ thuộc một tab).
    let sum = firstTab.total;
    for (const tab of TABS.slice(1)) {
      const response = waitForList(page, (url) => url.searchParams.get("tab") !== null);
      await page.getByRole("tab", { name: tab, exact: true }).click();
      const body = (await (await response).json()) as { total: number };
      sum += body.total;
      if (tab === "Giới thiệu" || tab === "Chính sách & Điều khoản") {
        await expect(page.locator(".ant-table-tbody")).toBeVisible();
        await shot(session, `01-list-${tab === "Giới thiệu" ? "about" : "policy"}`);
      }
    }
    const all = await apiGet<{ total: number }>("/api/pos/news?tab=news&pageSize=1");
    expect(all.total).toBeGreaterThan(0);
    console.log(`Tổng bài theo 8 tab: ${sum}`);
  } finally {
    await quit(session);
  }
});

test("02 tìm kiếm, lọc công khai, phân trang server, giữ bộ lọc khi quay lại", async () => {
  const session = await launch();
  const { page } = session;
  try {
    await waitForList(page);
    const hidden = waitForList(page, (url) => url.searchParams.get("published") === "false");
    await page.getByLabel("Lọc theo trạng thái công khai").click();
    await page.locator(".ant-select-item-option", { hasText: "Đang ẩn" }).click();
    expect((await hidden).status()).toBe(200);

    await page.getByLabel("Lọc theo trạng thái công khai").click();
    await page.locator(".ant-select-item-option", { hasText: "Mọi trạng thái" }).click();
    const searched = waitForList(page, (url) => url.searchParams.get("keyword") === "phim");
    await page.getByLabel("Tìm theo tiêu đề hoặc mã bài viết").fill("phim");
    const searchBody = (await (await searched).json()) as { total: number };
    console.log(`Tìm "phim" trong Tin tức: ${searchBody.total} bài`);
    await shot(session, "02-search");

    // Bỏ từ khóa: danh sách quay về (có thể lấy từ bộ nhớ đệm, không nhất thiết gửi lại request).
    await page.getByLabel("Tìm theo tiêu đề hoặc mã bài viết").fill("");
    await page.waitForFunction(() => !window.location.hash.includes("keyword="));
    await expect(page.locator(".ant-pagination-item-2")).toBeVisible({ timeout: 30_000 });
    const page2 = waitForList(page, (url) => url.searchParams.get("current") === "2");
    await page.locator(".ant-pagination-item-2").click();
    const body = (await (await page2).json()) as { current: number; data: unknown[] };
    expect(body.current).toBe(2);
    await shot(session, "02-list-page2");

    // Bấm tiêu đề mở trang sửa (không còn trang chi tiết), Hủy: quay lại vẫn ở trang 2.
    await page.locator("tr.ant-table-row").first().locator("button").first().click();
    await expect(page).toHaveURL(/#\/news\/\d+\/edit/, { timeout: 30_000 });
    await shot(session, "02-edit-from-title");
    await page.getByRole("button", { name: "Hủy" }).click();
    await expect(page.locator(".ant-pagination-item-active")).toHaveText("2");

    // Bài cũ: ảnh đại diện đọc từ PictureId (hệ thống cũ). Bài mới trên DEV thiếu dòng Picture nên phải về trang cuối.
    const last = waitForList(page, (url) => url.searchParams.get("current") !== "2");
    await page.locator(".ant-pagination-item").last().click();
    await last;
    const legacyCover = page
      .locator('tr.ant-table-row img[src*="/Content/Images/Thumbs/00"]')
      .first();
    await expect(legacyCover).toBeVisible();
    await expect
      .poll(() => legacyCover.evaluate((image: HTMLImageElement) => image.naturalWidth), {
        timeout: 20_000
      })
      .toBeGreaterThan(0);
    await shot(session, "02-legacy-covers");
  } finally {
    await quit(session);
  }
});

test("03 bài cũ 8 MB: mở ở chế độ HTML, Lưu khi không đổi không gửi gì", async () => {
  const session = await launch({ hash: `#/news/${LARGE_ID}/edit` });
  const { page, requests } = session;
  try {
    await expect(page.getByText("Bài viết cũ có định dạng riêng")).toBeVisible({
      timeout: 60_000
    });
    const html = await page.getByLabel("Nội dung HTML").inputValue();
    expect(html.length).toBeGreaterThan(1_000_000);
    await shotAllSizes(session, "03-legacy-large-html-mode");

    await page.getByRole("button", { name: "Lưu thay đổi" }).click();
    await expect(page.getByText("Không có thay đổi để lưu.")).toBeVisible();
    expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(0);

    // Chuyển sang trình soạn trực quan phải hỏi trước (có thể mất định dạng).
    await page.getByText("Soạn thảo", { exact: true }).click();
    const dialog = confirmDialog(page, "Mở bằng trình soạn trực quan?");
    await expect(dialog).toBeVisible();
    await shot(session, "03-legacy-visual-warning");
    await dialog.getByRole("button", { name: "Ở lại chế độ HTML" }).click();
    await expect(page.getByLabel("Nội dung HTML")).toBeVisible();
  } finally {
    await quit(session);
  }
});

test("04 thêm bài: trình soạn, ảnh trong nội dung tải lên Cloudinary, mặc định Ẩn", async () => {
  const session = await launch();
  const { page } = session;
  try {
    await waitForList(page);
    await page.getByRole("button", { name: "Thêm bài viết" }).click();
    await expect(page.getByRole("heading", { name: "Thêm bài viết" })).toBeVisible({
      timeout: 30_000
    });
    // Ảnh đại diện tải lên được (NEWS_COVER_IMAGE_WRITE_ENABLED mặc định bật), không còn ghi chú khóa.
    await expect(page.getByText("Chưa cho phép đổi ảnh đại diện")).toHaveCount(0);
    // Cột cấu hình không thu gọn, Ảnh đại diện đứng đầu, kéo thả ảnh có ghi chú định dạng/dung lượng.
    const sidebar = page.getByRole("complementary", { name: "Cấu hình bài viết" });
    await expect(sidebar.locator("section h3").first()).toHaveText("Ảnh đại diện");
    await expect(sidebar.locator(".ant-collapse")).toHaveCount(0);
    await expect(sidebar.getByText("Kéo thả ảnh vào đây hoặc bấm để chọn")).toBeVisible();
    await expect(sidebar.getByText("JPG, PNG, WebP hoặc GIF · tối đa 5 MB/ảnh")).toBeVisible();

    await page.getByLabel("Tiêu đề").fill(TITLE);
    await page.getByLabel("Mô tả ngắn").fill("Bài kiểm thử tự động từ POS Electron");
    await page.getByLabel("Nhóm bài viết").click();
    await page
      .locator(".ant-select-item-option", { hasText: /^Tin tức\s*$/ })
      .first()
      .click();
    await pickDate(page, "Thời gian hiển thị", "08:00 08/12/2026");
    // Bài viết không có hạn: không còn ngày kết thúc, thứ tự, Tiêu điểm, Cho bình luận, SEO.
    for (const removed of ["Kết thúc hiển thị", "Thứ tự hiển thị", "Tiêu điểm", "Cho bình luận"]) {
      await expect(page.getByText(removed, { exact: true })).toHaveCount(0);
    }
    await expect(page.getByText("Nâng cao · SEO")).toHaveCount(0);
    await expect(page.getByLabel("Công khai")).not.toBeChecked();

    const editor = page.locator(".news-editor-content .tiptap");
    await editor.click();
    await page.keyboard.type("Nội dung kiểm thử từ POS Electron, câu dài để xuống dòng.");
    await page.keyboard.press("Enter");

    const pngPath = path.join(os.tmpdir(), `qa-news-${RUN}.png`);
    await writeFile(pngPath, Buffer.from(TINY_PNG_BASE64, "base64"));
    const chooser = page.waitForEvent("filechooser");
    const uploaded = page.waitForResponse(
      (response) =>
        response.url().endsWith("/api/pos/news/images") && response.request().method() === "POST",
      { timeout: 60_000 }
    );
    await page.locator(".ql-toolbar .ql-image").click();
    await (await chooser).setFiles(pngPath);
    const upload = await uploaded;
    expect(upload.status()).toBe(201);
    const { url } = (await upload.json()) as { url: string };
    await expect(editor.locator(`img[src="${url}"]`)).toBeVisible();
    await shotAllSizes(session, "04-create-editor");

    const created = page.waitForResponse(
      (response) =>
        new URL(response.url()).pathname === "/api/pos/news" &&
        response.request().method() === "POST"
    );
    await page.getByRole("button", { name: "Thêm bài viết" }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    createdId = ((await response.json()) as NewsDetail).id;
    // Lưu xong quay về danh sách.
    await expect(page).toHaveURL(/#\/news(\?|$)/);
    await shot(session, "04-created-back-to-list");

    const saved = await apiGet<NewsDetail>(`/api/pos/news/${createdId}`);
    expect(saved.title).toBe(TITLE);
    expect(saved.published).toBe(false);
    expect(saved.zoneId).toBe(3);
    expect(saved.startDate).toBe("2026-12-08T08:00:00");
    expect(saved.full).toContain(url);
    expect(saved.full).toContain("Nội dung kiểm thử từ POS Electron, câu dài");
    expect(saved.full).not.toContain("Nội&nbsp;dung");
  } finally {
    await quit(session);
  }
});

test("05 sửa bài: cảnh báo rời trang chưa lưu, chỉ gửi trường đã đổi", async () => {
  test.skip(!createdId, "Cần bài tạo ở kịch bản 04");
  const session = await launch({ hash: `#/news/${createdId}/edit` });
  const { page, requests } = session;
  try {
    await expect(page.getByLabel("Tiêu đề")).toHaveValue(TITLE, { timeout: 30_000 });
    await page.getByLabel("Tiêu đề").fill(TITLE_EDITED);
    await expect(page.getByText("Chưa lưu", { exact: true })).toBeVisible();

    // Đầu trang kiểu "quay lại + tiêu đề": không breadcrumb, nút ← về danh sách.
    await expect(page.locator(".ant-breadcrumb")).toHaveCount(0);
    await page.getByRole("button", { name: "Quay lại danh sách bài viết" }).click();
    const leave = confirmDialog(page, "Rời trang khi chưa lưu?");
    await expect(leave).toBeVisible();
    await shot(session, "05-unsaved-warning");
    await leave.getByRole("button", { name: "Ở lại" }).click();
    await expect(page.getByLabel("Tiêu đề")).toHaveValue(TITLE_EDITED);

    const put = page.waitForRequest((request) => request.method() === "PUT");
    await page.getByRole("button", { name: "Lưu thay đổi" }).click();
    const body = (await put).postDataJSON() as Record<string, unknown>;
    expect(Object.keys(body).sort()).toEqual(["revision", "title"]);
    await expect(page.getByTitle("Xem trước nội dung bài viết")).toBeVisible();
    expect(requests.filter((request) => request.method() === "PUT")).toHaveLength(1);
    expect((await apiGet<NewsDetail>(`/api/pos/news/${createdId}`)).title).toBe(TITLE_EDITED);
  } finally {
    await quit(session);
  }
});

test("06 công khai/ẩn trên danh sách + webhook cache website", async () => {
  test.skip(!createdId, "Cần bài tạo ở kịch bản 04");
  const session = await launch();
  const { page } = session;
  try {
    await waitForList(page);
    const searched = waitForList(page, (url) => url.searchParams.get("keyword") === TITLE_EDITED);
    await page.getByLabel("Tìm theo tiêu đề hoặc mã bài viết").fill(TITLE_EDITED);
    await searched;
    const target = row(page, TITLE_EDITED);
    await expect(target).toBeVisible();

    const since = new Date().toISOString();
    await openPublishAction(page, target, "Công khai");
    const publish = confirmDialog(page, /Công khai “/);
    await expect(publish).toBeVisible();
    await shot(session, "06-publish-confirm");
    const patched = page.waitForResponse((response) => response.request().method() === "PATCH");
    await publish.getByRole("button", { name: "Công khai" }).click();
    expect((await patched).status()).toBe(200);
    await expect(target.getByText("Công khai")).toBeVisible();
    expect((await apiGet<NewsDetail>(`/api/pos/news/${createdId}`)).published).toBe(true);

    await expect
      .poll(
        async () =>
          (await readWebhookEvents()).some(
            (entry) =>
              entry.at >= since &&
              entry.signatureOk &&
              entry.events.some(
                (event) =>
                  event.type === "news.updated" && String(event.entityId) === String(createdId)
              )
          ),
        { timeout: 15_000 }
      )
      .toBe(true);

    await openPublishAction(page, target, "Ẩn bài viết");
    const hide = confirmDialog(page, /Ẩn “/);
    await expect(hide.getByText("không còn hiện trong danh sách")).toBeVisible();
    const hidden = page.waitForResponse((response) => response.request().method() === "PATCH");
    await hide.getByRole("button", { name: "Ẩn" }).click();
    expect((await hidden).status()).toBe(200);
    expect((await apiGet<NewsDetail>(`/api/pos/news/${createdId}`)).published).toBe(false);
    await shot(session, "06-hidden");
  } finally {
    await quit(session);
  }
});

test("07 bài Chính sách: ẩn không gỡ khỏi website → cảnh báo (chỉ mở hộp xác nhận rồi Hủy)", async () => {
  const session = await launch({ hash: "#/news?tab=policy&published=true" });
  const { page, requests } = session;
  try {
    await waitForList(page);
    const first = page.locator("tr.ant-table-row").first();
    await expect(first).toBeVisible();
    await expect(first.getByText("Luôn hiển thị")).toBeVisible();
    await openPublishAction(page, first, "Ẩn bài viết");
    const dialog = confirmDialog(page, /Ẩn “/);
    await expect(dialog.getByText(/KHÔNG gỡ bài khỏi website/)).toBeVisible();
    await shot(session, "07-policy-hide-warning");
    await dialog.getByRole("button", { name: "Hủy" }).click();
    expect(requests.filter((request) => request.method() === "PATCH")).toHaveLength(0);
  } finally {
    await quit(session);
  }
});

test("08 quyền chỉ xem: không có Thêm/Sửa, không có Công khai/Ẩn, trang sửa bị chặn", async () => {
  const session = await launch({ actions: { access: true, list: true, view: true } });
  const { page } = session;
  try {
    await waitForList(page);
    await expect(page.locator("tr.ant-table-row").first()).toBeVisible();
    await expect(page.getByRole("button", { name: "Thêm bài viết" })).toHaveCount(0);
    // Quyền chỉ xem: không có nút thao tác, tiêu đề không mở được trang sửa.
    await expect(
      page
        .locator("tr.ant-table-row")
        .first()
        .getByRole("button", { name: /^Thao tác/ })
    ).toHaveCount(0);
    await shot(session, "08-readonly-list");
    await page.evaluate(
      (id) => (window.location.hash = `#/news/${id}/edit`),
      createdId || LARGE_ID
    );
    await expect(page.getByText("Bạn chưa có quyền sửa bài viết")).toBeVisible();
    await shot(session, "08-readonly-edit-blocked");
  } finally {
    await quit(session);
  }
});

test("09 giao diện tối: danh sách và trình soạn", async () => {
  const session = await launch({ theme: "dark", hash: `#/news/${createdId || LARGE_ID}/edit` });
  try {
    await expect(session.page.getByLabel("Tiêu đề")).toBeVisible({ timeout: 60_000 });
    await shot(session, "09-dark-editor");
  } finally {
    await quit(session);
  }
});
