// Preview độc lập của màn "Lập kế hoạch chiếu phim": dùng theme/component thật của repo, KHÔNG gọi API thật.
// `@renderer/api/client` và socket được thay bằng bản giả trong bộ nhớ, nên không có request nào rời máy.
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { resolve } from "path";
import { defineConfig, type Plugin } from "vite";

const repo = resolve(__dirname, "../../../..");

/** Gộp JS/CSS vào một file HTML duy nhất để mở trực tiếp bằng trình duyệt (file://), không cần server. */
const singleFile = (): Plugin => ({
  name: "preview-single-file",
  enforce: "post",
  generateBundle(_, bundle) {
    const html = Object.values(bundle).find((item) => item.fileName.endsWith(".html"));
    if (!html || html.type !== "asset") return;
    let source = String(html.source);
    for (const item of Object.values(bundle)) {
      if (item.type === "chunk") {
        const code = item.code.replace(/<\/script/g, "<\\/script");
        source = source.replace(/<script type="module"[^>]*><\/script>/, "");
        source = source.replace("</body>", () => `<script>${code}</script></body>`);
        delete bundle[item.fileName];
      } else if (item.fileName.endsWith(".css")) {
        const css = String(item.source);
        source = source.replace(/<link rel="stylesheet"[^>]*>/, () => `<style>${css}</style>`);
        delete bundle[item.fileName];
      }
    }
    html.source = source;
  }
});

export default defineConfig({
  root: __dirname,
  plugins: [react(), tailwindcss(), singleFile()],
  resolve: {
    alias: [
      { find: "@renderer/api/client", replacement: resolve(__dirname, "src/mock/client.ts") },
      { find: "@renderer/socket/socket", replacement: resolve(__dirname, "src/mock/socket.ts") },
      { find: "@renderer", replacement: resolve(repo, "src/renderer/src") },
      { find: "@shared", replacement: resolve(repo, "src/shared") }
    ]
  },
  build: {
    outDir: "dist",
    assetsInlineLimit: 100_000_000,
    cssCodeSplit: false,
    chunkSizeWarningLimit: 20_000,
    rollupOptions: { output: { format: "iife", inlineDynamicImports: true } }
  },
  server: { port: 4185, strictPort: true, fs: { allow: [repo] } }
});
