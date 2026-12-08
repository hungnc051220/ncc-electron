/**
 * E2E "Quản lý Liên hoan phim": Electron thật (bản `out/`) → NestJS local (module `festival`) → DB DEV.
 *
 * Opt-in, chỉ chạy với backend loopback. Cần build trước: `npx electron-vite build` (hoặc `npm run build`).
 * Env:
 *   E2E_FESTIVAL_API_BASE        http://127.0.0.1:<port>
 *   E2E_FESTIVAL_TOKEN           access token nhân viên có đủ quyền `festivals` (không in ra log)
 *   E2E_FESTIVAL_USER_ID         id nhân viên của token (mặc định 990000001 = qa:festival-e2e)
 *   E2E_FESTIVAL_SHOTS_DIR       (tùy chọn) thư mục ảnh chụp; mặc định `test-results/festival-management/`
 *   E2E_FESTIVAL_IMPACT_FIXTURE_ID (tùy chọn) id một LHP `[QA-LHP]` đang hiển thị có phim còn suất chiếu: ẩn thử để
 *                                kiểm tra hộp xác nhận 409 FESTIVAL_VISIBILITY_IMPACT rồi công khai lại ngay.
 *   E2E_FESTIVAL_BANNER_FILE     (tùy chọn) ảnh PNG/JPG/WebP ≤ 5 MB để tải banner thật qua hộp chọn file; mặc định
 *                                tạo một PNG nhỏ trong thư mục tạm của hệ điều hành.
 *
 * Phase 2: banner chỉ tải lên (không nhập URL), không còn ô thứ tự hiển thị, đổi thứ tự phim bằng kéo thả (chuột/phím),
 * modal "Sắp xếp hiển thị" (GET/PATCH `/api/pos/festivals/display-order`). Kịch bản 8–13 tạo thêm LHP `[QA-LHP]`
 * (một LHP 15+ phim, hai LHP công khai để sắp xếp) và chỉ đổi thứ tự giữa các LHP `[QA-LHP]` vừa tạo.
 *
 * Profile Electron tạm (`--user-data-dir`) có `config.json` trỏ backend local, không đụng cấu hình máy thật.
 * Dữ liệu tạo ra có tên bắt đầu `[QA-LHP]` và được xóa mềm khi kết thúc (kể cả khi test lỗi).
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Locator,
  type Page
} from "@playwright/test";
import { mkdir, mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const API_BASE = process.env.E2E_FESTIVAL_API_BASE || "";
const TOKEN = process.env.E2E_FESTIVAL_TOKEN || "";
const USER_ID = Number(process.env.E2E_FESTIVAL_USER_ID || 990000001);
const SHOTS_DIR =
  process.env.E2E_FESTIVAL_SHOTS_DIR || path.join("test-results", "festival-management");
const IMPACT_FIXTURE_ID = Number(process.env.E2E_FESTIVAL_IMPACT_FIXTURE_ID || 0);
const BANNER_FILE = process.env.E2E_FESTIVAL_BANNER_FILE || "";
/** 1×1 PNG used when no banner file is given. */
const TINY_PNG_BASE64 =
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==";
const SIZES = [
  { name: "1024x768", width: 1024, height: 768 },
  { name: "1366x768", width: 1366, height: 768 },
  { name: "1920x1080", width: 1920, height: 1080 }
];
const FILMS = { a: 11404, b: 11403, c: 11389, d: 11502 };
const RUN = `${Date.now()}`.slice(-6);
const NAME = `[QA-LHP] E2E Electron ${RUN}`;
const LONG_NAME = `[QA-LHP] E2E Electron ${RUN} dài`;
const ORDER_NAMES = {
  a: `[QA-LHP] E2E Electron ${RUN} thứ tự A`,
  b: `[QA-LHP] E2E Electron ${RUN} thứ tự B`
};
const LONG_FILM_COUNT = 16;

const isConfigured = /^http:\/\/(127\.0\.0\.1|localhost):\d+$/.test(API_BASE) && !!TOKEN;

test.skip(!isConfigured, "Chỉ chạy khi cấu hình backend local (E2E_FESTIVAL_*)");
test.describe.configure({ mode: "serial" });

const READ_ONLY_ACTIONS = { access: true, list: true, view: true };

const FULL_ACTIONS = {
  access: true,
  list: true,
  view: true,
  create: true,
  update: true,
  delete: true,
  approve: true,
  configure: true
};

type Session = { app: ElectronApplication; page: Page };
type Festival = {
  id: number;
  name: string;
  version: number;
  isPublished: boolean;
  description: string | null;
  bannerUrl: string | null;
  startDate: string;
  endDate: string;
  displayFrom: string;
  displayTo: string;
  displayOrder: number;
  displayStatus: string;
  films: { filmId: number; isPublished: boolean; displayOrder: number }[];
};

const createdIds = new Set<number>();

/* ---------- API trực tiếp (kiểm tra kết quả, giả lập người khác sửa, dọn dữ liệu) ---------- */

const apiFetch = async (pathName: string, init: RequestInit = {}) =>
  fetch(`${API_BASE}${pathName}`, {
    ...init,
    // Fastify từ chối `Content-Type: application/json` với body rỗng (DELETE/GET): chỉ gửi khi có body.
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      ...(init.body ? { "Content-Type": "application/json" } : {}),
      ...(init.headers ?? {})
    }
  });

const getFestival = async (id: number): Promise<Festival | null> => {
  const response = await apiFetch(`/api/pos/festivals/${id}`);
  if (response.status === 404) return null;
  expect(response.status).toBe(200);
  return (await response.json()) as Festival;
};

const toBody = (festival: Festival) => ({
  name: festival.name,
  description: festival.description,
  bannerUrl: festival.bannerUrl,
  startDate: festival.startDate,
  endDate: festival.endDate,
  displayFrom: festival.displayFrom,
  displayTo: festival.displayTo,
  isPublished: festival.isPublished,
  displayOrder: festival.displayOrder,
  films: festival.films.map(({ filmId, isPublished, displayOrder }) => ({
    filmId,
    isPublished,
    displayOrder
  }))
});

/* ---------- Electron ---------- */

const launch = async (
  options: {
    theme?: "light" | "dark";
    actions?: Record<string, boolean>;
    /** Extra permission keys (e.g. `access_history`) added to a mocked permission response. */
    extraPermissions?: { permissionKey: string; actions: Record<string, boolean> }[];
  } = {}
): Promise<Session> => {
  const actions = options.actions ?? FULL_ACTIONS;
  const isMocked = !!options.actions || !!options.extraPermissions;
  const profileDir = await mkdtemp(path.join(os.tmpdir(), "ncc-festival-e2e-"));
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
  const permissionBody = {
    userId: USER_ID,
    roleIds: [],
    permissions: [{ permissionKey: "festivals", actions }, ...(options.extraPermissions ?? [])]
  };
  if (isMocked) {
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
    ({ token, userId, assignments }) => {
      sessionStorage.setItem(
        "pos-auth",
        JSON.stringify({
          state: { token, refreshToken: "", userId, isAuth: true },
          version: 0
        })
      );
      sessionStorage.setItem(
        "pos-permissions",
        JSON.stringify({ state: { assignments }, version: 0 })
      );
      window.location.hash = "#/festivals";
    },
    { token: TOKEN, userId: USER_ID, assignments: permissionBody.permissions }
  );
  const listed = page.waitForResponse(
    (response) =>
      response.url().includes("/api/pos/festivals?") && response.request().method() === "GET",
    { timeout: 60_000 }
  );
  await page.reload();
  expect((await listed).status()).toBe(200);
  await expect(
    page.getByText("Liên hoan phim hiện trên trang /festivals", { exact: false })
  ).toBeVisible();
  return { app, page };
};

const quit = (session: Session) =>
  session.app.evaluate(({ app }) => app.exit(0)).catch(() => undefined);

/** Cửa sổ chính mở ở chế độ kiosk; thoát kiosk là bất đồng bộ nên đặt lại kích thước tới khi khớp. */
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

/** Trang không tràn ngang (bảng được phép cuộn bên trong). */
const expectNoPageOverflow = async (page: Page) => {
  const overflow = await page.evaluate(() => {
    const wraps = Array.from(document.querySelectorAll<HTMLElement>(".ant-modal-wrap"));
    return {
      page: document.documentElement.scrollWidth - window.innerWidth,
      modal: Math.max(0, ...wraps.map((wrap) => wrap.scrollWidth - wrap.clientWidth))
    };
  });
  expect(overflow.page, "trang tràn ngang").toBeLessThanOrEqual(0);
  expect(overflow.modal, "modal tràn ngang").toBeLessThanOrEqual(0);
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

const modal = (page: Page, title: string | RegExp): Locator =>
  page
    .locator(".ant-modal")
    .filter({ has: page.locator(".ant-modal-title, .ant-modal-confirm-title", { hasText: title }) })
    .last();

const confirmDialog = (page: Page, title: string | RegExp) =>
  page
    .locator(".ant-modal-confirm")
    .filter({ has: page.locator(".ant-modal-confirm-title", { hasText: title }) })
    .last();

const searchList = async (page: Page, keyword: string) => {
  const box = page.getByLabel("Tìm theo tên Liên hoan phim");
  // Same keyword already applied (e.g. reopening a form): no new request is sent.
  if ((await box.inputValue()) === keyword) return;
  const listed = page.waitForResponse(
    (response) =>
      response.url().includes("/api/pos/festivals?") &&
      response.url().includes("keyword=") &&
      response.request().method() === "GET"
  );
  await page.getByLabel("Tìm theo tên Liên hoan phim").fill(keyword);
  await listed;
};

const row = (page: Page, name: string) => page.locator("tr.ant-table-row", { hasText: name });

const fillRange = async (item: Locator, from: string, to: string) => {
  const inputs = item.locator(".ant-picker-range input");
  await inputs.nth(0).click();
  await inputs.nth(0).fill(from);
  await inputs.nth(0).press("Enter");
  await inputs.nth(1).fill(to);
  await inputs.nth(1).press("Enter");
};

const formItem = (dialog: Locator, label: string) =>
  dialog
    .locator(".ant-form-item")
    .filter({ has: dialog.page().getByText(label, { exact: true }) })
    .first();

const pickFilms = async (
  session: Session,
  dialog: Locator,
  filmIds: number[],
  shotName?: string
) => {
  const page = session.page;
  await dialog.getByRole("button", { name: "Thêm phim" }).click();
  const picker = modal(page, "Chọn phim Liên hoan phim");
  await expect(picker).toBeVisible();
  await expect(picker.locator("tr.ant-table-row").first()).toBeVisible({ timeout: 30_000 });
  for (const filmId of filmIds) {
    const searched = page.waitForResponse(
      (response) =>
        response.url().includes("/film-options") && response.url().includes(`keyword=${filmId}`)
    );
    await picker.getByLabel("Tìm phim theo tên hoặc mã phim").fill(String(filmId));
    expect((await searched).status()).toBe(200);
    const filmRow = picker.locator("tr.ant-table-row", { hasText: `Mã phim #${filmId}` });
    await expect(filmRow).toBeVisible();
    await filmRow.locator("input[type=checkbox]").check();
  }
  if (shotName) {
    await picker.getByLabel("Tìm phim theo tên hoặc mã phim").fill("");
    await page.waitForTimeout(800);
    await shotAllSizes(session, shotName);
  }
  await picker.getByRole("button", { name: `Thêm ${filmIds.length} phim` }).click();
  await expect(picker).toBeHidden();
};

const filmOrderOnForm = async (dialog: Locator) =>
  (await dialog.locator("[data-testid=festival-film-table] tr.ant-table-row").allInnerTexts()).map(
    (text) => Number(/Mã phim #(\d+)/.exec(text)?.[1])
  );

/** Banner file for the real upload (env file, else a generated 1×1 PNG). */
const bannerFile = async () => {
  if (BANNER_FILE) return BANNER_FILE;
  const dir = await mkdtemp(path.join(os.tmpdir(), "ncc-festival-banner-"));
  const file = path.join(dir, "qa-lhp-banner.png");
  await writeFile(file, Buffer.from(TINY_PNG_BASE64, "base64"));
  return file;
};

/** Upload through the real file chooser (button "Tải ảnh lên"/"Đổi ảnh") → returns the stored URL shown in the preview. */
const uploadBanner = async (page: Page, dialog: Locator) => {
  const chooser = page.waitForEvent("filechooser");
  const uploaded = page.waitForResponse(
    (response) =>
      response.url().includes("/api/pos/v1/attachments/admin/upload") &&
      response.request().method() === "POST",
    { timeout: 60_000 }
  );
  await dialog
    .getByTestId("festival-banner-upload")
    .getByRole("button", { name: /Tải ảnh lên|Đổi ảnh/ })
    .click();
  await (await chooser).setFiles(await bannerFile());
  expect((await uploaded).ok()).toBe(true);
  const preview = dialog.getByAltText("Ảnh banner Liên hoan phim");
  await expect(preview).toHaveAttribute("src", /^https:\/\/res\.anvui\.vn\//);
  const src = (await preview.getAttribute("src"))!;
  expect(src.startsWith("blob:") || src.startsWith("data:")).toBe(false);
  return src;
};

/** Keyboard drag on a dnd-kit handle: Space, arrows, Space. */
const keyboardDrag = async (page: Page, handle: Locator, steps: number) => {
  await handle.focus();
  await page.keyboard.press("Space");
  await page.waitForTimeout(150);
  for (let step = 0; step < Math.abs(steps); step++) {
    await page.keyboard.press(steps > 0 ? "ArrowDown" : "ArrowUp");
    await page.waitForTimeout(150);
  }
  await page.keyboard.press("Space");
  await page.waitForTimeout(300);
};

/**
 * Real mouse drag of a handle onto a target row: passes the 4 px activation distance first, then moves the pointer
 * by exactly the distance between the two rows so the dragged row lands on the target (not one row further).
 */
const mouseDrag = async (page: Page, handle: Locator, target: Locator) => {
  const from = (await handle.boundingBox())!;
  const sourceRow = (await handle
    .locator("xpath=ancestor::*[@data-festival-id or @data-row-key][1]")
    .boundingBox())!;
  const x = from.x + from.width / 2;
  const y = from.y + from.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x, y + (y > 20 ? -6 : 6), { steps: 5 });
  const to = (await target.boundingBox())!;
  await page.mouse.move(x, y + (to.y - sourceRow.y), { steps: 20 });
  await page.waitForTimeout(250);
  await page.mouse.up();
  await page.waitForTimeout(300);
};

const createFestivalApi = async (body: Record<string, unknown>) => {
  const response = await apiFetch("/api/pos/festivals", {
    method: "POST",
    body: JSON.stringify({ description: null, bannerUrl: null, ...body })
  });
  expect(response.status).toBe(201);
  const created = (await response.json()) as Festival;
  createdIds.add(created.id);
  return created;
};

type DisplayOrderItem = { id: number; name: string; version: number; displayStatus: string };

const getDisplayOrder = async (): Promise<DisplayOrderItem[]> => {
  const response = await apiFetch("/api/pos/festivals/display-order");
  expect(response.status).toBe(200);
  return ((await response.json()) as { items: DisplayOrderItem[] }).items;
};

/** Ngày theo giờ VN (YYYY-MM-DD) cách hôm nay `days` ngày. */
const vnDay = (days: number) =>
  new Date(Date.now() + 7 * 3600_000 + days * 86_400_000).toISOString().slice(0, 10);

const openOrderModal = async (page: Page) => {
  const loaded = page.waitForResponse(
    (response) =>
      response.url().includes("/api/pos/festivals/display-order") &&
      response.request().method() === "GET"
  );
  await page.getByRole("button", { name: "Sắp xếp hiển thị" }).click();
  expect((await loaded).status()).toBe(200);
  const dialog = modal(page, "Sắp xếp hiển thị Liên hoan phim");
  await expect(dialog.getByTestId("festival-order-list")).toBeVisible();
  return dialog;
};

const orderRow = (dialog: Locator, name: string) =>
  dialog.getByTestId("festival-order-row").filter({ hasText: name });

const orderIdsOnModal = async (dialog: Locator) =>
  dialog
    .getByTestId("festival-order-row")
    .evaluateAll((rows) => rows.map((row) => Number(row.getAttribute("data-festival-id"))));

/* ---------- Kịch bản ---------- */

let festivalId = 0;
let longFestivalId = 0;
const orderIds = { a: 0, b: 0 };

test.afterAll(async () => {
  if (!isConfigured) return;
  for (const id of createdIds) {
    const festival = await getFestival(id).catch(() => null);
    if (!festival) continue;
    await apiFetch(`/api/pos/festivals/${id}?version=${festival.version}&acknowledgeImpact=true`, {
      method: "DELETE"
    });
  }
});

test("1. danh sách + tạo LHP với 3 phim (form, chọn phim, kéo thứ tự, ẩn phim)", async () => {
  test.setTimeout(240_000);
  const session = await launch();
  try {
    const { page } = session;
    await shotAllSizes(session, "01-list");

    await page.getByRole("button", { name: "Thêm Liên hoan phim" }).click();
    const dialog = modal(page, "Thêm Liên hoan phim");
    await expect(dialog).toBeVisible();
    await shotAllSizes(session, "01b-form-create-empty-light");

    // Phase 2: hai nhóm, không có ô URL banner / ô thứ tự hiển thị, công tắc có nhãn chữ thường.
    await expect(dialog.locator("section[aria-label]")).toHaveCount(2);
    await expect(dialog.getByLabel("Đường dẫn ảnh banner")).toHaveCount(0);
    await expect(dialog.locator(".ant-input-number")).toHaveCount(0);
    await expect(dialog.getByRole("switch", { name: "Công khai" })).not.toBeChecked();

    // Kiểm tra dữ liệu phía client trước khi gửi.
    await dialog.getByRole("button", { name: "Tạo Liên hoan phim" }).click();
    await expect(dialog.getByText("Vui lòng nhập tên Liên hoan phim")).toBeVisible();

    await dialog.getByPlaceholder("Ví dụ: Liên hoan phim Châu Âu 2026").fill(NAME);
    await dialog
      .getByPlaceholder("Giới thiệu ngắn về Liên hoan phim")
      .fill("Dữ liệu kiểm thử E2E Electron (DEV)");
    // Banner thật: hộp chọn file → API upload → chỉ lưu URL trả về.
    const uploadedBanner = await uploadBanner(page, dialog);
    await expect
      .poll(() =>
        dialog
          .getByAltText("Ảnh banner Liên hoan phim")
          .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)
      )
      .toBe(true);
    await resize(session, 1024, 768);
    await page.screenshot({ path: path.join(SHOTS_DIR, "02a-banner-uploaded-1024x768.png") });
    await fillRange(formItem(dialog, "Ngày diễn ra"), "10/12/2026", "20/12/2026");
    await fillRange(formItem(dialog, "Ngày hiển thị trên website"), "06/12/2026", "31/12/2026");

    await pickFilms(session, dialog, [FILMS.a, FILMS.b, FILMS.c], "03-film-picker");
    expect(await filmOrderOnForm(dialog)).toEqual([FILMS.a, FILMS.b, FILMS.c]);
    await expect(dialog.getByRole("button", { name: /^Đưa .* (lên|xuống)$/ })).toHaveCount(0);

    // Đưa phim thứ 3 lên đầu (kéo bằng bàn phím) và ẩn phim 11403 trong LHP.
    await keyboardDrag(
      page,
      dialog.getByRole("button", { name: new RegExp(`Kéo để đổi thứ tự .*#${FILMS.c}\\)`) }),
      -2
    );
    await dialog.getByRole("switch", { name: new RegExp(`#${FILMS.b}\\) trong`) }).click();
    expect(await filmOrderOnForm(dialog)).toEqual([FILMS.c, FILMS.a, FILMS.b]);
    await shotAllSizes(session, "02-form-create");

    const created = page.waitForResponse(
      (response) =>
        /\/api\/pos\/festivals$/.test(response.url()) && response.request().method() === "POST"
    );
    await dialog.getByRole("button", { name: "Tạo Liên hoan phim" }).click();
    const response = await created;
    expect(response.status()).toBe(201);
    expect(response.request().postDataJSON()).not.toHaveProperty("displayOrder");
    expect(response.request().postDataJSON()).toMatchObject({ bannerUrl: uploadedBanner });
    const body = (await response.json()) as Festival;
    festivalId = body.id;
    createdIds.add(festivalId);
    await expect(page.getByText("Đã tạo Liên hoan phim")).toBeVisible();

    const saved = (await getFestival(festivalId))!;
    expect(saved).toMatchObject({
      name: NAME,
      bannerUrl: uploadedBanner,
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      displayFrom: "2026-12-06",
      displayTo: "2026-12-31",
      isPublished: false,
      displayStatus: "UNPUBLISHED"
    });
    expect(
      [...saved.films]
        .sort((l, r) => l.displayOrder - r.displayOrder)
        .map((f) => [f.filmId, f.isPublished])
    ).toEqual([
      [FILMS.c, true],
      [FILMS.a, true],
      [FILMS.b, false]
    ]);
  } finally {
    await quit(session);
  }
});

test("2. sửa: thêm/bỏ phim, đổi ngày hiển thị; xung đột phiên bản → tải bản mới nhất", async () => {
  test.setTimeout(240_000);
  expect(festivalId).toBeGreaterThan(0);
  const session = await launch();
  try {
    const { page } = session;
    await searchList(page, NAME);
    await row(page, NAME).getByRole("button", { name: NAME, exact: true }).click();
    const dialog = modal(page, `Sửa Liên hoan phim #${festivalId}`);
    await expect(dialog.getByText(`Mã phim #${FILMS.a}`)).toBeVisible({ timeout: 30_000 });

    await pickFilms(session, dialog, [FILMS.d]);
    await dialog.getByRole("button", { name: new RegExp(`Bỏ .*#${FILMS.a}\\) khỏi`) }).click();
    await fillRange(formItem(dialog, "Ngày hiển thị trên website"), "06/12/2026", "30/12/2026");
    await shotAllSizes(session, "04-form-edit");

    // Người khác lưu trước (API trực tiếp, cùng version) → form phải báo FESTIVAL_CHANGED.
    const before = (await getFestival(festivalId))!;
    const other = await apiFetch(`/api/pos/festivals/${festivalId}`, {
      method: "PUT",
      body: JSON.stringify({
        ...toBody(before),
        description: "Người khác vừa sửa mô tả",
        version: before.version
      })
    });
    expect(other.status).toBe(200);

    const conflict = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/pos/festivals/${festivalId}`) &&
        response.request().method() === "PUT"
    );
    await dialog.getByRole("button", { name: "Lưu thay đổi" }).click();
    expect((await conflict).status()).toBe(409);
    await expect(dialog.getByText("Có người khác vừa lưu Liên hoan phim này")).toBeVisible();

    const reloaded = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/pos/festivals/${festivalId}`) &&
        response.request().method() === "GET"
    );
    await dialog.getByRole("button", { name: "Tải bản mới nhất" }).click();
    expect((await reloaded).status()).toBe(200);
    await expect(dialog.getByText("Có người khác vừa lưu Liên hoan phim này")).toBeHidden();
    await expect(dialog.getByPlaceholder("Giới thiệu ngắn về Liên hoan phim")).toHaveValue(
      "Người khác vừa sửa mô tả"
    );
    // Bản mới nhất chưa có thay đổi của mình: làm lại.
    expect(await filmOrderOnForm(dialog)).toEqual([FILMS.c, FILMS.a, FILMS.b]);
    await pickFilms(session, dialog, [FILMS.d]);
    await dialog.getByRole("button", { name: new RegExp(`Bỏ .*#${FILMS.a}\\) khỏi`) }).click();
    await fillRange(formItem(dialog, "Ngày hiển thị trên website"), "06/12/2026", "30/12/2026");

    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/pos/festivals/${festivalId}`) &&
        response.request().method() === "PUT"
    );
    await dialog.getByRole("button", { name: "Lưu thay đổi" }).click();
    const savedResponse = await saved;
    expect(savedResponse.status()).toBe(200);
    expect(savedResponse.request().postDataJSON()).toMatchObject({ version: before.version + 1 });
    await expect(page.getByText("Đã lưu Liên hoan phim")).toBeVisible();

    const after = (await getFestival(festivalId))!;
    expect(after.displayTo).toBe("2026-12-30");
    expect(after.description).toBe("Người khác vừa sửa mô tả");
    expect(
      [...after.films].sort((l, r) => l.displayOrder - r.displayOrder).map((f) => f.filmId)
    ).toEqual([FILMS.c, FILMS.b, FILMS.d]);
  } finally {
    await quit(session);
  }
});

test("3. công khai từ danh sách (switch + xác nhận) → Đang hiển thị", async () => {
  test.setTimeout(120_000);
  const session = await launch();
  try {
    const { page } = session;
    await searchList(page, NAME);
    await row(page, NAME)
      .getByRole("switch", { name: `Công khai ${NAME}` })
      .click();
    const confirm = confirmDialog(page, `Công khai “${NAME}” trên website?`);
    await expect(confirm).toContainText("06/12/2026 – 30/12/2026");
    const patched = page.waitForResponse((response) =>
      response.url().endsWith(`/api/pos/festivals/${festivalId}/publish`)
    );
    await confirm.getByRole("button", { name: "Công khai" }).click();
    expect((await patched).status()).toBe(200);
    await expect(page.getByText("Đã công khai Liên hoan phim")).toBeVisible();
    await expect(row(page, NAME).getByText("Đang hiển thị")).toBeVisible();
    expect((await getFestival(festivalId))!.displayStatus).toBe("VISIBLE");
  } finally {
    await quit(session);
  }
});

test("4. quyền chỉ xem: không có nút thêm/xóa, switch khóa, form chỉ xem", async () => {
  test.setTimeout(120_000);
  const session = await launch({ actions: { access: true, list: true, view: true } });
  try {
    const { page } = session;
    await searchList(page, NAME);
    await expect(page.getByRole("button", { name: "Thêm Liên hoan phim" })).toHaveCount(0);
    await expect(row(page, NAME).getByRole("switch", { name: `Công khai ${NAME}` })).toBeDisabled();
    await row(page, NAME)
      .getByRole("button", { name: `Thao tác ${NAME}` })
      .click();
    const menu = page.locator(".ant-dropdown:not(.ant-dropdown-hidden) [role=menu]").last();
    await expect(menu.getByText("Xem chi tiết")).toBeVisible();
    await expect(menu.getByText("Xóa")).toHaveCount(0);
    await menu.getByText("Xem chi tiết").click();
    const dialog = modal(page, `Chi tiết Liên hoan phim #${festivalId}`);
    await expect(dialog.getByText("Bạn chỉ có quyền xem Liên hoan phim này.")).toBeVisible();
    await expect(dialog.getByPlaceholder("Ví dụ: Liên hoan phim Châu Âu 2026")).toBeDisabled();
    await expect(dialog.getByRole("button", { name: "Thêm phim" })).toHaveCount(0);
    await expect(dialog.getByRole("button", { name: "Lưu thay đổi" })).toHaveCount(0);
    await mkdir(SHOTS_DIR, { recursive: true });
    await resize(session, 1366, 768);
    await page.screenshot({ path: path.join(SHOTS_DIR, "05-readonly-1366x768.png") });
  } finally {
    await quit(session);
  }
});

test("5. giao diện tối: danh sách + form (1366×768)", async () => {
  test.setTimeout(120_000);
  const session = await launch({ theme: "dark" });
  try {
    const { page } = session;
    await mkdir(SHOTS_DIR, { recursive: true });
    await resize(session, 1366, 768);
    await searchList(page, NAME);
    await page.screenshot({ path: path.join(SHOTS_DIR, "06-dark-list-1366x768.png") });
    await row(page, NAME).getByRole("button", { name: NAME, exact: true }).click();
    const dialog = modal(page, `Sửa Liên hoan phim #${festivalId}`);
    await expect(dialog.getByText(`Mã phim #${FILMS.d}`)).toBeVisible({ timeout: 30_000 });
    await expect
      .poll(() =>
        dialog
          .getByAltText("Ảnh banner Liên hoan phim")
          .evaluate((image: HTMLImageElement) => image.complete && image.naturalWidth > 0)
      )
      .toBe(true);
    await page.waitForTimeout(500);
    await expectNoPageOverflow(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, "06-dark-form-1366x768.png") });
  } finally {
    await quit(session);
  }
});

test("6. 409 ảnh hưởng hiển thị: ẩn LHP có phim còn suất chiếu (fixture opt-in, công khai lại ngay)", async () => {
  test.skip(!IMPACT_FIXTURE_ID, "Cần E2E_FESTIVAL_IMPACT_FIXTURE_ID");
  test.setTimeout(180_000);
  const fixture = (await getFestival(IMPACT_FIXTURE_ID))!;
  expect(fixture.name.startsWith("[QA-LHP]")).toBe(true);
  expect(fixture.isPublished).toBe(true);
  const session = await launch();
  try {
    const { page } = session;
    await searchList(page, fixture.name);
    const fixtureSwitch = row(page, fixture.name).getByRole("switch", {
      name: `Công khai ${fixture.name}`
    });
    const publishUrl = `/api/pos/festivals/${IMPACT_FIXTURE_ID}/publish`;

    // Lần 1: backend trả 409 → hộp xác nhận liệt kê phim/suất → "Quay lại" thì không đổi gì.
    await fixtureSwitch.click();
    let first = page.waitForResponse((response) => response.url().endsWith(publishUrl));
    await confirmDialog(page, `Ẩn “${fixture.name}” khỏi website?`)
      .getByRole("button", { name: "Ẩn khỏi website" })
      .click();
    expect((await first).status()).toBe(409);
    let impact = confirmDialog(page, "Xác nhận ảnh hưởng hiển thị trên website");
    await expect(impact).toContainText("suất sắp chiếu");
    await expect(impact).toContainText(
      "Không có suất chiếu, đơn hàng, ghế hay thanh toán nào bị hủy."
    );
    await mkdir(SHOTS_DIR, { recursive: true });
    await resize(session, 1366, 768);
    await page.screenshot({ path: path.join(SHOTS_DIR, "07-impact-confirm-1366x768.png") });
    await impact.getByRole("button", { name: "Quay lại" }).click();
    await expect(impact).toBeHidden();
    expect((await getFestival(IMPACT_FIXTURE_ID))!.isPublished).toBe(true);

    // Lần 2: xác nhận → gửi lại cùng request với acknowledgeImpact=true.
    await fixtureSwitch.click();
    first = page.waitForResponse((response) => response.url().endsWith(publishUrl));
    await confirmDialog(page, `Ẩn “${fixture.name}” khỏi website?`)
      .getByRole("button", { name: "Ẩn khỏi website" })
      .click();
    expect((await first).status()).toBe(409);
    impact = confirmDialog(page, "Xác nhận ảnh hưởng hiển thị trên website");
    const acknowledged = page.waitForResponse(
      (response) =>
        response.url().endsWith(publishUrl) &&
        response.request().postDataJSON()?.acknowledgeImpact === true
    );
    await impact.getByRole("button", { name: "Vẫn tiếp tục" }).click();
    const ackResponse = await acknowledged;
    expect(ackResponse.status()).toBe(200);
    expect(ackResponse.request().postDataJSON()).toEqual({
      isPublished: false,
      version: fixture.version,
      acknowledgeImpact: true
    });
    await expect(page.getByText("Đã ẩn Liên hoan phim")).toBeVisible();

    // Khôi phục ngay: công khai lại (không có cảnh báo khi phim xuất hiện trở lại).
    await expect(fixtureSwitch).not.toBeChecked();
    await fixtureSwitch.click();
    const restored = page.waitForResponse((response) => response.url().endsWith(publishUrl));
    await confirmDialog(page, `Công khai “${fixture.name}” trên website?`)
      .getByRole("button", { name: "Công khai" })
      .click();
    expect((await restored).status()).toBe(200);
    await expect(page.getByText("Đã công khai Liên hoan phim")).toBeVisible();
  } finally {
    await quit(session);
    const current = await getFestival(IMPACT_FIXTURE_ID);
    if (current && !current.isPublished) {
      await apiFetch(`/api/pos/festivals/${IMPACT_FIXTURE_ID}/publish`, {
        method: "PATCH",
        body: JSON.stringify({ isPublished: true, version: current.version })
      });
    }
  }
});

test("7. xóa LHP đã tạo (xác nhận) → backend 404", async () => {
  test.setTimeout(120_000);
  expect(festivalId).toBeGreaterThan(0);
  const session = await launch();
  try {
    const { page } = session;
    await searchList(page, NAME);
    await row(page, NAME)
      .getByRole("button", { name: `Thao tác ${NAME}` })
      .click();
    await page
      .locator(".ant-dropdown:not(.ant-dropdown-hidden) [role=menu]")
      .last()
      .getByText("Xóa")
      .click();
    const confirm = confirmDialog(page, `Xóa Liên hoan phim “${NAME}”?`);
    await expect(confirm).toContainText("không bị xóa hay thay đổi");
    const deleted = page.waitForResponse(
      (response) =>
        response.url().includes(`/api/pos/festivals/${festivalId}?`) &&
        response.request().method() === "DELETE"
    );
    await confirm.getByRole("button", { name: "Xóa" }).click();
    expect((await deleted).status()).toBe(200);
    await expect(page.getByText("Đã xóa Liên hoan phim")).toBeVisible();
    await expect(row(page, NAME)).toHaveCount(0);
    expect(await getFestival(festivalId)).toBeNull();
    createdIds.delete(festivalId);
  } finally {
    await quit(session);
  }
});

/* ---------- Phase 2 ---------- */

test("8. bảng phim dài (≥15 phim): kéo chuột thật + tự cuộn; Hủy không đổi thứ tự đã lưu; Lưu gửi thứ tự mới", async () => {
  test.setTimeout(300_000);
  const optionsResponse = await apiFetch("/api/pos/festivals/film-options?current=1&pageSize=50");
  expect(optionsResponse.status).toBe(200);
  const filmIds = ((await optionsResponse.json()) as { data: { filmId: number }[] }).data
    .map((option) => option.filmId)
    .slice(0, LONG_FILM_COUNT);
  test.skip(filmIds.length < 15, "DEV cần ít nhất 15 phim trạng thái Liên hoan phim");
  const created = await createFestivalApi({
    name: LONG_NAME,
    startDate: vnDay(5),
    endDate: vnDay(15),
    displayFrom: vnDay(0),
    displayTo: vnDay(20),
    isPublished: false,
    films: filmIds.map((filmId, index) => ({ filmId, isPublished: true, displayOrder: index + 1 }))
  });
  longFestivalId = created.id;
  const savedOrder = async () =>
    [...(await getFestival(longFestivalId))!.films]
      .sort((l, r) => l.displayOrder - r.displayOrder)
      .map((film) => film.filmId);
  const initialOrder = await savedOrder();

  const session = await launch();
  try {
    const { page } = session;
    await resize(session, 1024, 768);
    const openForm = async () => {
      await searchList(page, LONG_NAME);
      await row(page, LONG_NAME).getByRole("button", { name: LONG_NAME, exact: true }).click();
      const dialog = modal(page, `Sửa Liên hoan phim #${longFestivalId}`);
      await expect(dialog.getByText(`Mã phim #${filmIds[0]}`)).toBeVisible({ timeout: 30_000 });
      return dialog;
    };
    const dragFirstToBottom = async (dialog: Locator) => {
      const body = dialog.locator("[data-testid=festival-film-table] .ant-table-body");
      const scroll = await body.evaluate((element) => ({
        scrollHeight: element.scrollHeight,
        clientHeight: element.clientHeight
      }));
      // Bảng cuộn bên trong (không phải cả modal).
      expect(scroll.scrollHeight).toBeGreaterThan(scroll.clientHeight);
      const handle = dialog.getByRole("button", {
        name: new RegExp(`Kéo để đổi thứ tự .*#${filmIds[0]}\\)`)
      });
      const from = (await handle.boundingBox())!;
      const box = (await body.boundingBox())!;
      const x = from.x + from.width / 2;
      await page.mouse.move(x, from.y + from.height / 2);
      await page.mouse.down();
      await page.mouse.move(x, from.y + from.height / 2 + 10, { steps: 5 });
      // Giữ sát mép dưới vùng cuộn để dnd-kit tự cuộn tới cuối bảng.
      await page.mouse.move(x, box.y + box.height - 6, { steps: 25 });
      await expect
        .poll(() => body.evaluate((element) => element.scrollTop), { timeout: 15_000 })
        .toBeGreaterThan(0);
      await expect
        .poll(
          () =>
            body.evaluate(
              (element) => element.scrollHeight - element.clientHeight - element.scrollTop
            ),
          { timeout: 20_000 }
        )
        .toBeLessThanOrEqual(2);
      await page.mouse.move(x, box.y + box.height - 12, { steps: 3 });
      await page.waitForTimeout(300);
      await page.mouse.up();
      await page.waitForTimeout(400);
      const order = await filmOrderOnForm(dialog);
      expect(order.indexOf(filmIds[0])).toBeGreaterThanOrEqual(filmIds.length - 3);
      return order;
    };

    // Kéo rồi Hủy → bỏ thay đổi: thứ tự đã lưu không đổi.
    let dialog = await openForm();
    await dragFirstToBottom(dialog);
    await shotAllSizes(session, "08-form-long-dragged-light");
    await dialog.getByRole("button", { name: "Hủy" }).click();
    await confirmDialog(page, "Bỏ các thay đổi chưa lưu?")
      .getByRole("button", { name: "Bỏ thay đổi" })
      .click();
    await expect(dialog).toBeHidden();
    expect(await savedOrder()).toEqual(initialOrder);

    // Kéo rồi Lưu → backend nhận đúng thứ tự trên bảng.
    await resize(session, 1024, 768);
    dialog = await openForm();
    const formOrder = await dragFirstToBottom(dialog);
    // Same save also sets a banner (real upload) so the activity log has a banner change.
    const longBanner = await uploadBanner(page, dialog);
    const saved = page.waitForResponse(
      (response) =>
        response.url().endsWith(`/api/pos/festivals/${longFestivalId}`) &&
        response.request().method() === "PUT"
    );
    await dialog.getByRole("button", { name: "Lưu thay đổi" }).click();
    const savedResponse = await saved;
    expect(savedResponse.status()).toBe(200);
    expect(savedResponse.request().postDataJSON()).not.toHaveProperty("displayOrder");
    expect(await savedOrder()).toEqual(formOrder);
    expect((await getFestival(longFestivalId))!.bannerUrl).toBe(longBanner);
  } finally {
    await quit(session);
  }
});

test("9. Sắp xếp hiển thị: kéo chuột thật + Lưu → GET display-order đúng thứ tự mới", async () => {
  test.setTimeout(180_000);
  const base = {
    startDate: vnDay(1),
    endDate: vnDay(10),
    displayFrom: vnDay(0),
    displayTo: vnDay(25),
    isPublished: true,
    films: []
  };
  // Tạo mới ⇒ backend nối vào cuối (MAX+1): A rồi B nằm liền nhau ở cuối danh sách.
  orderIds.a = (await createFestivalApi({ ...base, name: ORDER_NAMES.a })).id;
  orderIds.b = (await createFestivalApi({ ...base, name: ORDER_NAMES.b })).id;
  const before = (await getDisplayOrder()).map((item) => item.id);
  expect(before.indexOf(orderIds.b)).toBe(before.indexOf(orderIds.a) + 1);

  const session = await launch();
  try {
    const { page } = session;
    await resize(session, 1366, 768);
    const dialog = await openOrderModal(page);
    await expect(dialog.getByRole("button", { name: "Lưu thứ tự" })).toBeDisabled();
    await expect(orderRow(dialog, ORDER_NAMES.a).getByText("Đang hiển thị")).toBeVisible();
    await orderRow(dialog, ORDER_NAMES.b).scrollIntoViewIfNeeded();
    await mouseDrag(
      page,
      orderRow(dialog, ORDER_NAMES.b).getByRole("button", {
        name: `Kéo để đổi thứ tự ${ORDER_NAMES.b}`
      }),
      orderRow(dialog, ORDER_NAMES.a)
    );
    const onModal = await orderIdsOnModal(dialog);
    expect(onModal.indexOf(orderIds.b)).toBe(onModal.indexOf(orderIds.a) - 1);
    await shotAllSizes(session, "09-reorder-dragged-light");

    const patched = page.waitForResponse(
      (response) =>
        response.url().includes("/api/pos/festivals/display-order") &&
        response.request().method() === "PATCH"
    );
    await dialog.getByRole("button", { name: "Lưu thứ tự" }).click();
    const response = await patched;
    expect(response.status()).toBe(200);
    const sent = response.request().postDataJSON() as {
      items: { festivalId: number; version: number }[];
    };
    expect(sent.items.map((item) => item.festivalId)).toEqual(onModal);
    await expect(page.getByText("Đã lưu thứ tự hiển thị Liên hoan phim")).toBeVisible();
    await expect(dialog).toBeHidden();

    const after = (await getDisplayOrder()).map((item) => item.id);
    expect(after).toEqual(onModal);
  } finally {
    await quit(session);
  }
});

test("10. Sắp xếp hiển thị: 409 FESTIVAL_ORDER_CHANGED (người khác lưu trước) → Tải lại", async () => {
  test.setTimeout(180_000);
  expect(orderIds.a && orderIds.b).toBeTruthy();
  const session = await launch();
  try {
    const { page } = session;
    await resize(session, 1366, 768);
    const dialog = await openOrderModal(page);

    // Người khác đổi lại thứ tự qua API với version hiện tại → version modal đang giữ bị cũ.
    const current = await getDisplayOrder();
    const swapped = [...current];
    const ia = swapped.findIndex((item) => item.id === orderIds.a);
    const ib = swapped.findIndex((item) => item.id === orderIds.b);
    [swapped[ia], swapped[ib]] = [swapped[ib], swapped[ia]];
    const other = await apiFetch("/api/pos/festivals/display-order", {
      method: "PATCH",
      body: JSON.stringify({
        items: swapped.map((item) => ({ festivalId: item.id, version: item.version }))
      })
    });
    expect(other.status).toBe(200);

    // Một PATCH khác với version cũ (đã đọc trước khi người khác lưu) cũng bị 409.
    const stale = await apiFetch("/api/pos/festivals/display-order", {
      method: "PATCH",
      body: JSON.stringify({
        items: current.map((item) => ({ festivalId: item.id, version: item.version }))
      })
    });
    expect(stale.status).toBe(409);
    expect(((await stale.json()) as { code: string }).code).toBe("FESTIVAL_ORDER_CHANGED");

    await mouseDrag(
      page,
      orderRow(dialog, ORDER_NAMES.a).getByRole("button", {
        name: `Kéo để đổi thứ tự ${ORDER_NAMES.a}`
      }),
      orderRow(dialog, ORDER_NAMES.b)
    );
    const conflict = page.waitForResponse(
      (response) =>
        response.url().includes("/api/pos/festivals/display-order") &&
        response.request().method() === "PATCH"
    );
    await dialog.getByRole("button", { name: "Lưu thứ tự" }).click();
    const conflictResponse = await conflict;
    expect(conflictResponse.status()).toBe(409);
    expect(((await conflictResponse.json()) as { code: string }).code).toBe(
      "FESTIVAL_ORDER_CHANGED"
    );
    await expect(dialog.getByText("Danh sách Liên hoan phim vừa thay đổi")).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Lưu thứ tự" })).toBeDisabled();
    await page.screenshot({ path: path.join(SHOTS_DIR, "10-reorder-409-1366x768.png") });

    const reloaded = page.waitForResponse(
      (response) =>
        response.url().includes("/api/pos/festivals/display-order") &&
        response.request().method() === "GET"
    );
    await dialog.getByRole("button", { name: "Tải lại" }).click();
    expect((await reloaded).status()).toBe(200);
    await expect(dialog.getByText("Danh sách Liên hoan phim vừa thay đổi")).toBeHidden();
    expect(await orderIdsOnModal(dialog)).toEqual((await getDisplayOrder()).map((i) => i.id));
    await expect(dialog.getByRole("button", { name: "Lưu thứ tự" })).toBeDisabled();
  } finally {
    await quit(session);
  }
});

test("11. quyền chỉ xem: Sắp xếp hiển thị mở được nhưng không có nút Lưu, tay nắm bị khóa", async () => {
  test.setTimeout(120_000);
  const session = await launch({ actions: READ_ONLY_ACTIONS });
  try {
    const { page } = session;
    const dialog = await openOrderModal(page);
    await expect(dialog.getByText("Bạn chỉ có quyền xem thứ tự.", { exact: false })).toBeVisible();
    await expect(dialog.getByRole("button", { name: "Lưu thứ tự" })).toHaveCount(0);
    if (orderIds.a) {
      await expect(
        orderRow(dialog, ORDER_NAMES.a).getByRole("button", {
          name: `Kéo để đổi thứ tự ${ORDER_NAMES.a}`
        })
      ).toBeDisabled();
    }
    await mkdir(SHOTS_DIR, { recursive: true });
    await resize(session, 1024, 768);
    await page.screenshot({ path: path.join(SHOTS_DIR, "11-reorder-readonly-1024x768.png") });
  } finally {
    await quit(session);
  }
});

test("12. Lịch sử hoạt động hiển thị các dòng Liên hoan phim (tạo/sửa/thứ tự hiển thị)", async () => {
  test.setTimeout(150_000);
  const session = await launch({
    extraPermissions: [
      { permissionKey: "access_history", actions: { access: true, list: true, view: true } }
    ]
  });
  try {
    const { page } = session;
    await resize(session, 1366, 768);
    await page.evaluate(() => {
      window.location.hash = "#/access-history";
    });
    await page.getByRole("button", { name: /^Bộ lọc/ }).click();
    const filter = page.locator(".ant-modal").filter({ hasText: "Loại dữ liệu" });
    await filter.getByLabel("Loại dữ liệu").click();
    const active = page.locator(".ant-select-dropdown:visible .ant-select-item-option-active");
    for (let step = 0; step < 80; step++) {
      if ((await active.textContent())?.trim() === "Liên hoan phim") break;
      await page.keyboard.press("ArrowDown");
    }
    await expect(active).toHaveText("Liên hoan phim");
    await page.keyboard.press("Enter");
    const listed = page.waitForResponse(
      (response) => response.url().includes("/audit-log") && response.url().includes("Festival")
    );
    await filter.getByRole("button", { name: "Tìm kiếm" }).click();
    expect((await listed).ok()).toBe(true);
    const table = page.locator(".ant-table-tbody");
    await expect(table.getByText(LONG_NAME).first()).toBeVisible({ timeout: 30_000 });
    await expect(table.getByText("Thứ tự hiển thị Liên hoan phim").first()).toBeVisible();
    await expectNoPageOverflow(page);
    await page.screenshot({ path: path.join(SHOTS_DIR, "12-access-history-1366x768.png") });

    const rows = page.locator(".ant-table-tbody tr.ant-table-row");
    const openDetails = async (target: Locator, shot: string, expected: string[]) => {
      await target.getByRole("button", { name: /Xem chi tiết/ }).click();
      const drawer = page.getByRole("dialog").last();
      for (const text of expected) await expect(drawer).toContainText(text);
      await page.waitForTimeout(400);
      await page.screenshot({ path: path.join(SHOTS_DIR, shot) });
      await page.keyboard.press("Escape");
      await expect(drawer).toBeHidden();
    };
    await openDetails(
      rows.filter({ hasText: "Thứ tự hiển thị Liên hoan phim" }).first(),
      "12b-access-history-display-order-detail-1366x768.png",
      ["Thứ tự hiển thị sự kiện", ORDER_NAMES.a, ORDER_NAMES.b]
    );
    // Latest update of the long festival = drag + banner upload of scenario 8.
    await openDetails(
      rows.filter({ hasText: LONG_NAME }).filter({ hasText: "Cập nhật" }).first(),
      "12c-access-history-banner-change-detail-1366x768.png",
      ["Banner", "Thứ tự phim"]
    );
  } finally {
    await quit(session);
  }
});

test("13. ảnh chụp form + Sắp xếp hiển thị ở 1024×768 / 1366×768 / 1920×1080, sáng và tối", async () => {
  test.setTimeout(300_000);
  expect(longFestivalId).toBeGreaterThan(0);
  for (const theme of ["light", "dark"] as const) {
    const session = await launch({ theme });
    try {
      const { page } = session;
      await searchList(page, LONG_NAME);
      await row(page, LONG_NAME).getByRole("button", { name: LONG_NAME, exact: true }).click();
      const dialog = modal(page, `Sửa Liên hoan phim #${longFestivalId}`);
      await expect(
        dialog.locator("[data-testid=festival-film-table] tr.ant-table-row").first()
      ).toBeVisible({
        timeout: 30_000
      });
      await shotAllSizes(session, `13-form-long-${theme}`);
      // Header/footer cố định, bảng phim cuộn bên trong ở cả 3 kích thước.
      for (const size of SIZES) {
        await resize(session, size.width, size.height);
        await page.waitForTimeout(300);
        const layout = await dialog.evaluate((root) => {
          const container = root.querySelector<HTMLElement>(".ant-modal-container")!;
          return {
            fits: container.getBoundingClientRect().bottom <= window.innerHeight,
            footerVisible:
              root.querySelector<HTMLElement>(".ant-modal-footer")!.getBoundingClientRect()
                .bottom <= window.innerHeight
          };
        });
        expect(layout, `${theme} ${size.name}`).toMatchObject({ fits: true, footerVisible: true });
      }
      await dialog.getByRole("button", { name: "Hủy" }).click();
      await expect(dialog).toBeHidden();
      const order = await openOrderModal(page);
      await expect(order.getByTestId("festival-order-row").first()).toBeVisible();
      await shotAllSizes(session, `13-reorder-${theme}`);
    } finally {
      await quit(session);
    }
  }
});
