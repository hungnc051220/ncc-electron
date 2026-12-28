/**
 * Hotfix "treo khi xác nhận tạo/xóa suất chiếu": Electron thật, backend DEV (mặc định testapiv3), kế hoạch QA có trên
 * 100 suất. Đo: thời gian từ bấm xác nhận tới khi popup đóng, request danh sách suất sau thao tác,
 * long task / CPU / bộ nhớ renderer, độ phản hồi renderer (evaluate có timeout).
 *
 * Chạy:
 *   npx electron-vite build
 *   PS_E2E=1 PS_E2E_QA_ENV=<repo backend>/.checkin-app-qa.env PS_E2E_IDS=<file JSON id suất QA được phép xóa> \
 *     npx playwright test -c playwright.electron.config.ts e2e/electron/plan-screening-mutation.spec.ts --trace off
 * Bản cài DEV tự mở DevTools lúc khởi động (điều kiện gây kẹt popup): build như bản DEV bằng
 *   APP_ENABLE_DEVTOOLS=true APP_RELEASE_CHANNEL=dev npx electron-vite build
 * Tùy chọn: PS_E2E_EXE (chạy bản cài đặt đóng gói, vd. ncc-system-dev.exe), PS_E2E_CLOSE_DEVTOOLS=1 (đóng DevTools tự
 * mở, để đối chứng), PS_E2E_API (backend khác), PS_E2E_PLAN / PS_E2E_PLAN_ID (tên / id kế hoạch, mặc định QA 12137),
 * PS_E2E_REPORT (file JSON số liệu), PS_E2E_SHOTS (thư mục ảnh khi lỗi); cả hai đặt ngoài repo.
 * Chỉ xóa id trong PS_E2E_IDS; suất do test tạo được ghi thêm vào file đó để dọn. Mật khẩu chỉ đọc từ file QA.
 */
import {
  _electron as electron,
  expect,
  test,
  type ElectronApplication,
  type Page,
  type Route
} from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { mkdtemp, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";

const IS_ENABLED = process.env.PS_E2E === "1";
const API = process.env.PS_E2E_API || "https://testapiv3.chieuphimquocgia.com.vn";
const PLAN_NAME = process.env.PS_E2E_PLAN || "QA_TICKET_PRICING_2027";
const IDS_FILE = process.env.PS_E2E_IDS || "";
const REPORT = process.env.PS_E2E_REPORT;
const SIZE = { width: 1024, height: 768 };
/** Ngưỡng "không treo": popup phải đóng trong thời gian này kể cả khi tải lại danh sách chậm / lỗi. */
const CLOSE_BUDGET_MS = 5_000;
const LIST_PATH = "/api/pos/plan-screenings";

test.skip(!IS_ENABLED, "Đặt PS_E2E=1 (cần backend DEV, tài khoản QA và danh sách id suất QA)");
test.describe.configure({ mode: "serial" });
test.setTimeout(300_000);

const qa: Record<string, string> = IS_ENABLED
  ? Object.fromEntries(
      readFileSync(process.env.PS_E2E_QA_ENV!, "utf8")
        .split(/\r?\n/)
        .filter((line) => /^[A-Z0-9_]+=/.test(line))
        .map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)])
    )
  : {};
const readIds = (): number[] => (IDS_FILE ? JSON.parse(readFileSync(IDS_FILE, "utf8")) : []);
const writeIds = (ids: number[]) => IDS_FILE && writeFileSync(IDS_FILE, JSON.stringify(ids));

const report: Record<string, unknown> = {};
const record = (name: string, value: unknown) => {
  report[name] = value;
  console.log(`[metric] ${name}: ${JSON.stringify(value)}`);
  if (REPORT) writeFileSync(REPORT, JSON.stringify(report, null, 2));
};

let app: ElectronApplication;
let page: Page;

interface NetEvent {
  method: string;
  path: string;
  page?: string;
  start: number;
  end?: number;
  status?: number | "failed";
}
const net: NetEvent[] = [];

const launch = async () => {
  const profile = await mkdtemp(path.join(os.tmpdir(), "ncc-ps-e2e-"));
  await writeFile(
    path.join(profile, "config.json"),
    JSON.stringify({ apiBaseUrl: API, socketUrl: API.replace(/^http/, "ws"), theme: "light" })
  );
  const env = { ...process.env } as Record<string, string>;
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.ELECTRON_RENDERER_URL;
  // PS_E2E_EXE: chạy bản cài đặt đóng gói (vd. ncc-system-dev.exe) thay cho build trong thư mục hiện tại.
  const exe = process.env.PS_E2E_EXE;
  app = await electron.launch(
    exe
      ? { executablePath: exe, args: [`--user-data-dir=${profile}`], env }
      : { args: [`--user-data-dir=${profile}`, "."], cwd: process.cwd(), env }
  );
  page = await app.firstWindow();
  // PS_E2E_CLOSE_DEVTOOLS=1: đóng cửa sổ DevTools mà bản cài DEV tự mở lúc khởi động (đối chứng).
  if (process.env.PS_E2E_CLOSE_DEVTOOLS === "1")
    await app.evaluate(({ BrowserWindow }) => {
      const contents = BrowserWindow.getAllWindows()[0].webContents;
      const close = () => contents.closeDevTools();
      contents.on("devtools-opened", close);
      close();
    });
  await app.evaluate(({ BrowserWindow }, size) => {
    const window = BrowserWindow.getAllWindows()[0];
    window.setKiosk(false);
    window.setContentBounds({ x: 0, y: 0, ...size });
  }, SIZE);
  await page.evaluate(() =>
    localStorage.setItem(
      "pos-settings",
      JSON.stringify({ state: { posName: "E2E Lịch chiếu", posShortName: "E2EPS" }, version: 0 })
    )
  );
  await page.reload();
  await page.getByLabel("Tên đăng nhập").fill(qa.QA_ADMIN_USERNAME);
  await page.getByLabel("Mật khẩu").fill(qa.QA_ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page).not.toHaveURL(/#\/login/, { timeout: 30_000 });
  await page.waitForLoadState("networkidle");

  page.on("request", (request) => {
    const url = new URL(request.url());
    if (!url.pathname.startsWith(LIST_PATH)) return;
    net.push({
      method: request.method(),
      path: url.pathname,
      page: url.searchParams.get("current") ?? undefined,
      start: Date.now()
    });
  });
  const finish = (url: string, method: string, status: number | "failed") => {
    const pathname = new URL(url).pathname;
    const event = net.find((item) => !item.end && item.method === method && item.path === pathname);
    if (event) Object.assign(event, { end: Date.now(), status });
  };
  page.on("response", (response) =>
    finish(response.url(), response.request().method(), response.status())
  );
  page.on("requestfailed", (request) => finish(request.url(), request.method(), "failed"));
  page.on("pageerror", (error) => console.log(`[pageerror] ${error.message}`));
  page.on("console", (message) => {
    if (["error", "warning"].includes(message.type()))
      console.log(`[console.${message.type()}] ${message.text().slice(0, 300)}`);
  });
  record("appVersion", await app.evaluate(({ app: electronApp }) => electronApp.getVersion()));

  await page.evaluate(() => {
    const target = window as unknown as { __longTasks: number[] };
    target.__longTasks = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) target.__longTasks.push(Math.round(entry.duration));
    }).observe({ type: "longtask", buffered: true });
  });
};

const apiToken = async () => {
  const response = await fetch(`${API}/api/pos/staff/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username: qa.QA_ADMIN_USERNAME, password: qa.QA_ADMIN_PASSWORD })
  });
  return ((await response.json()) as { access_token: string }).access_token;
};
const planId = Number(process.env.PS_E2E_PLAN_ID || 12137);
/** Nhóm trạng thái trong ô chọn kế hoạch; không có trong bảng = Đang cập nhật. */
const PLAN_GROUPS: Record<number, string> = { 1: "Chờ duyệt", 3: "Đã duyệt", 4: "Đã duyệt" };
const planStatus = async () => {
  const response = await fetch(`${API}/api/pos/plan-cinema/${planId}`, {
    headers: { Authorization: `Bearer ${await apiToken()}` }
  });
  return ((await response.json()) as { status: number }).status;
};

const goto = (hash: string) =>
  page.evaluate((target) => {
    window.location.hash = target;
  }, hash);

/** Các chế độ xem của màn; "Danh sách suất" + thẻ "Tất cả" hiện mọi suất của kế hoạch trong một bảng. */
const openView = (name: string) =>
  page.locator(".ant-segmented-item").filter({ hasText: name }).click();
const showAllDays = () => page.getByRole("tab", { name: /^Tất cả/ }).click();

const openScheduling = async () => {
  await goto("#/plan-cinema");
  await expect(page.getByRole("button", { name: "Thêm kế hoạch" })).toBeVisible({
    timeout: 30_000
  });
  await page.keyboard.press("Control+k");
  const browser = page.locator(".ant-popover:visible").last();
  await browser.getByPlaceholder("Tìm kế hoạch theo tên").fill(PLAN_NAME);
  const group = PLAN_GROUPS[await planStatus()] ?? "Đang cập nhật";
  await browser.getByRole("tab", { name: new RegExp(group) }).click();
  await browser.locator("button[aria-current]").filter({ hasText: PLAN_NAME }).first().click();
  await expect(page.getByRole("button", { name: PLAN_NAME }).first()).toBeVisible({
    timeout: 30_000
  });
  await openView("Danh sách suất");
  await showAllDays();
  await expect(rows().first()).toBeVisible({ timeout: 30_000 });
};

const rows = () => page.locator(".ant-table-tbody tr[data-row-key]");
const row = (id: number) => page.locator(`tr[data-row-key="${id}"]`);
const refreshPlan = async () => {
  await page.getByRole("button", { name: "Thao tác khác" }).click();
  await page.getByRole("menuitem", { name: "Làm mới dữ liệu" }).click();
};
/** Danh sách đủ khi số dòng = total của backend (mọi trang đã tải). */
const expectRowCount = async (expected: number) =>
  expect.poll(() => rows().count(), { timeout: 30_000 }).toBe(expected);

const backendTotal = async (): Promise<{ total: number; ids: number[] }> => {
  const token = await apiToken();
  const filter = encodeURIComponent(JSON.stringify({ planCinemaId: planId }));
  const response = await fetch(`${API}${LIST_PATH}?current=1&pageSize=1000&filter=${filter}`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  const body = (await response.json()) as { total: number; data: { id: number }[] };
  return { total: body.total, ids: body.data.map((item) => item.id) };
};

/** Renderer còn phản hồi: evaluate trả về trong 2 giây. */
const pingRenderer = async () => {
  const started = Date.now();
  const ok = await Promise.race([
    page.evaluate(() => true).then(() => true),
    new Promise<boolean>((resolve) => setTimeout(() => resolve(false), 2_000))
  ]);
  return { ok, ms: Date.now() - started };
};

const rendererMetrics = async () =>
  app.evaluate(({ app: electronApp, webContents }) => {
    const pid = webContents.getAllWebContents()[0]?.getOSProcessId();
    const metric = electronApp.getAppMetrics().find((item) => item.pid === pid);
    return {
      cpuPercent: Math.round(metric?.cpu.percentCPUUsage ?? -1),
      workingSetMB: Math.round((metric?.memory.workingSetSize ?? 0) / 1024)
    };
  });

/** Popup antd đang hiển thị: trạng thái chuyển động, overlay và khả năng bấm (pointer-events). */
const modalState = () =>
  page.evaluate(() =>
    [...document.querySelectorAll(".ant-modal-wrap")]
      .filter((wrap) => getComputedStyle(wrap).display !== "none")
      .map((wrap) => {
        const modal = wrap.querySelector(".ant-modal");
        const mask = wrap.parentElement?.querySelector(".ant-modal-mask");
        return {
          title: wrap.querySelector(".ant-modal-title, .ant-modal-confirm-title")?.textContent,
          motion: String(modal?.className ?? "").match(/ant-zoom-\w+(-\w+)?/g) ?? [],
          // `.ant-modal` luôn `pointer-events: none` (antd); phần nhận chuột là khung bên trong.
          pointerEvents: (() => {
            const box = modal?.querySelector(".ant-modal-container, .ant-modal-content");
            return box ? getComputedStyle(box).pointerEvents : null;
          })(),
          maskOpacity: mask ? getComputedStyle(mask).opacity : null,
          okLoading: !!wrap.querySelector(".ant-btn-loading")
        };
      })
  );

const devToolsOpened = () =>
  app.evaluate(({ BrowserWindow }) =>
    BrowserWindow.getAllWindows()[0].webContents.isDevToolsOpened()
  );

/**
 * Bấm xác nhận rồi đo tới khi popup đóng (tối đa 20 giây), ping renderer trong lúc chờ và thêm 5 giây sau đó.
 * Trả về thời gian đóng popup (null = không đóng, kèm trạng thái popup lúc đó), request danh sách phát sinh, long task.
 */
const measure = async (
  name: string,
  confirm: () => Promise<void>,
  dialogClosed: () => Promise<boolean>
) => {
  const netStart = net.length;
  await page.evaluate(() => {
    (window as unknown as { __longTasks: number[] }).__longTasks = [];
  });
  const before = await rendererMetrics();
  const started = Date.now();
  await confirm();
  let closedMs: number | null = null;
  const pings: { ok: boolean; ms: number }[] = [];
  while (Date.now() - started < 20_000) {
    pings.push(await pingRenderer());
    if (await dialogClosed().catch(() => false)) {
      closedMs = Date.now() - started;
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  const stuck = closedMs === null ? await modalState() : null;
  // Theo dõi thêm 5 giây sau khi đóng: không có vòng lặp request / long task kéo dài.
  for (let index = 0; index < 10; index += 1) {
    pings.push(await pingRenderer());
    await new Promise((resolve) => setTimeout(resolve, 500));
  }
  const after = await rendererMetrics();
  const longTasks = await page.evaluate(
    () => (window as unknown as { __longTasks: number[] }).__longTasks
  );
  const requests = net.slice(netStart).map((item) => ({
    method: item.method,
    path: item.path.replace(LIST_PATH, "") || "/",
    page: item.page,
    startMs: item.start - started,
    durationMs: item.end ? item.end - item.start : null,
    status: item.status ?? "pending"
  }));
  const result = {
    closedMs,
    stuck,
    devToolsOpened: await devToolsOpened(),
    unresponsivePings: pings.filter((ping) => !ping.ok).length,
    maxPingMs: Math.max(...pings.map((ping) => ping.ms)),
    longTaskCount: longTasks.length,
    longTaskMaxMs: Math.max(0, ...longTasks),
    longTaskTotalMs: longTasks.reduce((sum, value) => sum + value, 0),
    renderer: { before, after },
    listGets: requests.filter((item) => item.method === "GET").length,
    requests
  };
  record(name, result);
  return result;
};

const deleteDialog = () => page.locator(".ant-modal-confirm").filter({ hasText: /Xóa \d+ suất/ });

const deleteViaUi = async (name: string, ids: number[]) => {
  for (const id of ids) {
    const checkbox = row(id).locator('input[type="checkbox"]');
    await checkbox.scrollIntoViewIfNeeded();
    await checkbox.check();
  }
  await page.getByRole("button", { name: /Xóa$/ }).click();
  await expect(deleteDialog()).toBeVisible();
  return measure(
    name,
    () => deleteDialog().locator(".ant-btn-dangerous").click(),
    async () => !(await deleteDialog().isVisible())
  );
};

/** Ngăn "Thêm suất hàng loạt". Lưu xong ngăn vẫn mở để thêm tiếp, ô giờ được xóa trắng. */
const createDrawer = () => page.getByRole("dialog").filter({ hasText: "Thêm suất hàng loạt" });
const saveButton = () => createDrawer().getByRole("button", { name: /^Thêm \d+ suất chiếu$/ });
const isFormReset = () =>
  createDrawer().getByRole("button", { name: "Nhập giờ chiếu" }).isVisible();
const closeDrawer = async () => {
  await createDrawer().locator(".ant-drawer-close").click();
  await expect(createDrawer()).toBeHidden();
};
const ddmmyyyy = (date: string) => date.split("-").reverse().join("/");

/** Điền form thêm suất (phim + phòng của suất QA mẫu), chờ giá bảng tải xong. */
const fillCreateForm = async (date: string, time: string) => {
  const token = await apiToken();
  const sampleId = readIds()[0];
  const sample = (await (
    await fetch(`${API}${LIST_PATH}/${sampleId}`, { headers: { Authorization: `Bearer ${token}` } })
  ).json()) as { filmInfo: { filmName: string }; roomInfo: { name: string } };
  // Ngày đang chọn trên thẻ ngày được điền sẵn vào form.
  const day = page.getByLabel("Chọn ngày khác");
  await day.click();
  await day.fill(ddmmyyyy(date));
  await day.press("Enter");
  await page.getByRole("button", { name: "Thêm hàng loạt" }).click();
  const drawer = createDrawer();
  await expect(drawer).toBeVisible();
  const film = drawer.getByRole("combobox").first();
  await film.click();
  await film.fill(sample.filmInfo.filmName.slice(0, 10));
  await page
    .locator(".ant-select-item-option")
    .filter({ hasText: sample.filmInfo.filmName })
    .first()
    .click();
  await drawer.locator(`button[title="${sample.roomInfo.name}"]`).click();
  const priced = page.waitForResponse(
    (response) => new URL(response.url()).pathname === "/api/pos/pricing/plan-pricing",
    { timeout: 30_000 }
  );
  const times = drawer.locator(".ant-select-multiple input").last();
  await times.fill(time);
  await times.press("Enter");
  expect((await priced).status()).toBeLessThan(300);
  await expect(saveButton()).toBeEnabled({ timeout: 20_000 });
};

/** Khung giờ còn trống (ngày QA 25–29/01/2027, phòng của suất mẫu): lần chạy trước có thể đã tạo suất. */
const CREATE_DATES = ["2027-01-25", "2027-01-26", "2027-01-27", "2027-01-28", "2027-01-29"];
const freeSlot = async (): Promise<{ date: string; time: string }> => {
  const token = await apiToken();
  const filter = encodeURIComponent(
    JSON.stringify({
      planCinemaId: planId,
      projectDate: { between: [CREATE_DATES[0], CREATE_DATES[CREATE_DATES.length - 1]] }
    })
  );
  const body = (await (
    await fetch(`${API}${LIST_PATH}?current=1&pageSize=500&filter=${filter}`, {
      headers: { Authorization: `Bearer ${token}` }
    })
  ).json()) as { data: { projectTime: string }[] };
  const taken = body.data.map((item) => new Date(item.projectTime).getTime());
  for (const date of CREATE_DATES)
    for (let hour = 6; hour <= 21; hour += 3) {
      const time = `${String(hour).padStart(2, "0")}:00`;
      const slot = new Date(`${date}T${time}:00+07:00`).getTime();
      if (taken.every((value) => Math.abs(value - slot) >= 150 * 60_000)) return { date, time };
    }
  throw new Error("Hết khung giờ trống 25–29/01/2027: dọn suất QA trước khi chạy lại");
};

const createViaUi = async (name: string, date: string, time: string) => {
  await fillCreateForm(date, time);
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === LIST_PATH,
    { timeout: 30_000 }
  );
  const result = await measure(name, () => saveButton().click(), isFormReset);
  const response = await saved;
  expect(response.status()).toBe(201);
  const created = ((await response.json()) as { id: number }).id;
  writeIds([...readIds(), created]);
  await closeDrawer();
  await showAllDays();
  return { result, created };
};

/** Danh sách suất sau thao tác: route GET danh sách để làm chậm / lỗi (chỉ request phát sinh sau khi bật). */
const routeList = async (mode: "slow" | "fail") => {
  const handler = async (route: Route) => {
    if (route.request().method() !== "GET") return route.fallback();
    if (mode === "slow") {
      await new Promise((resolve) => setTimeout(resolve, 8_000));
      return route.fallback();
    }
    return route.fulfill({
      status: 500,
      contentType: "application/json",
      body: JSON.stringify({ statusCode: 500, message: "QA lỗi giả lập danh sách suất" })
    });
  };
  await page.route(new RegExp(`${LIST_PATH}\\?`), handler);
  return () => page.unroute(new RegExp(`${LIST_PATH}\\?`), handler);
};

test.beforeAll(async () => {
  await launch();
  await openScheduling().catch(async (error) => {
    const shots = process.env.PS_E2E_SHOTS;
    if (shots) await page.screenshot({ path: path.join(shots, "fail-open-scheduling.png") });
    throw error;
  });
});

test.afterEach(async () => {
  const testInfo = test.info();
  const shots = process.env.PS_E2E_SHOTS;
  if (shots && testInfo.status !== testInfo.expectedStatus)
    await page?.screenshot({
      path: path.join(
        shots,
        `fail-${testInfo.title.slice(0, 20).replace(/[^\p{L}\d]+/gu, "-")}.png`
      )
    });
});

test.afterAll(async () => {
  await app?.evaluate((electronApp) => electronApp.app.exit(0)).catch(() => undefined);
});

test("Kế hoạch trên 100 suất: tải đủ mọi trang, không lặp request", async () => {
  const first = net.find((item) => item.method === "GET" && item.path === LIST_PATH);
  expect(first).toBeTruthy();
  expect(readIds().length).toBeGreaterThan(5);
  const { total } = await backendTotal();
  expect(total).toBeGreaterThan(100);
  await expectRowCount(total);
  const gets = net.filter((item) => item.method === "GET" && item.path === LIST_PATH).length;
  record("initialLoad", { total, listGets: gets });
  // Suất của kế hoạch (500 suất mỗi trang) và suất của kế hoạch khác trong cùng khoảng ngày; kế hoạch mở mặc định lúc
  // vào màn cũng tải hai danh sách này.
  expect(gets).toBeLessThanOrEqual(2 * (Math.ceil(total / 500) + 3));
});

test("Mở / đóng popup liên tục: luôn có overlay, popup bấm được", async () => {
  await row(readIds()[0]).locator('input[type="checkbox"]').check();
  let rounds = 0;
  for (; rounds < 10; rounds += 1) {
    await page.getByRole("button", { name: /Xóa$/ }).click();
    await expect(deleteDialog()).toBeVisible();
    // Hết chuyển động mở: không còn lớp ant-zoom-*, overlay hiện rõ, popup nhận chuột.
    await expect
      .poll(async () => (await modalState())[0], { timeout: 3_000 })
      .toMatchObject({ motion: [], pointerEvents: "auto", maskOpacity: "1" });
    await deleteDialog().getByRole("button", { name: "Hủy" }).click();
    await expect.poll(() => modalState(), { timeout: 3_000 }).toEqual([]);
  }
  record("modalOpenClose", { rounds, devToolsOpened: await devToolsOpened() });
  await page.getByRole("button", { name: "Bỏ chọn" }).click();
});

test("Tạo một suất: form lưu xong ngay, suất mới có trong danh sách", async () => {
  const { total } = await backendTotal();
  const slot = await freeSlot();
  const { result, created } = await createViaUi("createOne", slot.date, slot.time);
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  await expectRowCount(total + 1);
  await expect(row(created)).toHaveCount(1);
});

test("Tạo khi tải lại danh sách chậm 8 giây: form không chờ danh sách", async () => {
  const { total } = await backendTotal();
  const slot = await freeSlot();
  await fillCreateForm(slot.date, slot.time);
  // Lần đọc lịch phòng ngay trước khi lưu là bước kiểm tra trùng giờ nên phải chờ; chỉ làm chậm lần tải lại sau khi lưu.
  let restore = async () => {};
  const saved = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === LIST_PATH,
    { timeout: 30_000 }
  );
  const slowed = page
    .waitForRequest(
      (request) => request.method() === "POST" && new URL(request.url()).pathname === LIST_PATH
    )
    .then(async () => {
      restore = await routeList("slow");
    });
  const result = await measure("createSlowRefetch", () => saveButton().click(), isFormReset);
  const created = ((await (await saved).json()) as { id: number }).id;
  writeIds([...readIds(), created]);
  await slowed;
  await restore();
  await closeDrawer();
  await showAllDays();
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  await expectRowCount(total + 1);
});

test("Xóa một suất: popup đóng ngay, danh sách đúng", async () => {
  const ids = readIds();
  const target = ids[0];
  const { total } = await backendTotal();
  const result = await deleteViaUi("deleteOne", [target]);
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  writeIds(ids.filter((id) => id !== target));
  await expectRowCount(total - 1);
  await expect(row(target)).toHaveCount(0);
});

test("Xóa nhiều suất: popup đóng ngay, danh sách đúng", async () => {
  const ids = readIds();
  const targets = ids.slice(0, 5);
  const { total } = await backendTotal();
  const result = await deleteViaUi("deleteMany", targets);
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  writeIds(ids.filter((id) => !targets.includes(id)));
  await expectRowCount(total - targets.length);
  for (const id of targets) await expect(row(id)).toHaveCount(0);
});

test("Xóa khi tải lại danh sách chậm 8 giây: popup không chờ danh sách", async () => {
  const ids = readIds();
  const target = ids[0];
  const { total } = await backendTotal();
  const restore = await routeList("slow");
  const result = await deleteViaUi("deleteSlowRefetch", [target]);
  await restore();
  writeIds(ids.filter((id) => id !== target));
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  await expectRowCount(total - 1);
});

test("Xóa khi tải lại danh sách lỗi 500: popup đóng, không lặp request, Làm mới tải lại đúng", async () => {
  const ids = readIds();
  const target = ids[0];
  const { total } = await backendTotal();
  const restore = await routeList("fail");
  const result = await deleteViaUi("deleteFailedRefetch", [target]);
  writeIds(ids.filter((id) => id !== target));
  expect(result.closedMs).not.toBeNull();
  expect(result.closedMs!).toBeLessThan(CLOSE_BUDGET_MS);
  expect(result.unresponsivePings).toBe(0);
  // Không vòng lặp: số GET danh sách trong ~5 giây sau đó có giới hạn (tải lại + retry mặc định).
  expect(result.listGets).toBeLessThanOrEqual(8);
  await restore();
  await refreshPlan();
  await expectRowCount(total - 1);
});

test("Làm mới khi danh sách lỗi: giữ danh sách cũ, không lặp request, có cảnh báo, Tải lại đúng", async () => {
  const { total } = await backendTotal();
  const restore = await routeList("fail");
  const netStart = net.length;
  await refreshPlan();
  const warning = page.getByText(
    "Chưa tải được đầy đủ dữ liệu, lịch đang hiển thị có thể thiếu hoặc cũ."
  );
  await expect(warning).toBeVisible({ timeout: 20_000 });
  await expectRowCount(total);
  await page.waitForTimeout(5_000);
  const listGets = net
    .slice(netStart)
    .filter((item) => item.method === "GET" && item.path === LIST_PATH).length;
  record("refreshFailure", { listGets });
  // Mỗi danh sách (của kế hoạch, của kế hoạch khác): lượt tải lại + 1 lần retry mặc định.
  expect(listGets).toBeLessThanOrEqual(8);
  await restore();
  await page.getByRole("button", { name: "Tải lại" }).click();
  await expect(warning).toHaveCount(0, { timeout: 20_000 });
  await expectRowCount(total);
});
