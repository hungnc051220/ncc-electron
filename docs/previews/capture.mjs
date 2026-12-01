// Chụp từng trạng thái của vnpay-smartpos-preview.html:
//   docs/previews/screenshots/<nn>-<state>.png            (sáng, 1366x768)
//   docs/previews/screenshots/1024/<nn>-<state>.png       (sáng, 1024x768, màn POS chuẩn)
//   docs/previews/screenshots/1024-dark/<nn>-<state>.png  (tối, 1024x768)
// Chạy từ gốc repo Electron: node docs/previews/capture.mjs [--w=1366|--w=1024] [--theme=light|dark] [--channel=msedge]
// (mặc định: ba bộ trên). Dùng playwright có sẵn trong node_modules (không thêm dependency). Thiếu Chromium của
// Playwright: `npx playwright install chromium`, hoặc dùng Edge cài sẵn trên Windows với --channel=msedge.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const htmlUrl = pathToFileURL(join(here, "vnpay-smartpos-preview.html")).href;
const args = Object.fromEntries(
  process.argv
    .filter((item) => item.startsWith("--") && item.includes("="))
    .map((item) => item.slice(2).split("="))
);
const widthArg = args.w;
const themeArg = args.theme;
const channelArg = args.channel;

const DEFAULT_RUNS = [
  { width: 1366, theme: "light" },
  { width: 1024, theme: "light" },
  { width: 1024, theme: "dark" }
];
const runs = DEFAULT_RUNS.filter(
  (run) => (!widthArg || run.width === Number(widthArg)) && (!themeArg || run.theme === themeArg)
);
if (widthArg && themeArg && runs.length === 0)
  runs.push({ width: Number(widthArg), theme: themeArg });

const browser = await chromium.launch(channelArg ? { channel: channelArg } : {});
for (const run of runs) {
  // 1366 sáng: screenshots/; 1024 sáng: screenshots/1024; tối: thêm hậu tố -dark.
  const folder = [run.width === 1366 ? "" : String(run.width), run.theme === "dark" ? "dark" : ""]
    .filter(Boolean)
    .join("-");
  const outDir = folder ? join(here, "screenshots", folder) : join(here, "screenshots");
  mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage({
    viewport: { width: run.width, height: 768 },
    locale: "vi-VN"
  });
  const query = `bare=1&w=${run.width}&theme=${run.theme}`;
  await page.goto(`${htmlUrl}?${query}`);
  const states = await page.evaluate(() => window.PREVIEW_STATES);
  for (const [index, state] of states.entries()) {
    await page.goto(`${htmlUrl}?state=${state}&${query}`);
    await page.evaluate(() => document.fonts.ready);
    const file = join(outDir, `${String(index + 1).padStart(2, "0")}-${state}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    console.log(file);
  }
  await page.close();
}
await browser.close();
