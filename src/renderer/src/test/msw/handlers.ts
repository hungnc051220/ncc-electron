import { http, HttpResponse } from "msw";

export const handlers = [
  http.get("*/__test__/health", () => {
    return HttpResponse.json({ ok: true });
  }),
  // Mặc định: backend cũ chưa có `GET /api/pos/pricing/rules/current` (404 → FE ẩn chức năng mới). Test cần backend V3.2
  // tự `server.use(...)` handler trả năng lực `{ ruleVersion, schema, ready, enforcedPolicies }`.
  http.get("*/api/pos/pricing/rules/current", () => new HttpResponse(null, { status: 404 })),
  // Mặc định: backend chưa có bảng giá theo ngày hiệu lực (404 → màn Danh sách giá vé giữ như cũ, chỉ Bảng giá hiện
  // hành). Test bảng giá phiên bản tự `server.use(...)` handler `GET /api/pos/pricing-versions`.
  http.get("*/api/pos/pricing-versions", () => new HttpResponse(null, { status: 404 })),
  // Mặc định: backend cũ chưa có VNPay SmartPOS (404 → Electron khóa radio SmartPOS, ẩn mục Cài đặt). Test
  // SmartPOS tự `server.use(...)` handler `pos-config` / `terminals` / `orders/:id/status`.
  http.get("*/api/pos/vnpay/spos/pos-config", () => new HttpResponse(null, { status: 404 })),
  http.get("*/api/pos/vnpay/spos/terminals", () => new HttpResponse(null, { status: 404 })),
  http.get(
    "*/api/pos/vnpay/spos/orders/:orderId/status",
    () => new HttpResponse(null, { status: 404 })
  )
];
