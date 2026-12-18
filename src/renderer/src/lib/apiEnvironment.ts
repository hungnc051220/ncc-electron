import { getEndpointMode } from "@renderer/features/settings/endpointPresets";

/** Môi trường backend mà ứng dụng đang kết nối. Khác với kênh phát hành của bản cài (`APP_RELEASE_CHANNEL`). */
export type ApiEnvironment = "develop" | "production" | "custom";

const NCC_DOMAIN = "chieuphimquocgia.com.vn";
/** Tên miền NCC bắt đầu bằng các tiền tố này là máy chủ thử nghiệm (vd. `testapiv3`). */
const NCC_TEST_HOST_PREFIX = /^(test|dev|uat|staging|sandbox)/;
/** Mạng LAN nội bộ tại rạp: backend Production cho máy quầy (`http://192.168.3.253:4000`). */
const CINEMA_LAN_PREFIXES = ["192.168.3."];

const parseHostname = (apiBaseUrl: string): string | null => {
  const raw = apiBaseUrl.trim();
  if (!raw) return null;

  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:\/\//i.test(raw) ? raw : `http://${raw}`);
    return url.hostname.toLowerCase().replace(/^\[|\]$/g, "");
  } catch {
    return null;
  }
};

const isLoopback = (host: string) =>
  host === "localhost" ||
  host.endsWith(".localhost") ||
  host === "::1" ||
  host === "0.0.0.0" ||
  /^127\.\d{1,3}\.\d{1,3}\.\d{1,3}$/.test(host);

const isNccHost = (host: string) => host === NCC_DOMAIN || host.endsWith(`.${NCC_DOMAIN}`);

/** Nhận diện môi trường từ Endpoint đang dùng (có hoặc không có port, HTTP hay HTTPS). */
export const resolveApiEnvironment = (apiBaseUrl?: string | null): ApiEnvironment => {
  if (!apiBaseUrl) return "custom";

  const presetMode = getEndpointMode(apiBaseUrl);
  if (presetMode !== "custom") return presetMode;

  const host = parseHostname(apiBaseUrl);
  if (!host) return "custom";
  if (isLoopback(host)) return "develop";
  if (CINEMA_LAN_PREFIXES.some((prefix) => host.startsWith(prefix))) return "production";
  if (isNccHost(host)) return NCC_TEST_HOST_PREFIX.test(host) ? "develop" : "production";

  return "custom";
};
