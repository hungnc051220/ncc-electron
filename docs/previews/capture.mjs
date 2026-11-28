// Chụp từng trạng thái của vnpay-smartpos-preview.html ở 1366x768 vào docs/previews/screenshots/<nn>-<state>.png.
// Chạy từ gốc repo Electron: node docs/previews/capture.mjs
// Dùng playwright có sẵn trong node_modules (không thêm dependency). Thiếu Chromium: npx playwright install chromium
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const htmlUrl = pathToFileURL(join(here, "vnpay-smartpos-preview.html")).href;
const outDir = join(here, "screenshots");
mkdirSync(outDir, { recursive: true });

const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1366, height: 768 }, locale: "vi-VN" });

await page.goto(`${htmlUrl}?bare=1`);
const states = await page.evaluate(() => window.PREVIEW_STATES);

for (const [index, state] of states.entries()) {
  await page.goto(`${htmlUrl}?state=${state}&bare=1`);
  await page.evaluate(() => document.fonts.ready);
  const file = join(outDir, `${String(index + 1).padStart(2, "0")}-${state}.png`);
  await page.screenshot({ path: file, animations: "disabled" });
  console.log(file);
}

await browser.close();
