/**
 * Nhận diện giá trị là ảnh trong Lịch sử hoạt động, áp dụng cho mọi loại dữ liệu:
 * - một URL ảnh: `https://.../seat.png`, `data:image/png;base64,...`
 * - nhiều URL cách nhau bởi dấu phẩy/khoảng trắng
 * - JSON mảng URL hoặc mảng object có `url`/`imageUrl` (vd ảnh lô voucher giấy `[{ url, fileName }]`)
 * Trả về [] khi giá trị không phải (toàn bộ) là ảnh, để hiển thị chữ như cũ.
 */
const IMAGE_EXTENSION_PATTERN = /\.(png|jpe?g|gif|webp|svg|bmp|avif|ico)$/i;

export const isAuditImageUrl = (value: string) => {
  const candidate = value.trim();
  if (/^data:image\//i.test(candidate)) return true;
  if (!/^https?:\/\//i.test(candidate)) return false;

  try {
    return IMAGE_EXTENSION_PATTERN.test(new URL(candidate).pathname);
  } catch {
    return false;
  }
};

const collectUrls = (value: unknown): string[] => {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(collectUrls);
  if (value && typeof value === "object") {
    const record = value as Record<string, unknown>;
    const url = record.url ?? record.imageUrl ?? record.src;
    return typeof url === "string" ? [url] : [];
  }
  return [];
};

export const extractAuditImageUrls = (text: string | null | undefined): string[] => {
  const trimmed = text?.trim();
  if (!trimmed) return [];

  let candidates: string[];
  if (trimmed.startsWith("[") || trimmed.startsWith("{")) {
    try {
      candidates = collectUrls(JSON.parse(trimmed));
    } catch {
      return [];
    }
  } else if (/^data:image\//i.test(trimmed)) {
    candidates = [trimmed];
  } else {
    candidates = trimmed.split(/[\s,]+/);
  }

  const urls = candidates.map((url) => url.trim()).filter(Boolean);
  return urls.length > 0 && urls.every(isAuditImageUrl) ? urls : [];
};
