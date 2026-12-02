export type EndpointPresetKey = "develop" | "production";
export type EndpointMode = EndpointPresetKey | "custom";

export const ENDPOINT_PRESETS: { key: EndpointPresetKey; label: string; url: string }[] = [
  { key: "develop", label: "Develop", url: "https://testapiv3.chieuphimquocgia.com.vn" },
  { key: "production", label: "Production", url: "https://apiv3-beta.chieuphimquocgia.com.vn" }
];

const normalizeUrl = (url: string) => url.trim().replace(/\/+$/, "").toLowerCase();

export const getEndpointMode = (apiBaseUrl?: string): EndpointMode => {
  if (!apiBaseUrl) return "custom";
  const normalized = normalizeUrl(apiBaseUrl);
  return (
    ENDPOINT_PRESETS.find((preset) => normalizeUrl(preset.url) === normalized)?.key ?? "custom"
  );
};
