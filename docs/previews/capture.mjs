// Chụp từng trạng thái của vnpay-smartpos-preview.html vào docs/previews/screenshots/<nn>-<state>.png (1366x768)
// và docs/previews/screenshots/1024/<nn>-<state>.png (1024x768, màn POS nhỏ nhất).
// Chạy từ gốc repo Electron: node docs/previews/capture.mjs [--w=1366|--w=1024] [--channel=msedge]
// (mặc định: cả hai khung). Dùng playwright có sẵn trong node_modules (không thêm dependency). Thiếu Chromium của
// Playwright: `npx playwright install chromium`, hoặc dùng Edge cài sẵn trên Windows với --channel=msedge.
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const htmlUrl = pathToFileURL(join(here, "vnpay-smartpos-preview.html")).href;
const widthArg = process.argv.find((arg) => arg.startsWith("--w="));
const widths = widthArg ? [Number(widthArg.slice(4))] : [1366, 1024];
const channelArg = process.argv.find((arg) => arg.startsWith("--channel="));

const browser = await chromium.launch(channelArg ? { channel: channelArg.slice(10) } : {});
for (const width of widths) {
  const outDir =
    width === 1366 ? join(here, "screenshots") : join(here, "screenshots", String(width));
  mkdirSync(outDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width, height: 768 }, locale: "vi-VN" });
  await page.goto(`${htmlUrl}?bare=1&w=${width}`);
  const states = await page.evaluate(() => window.PREVIEW_STATES);
  for (const [index, state] of states.entries()) {
    await page.goto(`${htmlUrl}?state=${state}&bare=1&w=${width}`);
    await page.evaluate(() => document.fonts.ready);
    const file = join(outDir, `${String(index + 1).padStart(2, "0")}-${state}.png`);
    await page.screenshot({ path: file, animations: "disabled" });
    console.log(file);
  }
  await page.close();
}
await browser.close();
