/**
 * HTML nội dung trong trang Xem trước (bài viết của mọi tab và tab Giá vé), giống hệt website: mọi trang nội dung của
 * website hiển thị qua `toContentHtml` + lớp `.news-content` (`NEWS_CONTENT_CSS`).
 *
 * Giữ nguyên style inline, chỉ chỉnh màu cho dễ đọc trên nền tối của website (#10141b):
 * - chữ có tương phản < 2 với nền phía sau (đen, xanh đen… soạn trên nền trắng) bỏ màu → hiện chữ trắng;
 * - nền sáng (highlight vàng…) mà chữ không có màu riêng thì tô chữ tối để đọc được.
 * Màu không tính được (`var(--…)`, tên màu lạ) giữ nguyên.
 *
 * GIỮ ĐỒNG BỘ với `lib/content-html.ts` của repo ncc-cinema-website — hai nơi phải ra cùng một HTML (test dùng chung
 * đầu vào và kết quả: `contentHtml.test.ts` ↔ `lib/content-html.test.ts`).
 */
const TAG = /<([a-zA-Z][\w-]*)(\s[^>]*)?>/g;
const STYLE_ATTRIBUTE = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i;

type Rgb = [number, number, number];

/** Nền và chữ của các trang nội dung website (Tailwind: nền #10141b, chữ trắng). */
const PAGE_BACKGROUND: Rgb = [16, 20, 27];
const PAGE_TEXT: Rgb = [255, 255, 255];
const DARK_TEXT = "rgb(16, 20, 27)";
/** Tỷ lệ tương phản tối thiểu để còn đọc được (WCAG; 1 = không phân biệt, 21 = đen/trắng). */
const MIN_CONTRAST = 2;

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_COLOR =
  /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*(\d*\.?\d+%?)\s*)?\)$/;

const NAMED_RGB: Record<string, Rgb> = {
  black: [0, 0, 0],
  windowtext: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
  green: [0, 128, 0],
  lime: [0, 255, 0],
  blue: [0, 0, 255],
  navy: [0, 0, 128],
  maroon: [128, 0, 0],
  purple: [128, 0, 128],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  silver: [192, 192, 192]
};

interface Color {
  rgb: Rgb;
  alpha: number;
}

const parseAlpha = (value: string | undefined) => {
  if (!value) return 1;
  const alpha = value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
  return Math.min(1, Math.max(0, alpha));
};

/** Màu CSS → RGB + độ đục; `null` nếu không tính được (`inherit`, `var(--…)`, tên màu lạ). */
const parseColor = (raw: string): Color | null => {
  const value = raw
    .replace(/!important\s*$/i, "")
    .trim()
    .toLowerCase();
  if (value === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  if (Object.prototype.hasOwnProperty.call(NAMED_RGB, value))
    return { rgb: NAMED_RGB[value], alpha: 1 };
  const hex = HEX_COLOR.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? hex.replace(/./g, (digit) => digit + digit) : hex;
    const rgb = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as Rgb;
    const alpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return { rgb, alpha };
  }
  const match = RGB_COLOR.exec(value);
  if (!match) return null;
  const rgb = [match[1], match[2], match[3]].map((part) => Math.min(255, Number(part))) as Rgb;
  return { rgb, alpha: parseAlpha(match[4]) };
};

/** Màu bán trong suốt phủ lên nền phía sau. */
const over = (color: Color, behind: Rgb): Rgb =>
  color.rgb.map((channel, index) =>
    Math.round(channel * color.alpha + behind[index] * (1 - color.alpha))
  ) as Rgb;

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (first: Rgb, second: Rgb) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

const propertyOf = (declaration: string) =>
  declaration.slice(0, declaration.indexOf(":")).trim().toLowerCase();

const valueOf = (declaration: string) => declaration.slice(declaration.indexOf(":") + 1);

const lastValue = (declarations: string[], property: string) =>
  declarations
    .filter((item) => propertyOf(item) === property)
    .map(valueOf)
    .pop();

/** Các khai báo của một thuộc tính style sau khi chỉnh màu; `null` nếu không cần đổi gì. */
const readableDeclarations = (style: string): string[] | null => {
  const declarations = style
    .split(";")
    .map((item) => item.trim())
    .filter((item) => item.includes(":"));
  const background = lastValue(declarations, "background-color");
  const backgroundColor = background ? parseColor(background) : null;
  const behindText = backgroundColor ? over(backgroundColor, PAGE_BACKGROUND) : PAGE_BACKGROUND;
  const text = lastValue(declarations, "color");
  const textColor = text ? parseColor(text) : null;
  const unreadableText =
    !!textColor && contrast(over(textColor, behindText), behindText) < MIN_CONTRAST;
  const kept = unreadableText
    ? declarations.filter((item) => propertyOf(item) !== "color")
    : declarations;
  const hasText = kept.some((item) => propertyOf(item) === "color");
  const lightBackground = !!backgroundColor && contrast(PAGE_TEXT, behindText) < MIN_CONTRAST;
  if (!hasText && lightBackground) return [...kept, `color: ${DARK_TEXT}`];
  return unreadableText ? kept : null;
};

/** Chỉnh màu chữ/nền chữ cho dễ đọc trên nền tối; thẻ không cần đổi giữ nguyên từng ký tự. */
export const toContentHtml = (html: string | null | undefined): string =>
  (html ?? "").replace(TAG, (tag, name: string, attributes?: string) => {
    const match = attributes ? STYLE_ATTRIBUTE.exec(attributes) : null;
    if (!attributes || !match) return tag;
    const declarations = readableDeclarations(match[2] ?? match[3] ?? "");
    if (!declarations) return tag;
    const style = declarations.join("; ").replace(/"/g, "&quot;");
    const replaced = attributes.replace(STYLE_ATTRIBUTE, () => (style ? ` style="${style}"` : ""));
    return `<${name}${replaced}>`;
  });
