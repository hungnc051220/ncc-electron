import { describe, expect, it } from "vitest";
import { resolveApiEnvironment } from "./apiEnvironment";

// Quy tắc nhãn môi trường (góc dưới bên phải, mọi bản cài): Develop = localhost, 127.x và endpoint DEV;
// Production = endpoint Production và LAN rạp 192.168.3.x (backend http://192.168.3.253:4000); còn lại = Tùy chỉnh.
describe("resolveApiEnvironment", () => {
  it.each([
    "https://testapiv3.chieuphimquocgia.com.vn",
    "https://testapiv3.chieuphimquocgia.com.vn/",
    "HTTPS://TESTAPIV3.CHIEUPHIMQUOCGIA.COM.VN",
    "http://localhost:4000",
    "localhost:4000",
    "http://127.0.0.1:4000",
    "http://[::1]:4000"
  ])("labels %s as Develop", (inputUrl) => {
    expect(resolveApiEnvironment(inputUrl)).toBe("develop");
  });

  it.each([
    "https://apiv3-beta.chieuphimquocgia.com.vn",
    "https://apiv3-beta.chieuphimquocgia.com.vn/",
    "https://apiv3.chieuphimquocgia.com.vn",
    "http://192.168.3.253:4000",
    "192.168.3.253:4000",
    "http://192.168.3.10"
  ])("labels %s as Production", (inputUrl) => {
    expect(resolveApiEnvironment(inputUrl)).toBe("production");
  });

  it.each([
    "https://crm-ncc-develop.anvui.vn",
    "http://192.168.30.5:4000",
    "http://192.168.1.20:4000",
    "http://10.0.0.5:4000",
    "not a url ::",
    "",
    undefined,
    null
  ])("labels %s as Tùy chỉnh", (inputUrl) => {
    expect(resolveApiEnvironment(inputUrl)).toBe("custom");
  });

  // Hành vi hiện tại (PR #34) với tên miền NCC chưa liệt kê: tiền tố test/dev/uat/staging/sandbox → Develop,
  // tên miền NCC khác → Production.
  it("classifies unlisted NCC subdomains by their prefix", () => {
    expect(resolveApiEnvironment("https://uatapi.chieuphimquocgia.com.vn")).toBe("develop");
    expect(resolveApiEnvironment("https://api.chieuphimquocgia.com.vn")).toBe("production");
  });
});
