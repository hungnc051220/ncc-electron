import type { TicketPriceContent, UpdateTicketPriceContentDto } from "@shared/types";
import dayjs from "dayjs";
import { escapeHtml } from "../news.utils";
import { WEBSITE_FONT_FACE_CSS, WEBSITE_FONT_FAMILY } from "../websiteFont";
import { WEBSITE_PREFLIGHT_CSS } from "../websitePreflight";

/** Ngày áp dụng: backend nhận/trả `YYYY-MM-DD` (không giờ, không múi giờ), giao diện hiện `DD/MM/YYYY`. */
export const TICKET_PRICE_DATE_FORMAT = "YYYY-MM-DD";
export const TICKET_PRICE_DISPLAY_DATE_FORMAT = "DD/MM/YYYY";

export const TICKET_PRICE_NOTICE =
  "Nội dung chỉ dùng để công bố thông tin, không ảnh hưởng đến giá vé thực tế khi bán vé.";

/** Trang Giá vé bỏ style inline trừ căn lề, màu và bố cục ảnh: báo cho người soạn biết định dạng nào không lên website. */
export const TICKET_PRICE_STYLE_HINT =
  "Trang Giá vé trên website giữ căn lề, màu chữ, màu nền chữ và kích thước, căn lề của ảnh; chữ màu quá tối hiện thành chữ trắng trên nền tối. Cỡ chữ, giãn dòng, thụt lề và độ rộng cột không hiển thị. Bảng luôn có viền. Xem trước hiển thị đúng như website.";

/** `2027-01-01` → `01/01/2027` (chuỗi → chuỗi, không qua múi giờ). */
export const formatTicketPriceDate = (value: string | null | undefined) => {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
};

/** `YYYY-MM-DD` → ngày cho DatePicker (nửa đêm giờ máy; chỉ dùng phần ngày khi lưu lại). */
export const parseTicketPriceDate = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayjs(value) : null;

/* ---------- HTML như trang /ticket-price của website ---------- */

/**
 * GIỮ ĐỒNG BỘ với `app/(root)/ticket-price/ticket-price-content.ts` của repo ncc-cinema-website: trang Giá vé bỏ style
 * inline, chỉ giữ căn lề, màu chữ/nền chữ (chỉnh cho nền tối: chữ quá tối bỏ màu, highlight sáng không có màu chữ thì
 * tô chữ tối) và bố cục ảnh trên `<img>` / khung ảnh có chú thích (`data-ncc-figure`).
 */
const TAG = /<([a-zA-Z][\w-]*)(\s[^>]*)?>/g;
const STYLE_ATTRIBUTE = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i;
const IMAGE_BOX_ATTRIBUTE = /\sdata-ncc-figure(?:[\s=/]|$)/i;

type Rgb = [number, number, number];
type Declaration = [property: string, value: string];
type StyleRules = Record<string, (value: string) => boolean>;

/* ---------- Màu ---------- */

/** Nền và chữ của trang Giá vé (`page.tsx`: nền #10141b, chữ trắng). */
const PAGE_BACKGROUND: Rgb = [16, 20, 27];
const PAGE_TEXT: Rgb = [255, 255, 255];
const DARK_TEXT = "rgb(16, 20, 27)";
/** Tỷ lệ tương phản tối thiểu để còn đọc được (WCAG; 1 = không phân biệt, 21 = đen/trắng). */
const MIN_CONTRAST = 2;

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_COLOR =
  /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*(\d*\.?\d+%?)\s*)?\)$/;
const NAMED_COLOR = /^[a-z]{3,20}$/;

const NAMED_RGB: Record<string, Rgb> = {
  black: [0, 0, 0],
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

const isColor = (value: string) =>
  HEX_COLOR.test(value) || RGB_COLOR.test(value) || NAMED_COLOR.test(value);

const parseAlpha = (value: string | undefined) => {
  if (!value) return 1;
  return value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
};

/** Màu đặc (bỏ qua màu gần trong suốt); `null` nếu không xác định được (tên màu lạ, `inherit`…). */
const opaqueRgb = (value: string): Rgb | null => {
  if (value === "transparent") return null;
  if (Object.prototype.hasOwnProperty.call(NAMED_RGB, value)) return NAMED_RGB[value];
  const hex = HEX_COLOR.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? hex.replace(/./g, (digit) => digit + digit) : hex;
    const alpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    if (alpha < 0.5) return null;
    return [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as Rgb;
  }
  const rgb = RGB_COLOR.exec(value);
  if (!rgb || parseAlpha(rgb[4]) < 0.5) return null;
  return [rgb[1], rgb[2], rgb[3]].map((part) => Math.min(255, Number(part))) as Rgb;
};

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

/** Chữ màu quá tối trên nền tối thì bỏ màu; nền sáng mà chữ không có màu riêng thì tô chữ tối. */
const readableOnPage = (declarations: Declaration[]): Declaration[] => {
  const background = declarations.find(([property]) => property === "background-color");
  const backgroundRgb = background ? opaqueRgb(background[1]) : null;
  const behindText = backgroundRgb ?? PAGE_BACKGROUND;
  const kept = declarations.filter(([property, value]) => {
    if (property !== "color") return true;
    const rgb = opaqueRgb(value);
    return !rgb || contrast(rgb, behindText) >= MIN_CONTRAST;
  });
  const hasColor = kept.some(([property]) => property === "color");
  if (!hasColor && backgroundRgb && contrast(PAGE_TEXT, backgroundRgb) < MIN_CONTRAST) {
    kept.push(["color", DARK_TEXT]);
  }
  return kept;
};

/* ---------- Khai báo được giữ ---------- */

const LENGTH = /^(?:0|auto|\d+(?:\.\d+)?(?:px|%|em|rem))$/;
const isLength = (value: string) => LENGTH.test(value);

/** Khai báo được giữ, theo thuộc tính CSS: giá trị không khớp thì bỏ. */
const TEXT_RULES: StyleRules = {
  "text-align": (value) => ["left", "right", "center", "justify"].includes(value),
  color: isColor,
  "background-color": isColor
};

const IMAGE_RULES: StyleRules = {
  ...TEXT_RULES,
  display: (value) => value === "block" || value === "inline-block",
  float: (value) => ["left", "right", "none"].includes(value),
  width: (value) => /^\d+(?:\.\d+)?(?:px|%)$/.test(value),
  "max-width": (value) => value === "100%",
  height: (value) => value === "auto",
  margin: (value) => {
    const parts = value.split(/\s+/);
    return parts.length <= 4 && parts.every(isLength);
  },
  "margin-top": isLength,
  "margin-right": isLength,
  "margin-bottom": isLength,
  "margin-left": isLength
};

const isAllowed = (rules: StyleRules, property: string, value: string) =>
  Object.prototype.hasOwnProperty.call(rules, property) && rules[property](value);

const parseDeclaration = (declaration: string): Declaration | null => {
  const separator = declaration.indexOf(":");
  if (separator < 0) return null;
  const property = declaration.slice(0, separator).trim().toLowerCase();
  const value = declaration
    .slice(separator + 1)
    .replace(/!important\s*$/i, "")
    .trim()
    .toLowerCase();
  return [property, value];
};

/** Các khai báo được giữ của một thuộc tính style, dạng `a: b; c: d` (chuỗi rỗng nếu không còn gì). */
const keptDeclarations = (style: string, rules: StyleRules): string => {
  const allowed = style
    .split(";")
    .map(parseDeclaration)
    .filter(
      (declaration): declaration is Declaration =>
        !!declaration && isAllowed(rules, declaration[0], declaration[1])
    );
  return readableOnPage(allowed)
    .map(([property, value]) => `${property}: ${value}`)
    .join("; ");
};

/** Bỏ style inline, trừ căn lề, màu chữ/nền chữ (mọi thẻ) và bố cục ảnh (`<img>`, khung ảnh có chú thích). */
export const toTicketPriceHtml = (html: string): string =>
  html.replace(TAG, (tag, name: string, attributes?: string) => {
    if (!attributes) return tag;
    const match = STYLE_ATTRIBUTE.exec(attributes);
    if (!match) return tag;
    const isImage = name.toLowerCase() === "img" || IMAGE_BOX_ATTRIBUTE.test(attributes);
    const kept = keptDeclarations(match[2] ?? match[3] ?? "", isImage ? IMAGE_RULES : TEXT_RULES);
    const replaced = attributes.replace(STYLE_ATTRIBUTE, () => (kept ? ` style="${kept}"` : ""));
    return `<${name}${replaced}>`;
  });

/**
 * GIỮ ĐỒNG BỘ với `app/ticket-price-content.css` của repo ncc-cinema-website (nội dung trang Giá vé). Sửa một bên thì
 * sửa cả bên kia.
 */
export const TICKET_PRICE_CONTENT_CSS = `
.ticket-price-content{line-height:1.5;overflow-wrap:break-word}
.ticket-price-content ul,.ticket-price-content ol{padding-left:1.5em}
.ticket-price-content ul{list-style:disc}
.ticket-price-content ol{list-style:decimal}
.ticket-price-content a{text-decoration:underline;text-underline-offset:2px}
.ticket-price-content img{margin:0 auto}
.ticket-price-content::after{content:"";display:table;clear:both}
.ticket-price-content [data-ncc-caption]{display:block;margin-top:6px;font-size:.875em;font-style:italic;text-align:center;opacity:.85}
.ticket-price-content hr{margin:.75em 0}
.ticket-price-content table{display:block;width:max-content;max-width:100%;margin:.75em auto;overflow-x:auto}
.ticket-price-content th,.ticket-price-content td{border:1px solid hsl(217.2 32.6% 40%);padding:.5em .75em;vertical-align:middle}
.ticket-price-content th{font-weight:700}
.ticket-price-content th>p,.ticket-price-content td>p{margin:0}
.ticket-price-content .ql-align-center{text-align:center}
.ticket-price-content .ql-align-right{text-align:right}
.ticket-price-content .ql-align-justify{text-align:justify}
`;

/**
 * Khung trang Giá vé của website (`app/(root)/ticket-price/page.tsx`): nền tối, chữ trắng, Montserrat, vùng nội dung
 * 1440px canh giữa; tiêu đề `text-2xl font-bold` canh giữa, dưới là "(Áp dụng từ ngày …)", cách nội dung 16px.
 */
const TICKET_PRICE_PAGE_CSS = `
body{background:#10141b;color:#fff;font-family:${WEBSITE_FONT_FAMILY}}
.page{max-width:1440px;margin:0 auto;padding:24px 16px 40px}
.page-header{display:flex;flex-direction:column;align-items:center;justify-content:center;margin-bottom:16px}
.page-title{font-size:24px;line-height:32px;font-weight:700}
@media (min-width:1280px){.page{padding:40px 0 80px}}
`;

/** Trang xem trước (iframe `sandbox=""`, không chạy script) giống trang /ticket-price của website. */
export const toTicketPricePreviewDocument = (title: string, effectiveDate: string, html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${WEBSITE_FONT_FACE_CSS}${WEBSITE_PREFLIGHT_CSS}${TICKET_PRICE_PAGE_CSS}${TICKET_PRICE_CONTENT_CSS}</style></head><body><div class="page"><div class="page-header"><h1 class="page-title">${escapeHtml(title)}</h1>${
    effectiveDate
      ? `<p>(Áp dụng từ ngày ${escapeHtml(formatTicketPriceDate(effectiveDate))})</p>`
      : ""
  }</div><div class="ticket-price-content">${toTicketPriceHtml(html)}</div></div></body></html>`;

/* ---------- Lưu ---------- */

export interface TicketPriceFormValues {
  title: string;
  effectiveDate: dayjs.Dayjs | null;
}

/** Chỉ gửi trường đã đổi; nội dung chỉ gửi khi người dùng đã sửa trong trình soạn (giữ nguyên HTML cũ). */
export const toUpdateTicketPriceDto = (
  initial: TicketPriceContent,
  values: TicketPriceFormValues,
  body: string | undefined
): UpdateTicketPriceContentDto => {
  const dto: UpdateTicketPriceContentDto = { revision: initial.revision };
  const title = values.title.trim();
  if (title !== initial.title) dto.title = title;
  const day = values.effectiveDate?.format(TICKET_PRICE_DATE_FORMAT);
  if (day && day !== initial.effectiveDate) dto.effectiveDate = day;
  if (body !== undefined && body !== initial.body) dto.body = body;
  return dto;
};

export const hasTicketPriceChanges = (dto: UpdateTicketPriceContentDto) =>
  Object.keys(dto).length > 1;
