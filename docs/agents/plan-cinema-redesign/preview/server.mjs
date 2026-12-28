// Backend giả qua HTTP để chạy app Electron thật và e2e của màn Lập kế hoạch chiếu phim mà không đụng backend DEV.
// Dùng chung dữ liệu và quy tắc với bản chạy thử (src/mock). Dữ liệu nằm trong bộ nhớ, tắt server là mất.
//   node docs/agents/plan-cinema-redesign/preview/server.mjs [cổng]
/* eslint-disable @typescript-eslint/explicit-function-return-type -- file .mjs không khai được kiểu trả về */
import { build } from "esbuild";
import { createServer } from "node:http";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const port = Number(process.argv[2] ?? 5199);

const bundle = await build({
  entryPoints: [resolve(here, "src/mock/client.ts")],
  bundle: true,
  write: false,
  format: "esm",
  // Bản trình duyệt của axios: adapter giả không dùng tới mạng nên không cần module của Node.
  platform: "browser"
});
const source = Buffer.from(bundle.outputFiles[0].contents).toString("base64");
const { api } = await import(`data:text/javascript;base64,${source}`);

const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
const expiresAt = Math.floor(Date.now() / 1000) + 86_400;
const token = `${encode({ alg: "none" })}.${encode({ sub: 1, user_id: 1, exp: expiresAt })}.x`;
/** Các API ngoài màn kế hoạch mà app gọi khi đăng nhập và dựng khung. */
const SHELL_ROUTES = {
  "POST /api/pos/staff/login": {
    access_token: token,
    refresh_token: token,
    user_id: 1,
    userId: 1,
    username: "demo"
  },
  "POST /api/pos/permissions/staff": { userId: 1, permissions: [], isFullAdmin: true }
};

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const body = Buffer.concat(chunks).toString();
  const send = (status, data) => {
    response.writeHead(status, {
      "Content-Type": "application/json",
      "Access-Control-Allow-Origin": request.headers.origin ?? "*",
      "Access-Control-Allow-Headers": request.headers["access-control-request-headers"] ?? "*",
      "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
      "Access-Control-Allow-Credentials": "true"
    });
    response.end(JSON.stringify(data));
  };
  if (request.method === "OPTIONS") return send(200, {});
  const { pathname } = new URL(request.url, "http://127.0.0.1");
  const shell = SHELL_ROUTES[`${request.method} ${pathname}`];
  if (shell) return send(201, shell);
  const result = await api
    .request({
      method: request.method,
      url: request.url,
      data: body || undefined
    })
    .catch((error) => error.response);
  const status = result?.status ?? 500;
  if (status >= 400) console.log(status, request.method, request.url, result?.data?.message);
  return send(status === 200 && request.method === "POST" ? 201 : status, result?.data ?? {});
}).listen(port, "127.0.0.1", () => console.log(`Backend giả: http://127.0.0.1:${port}`));
