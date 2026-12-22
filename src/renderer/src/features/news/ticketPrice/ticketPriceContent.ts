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

/** Trang Giá vé bỏ style inline trừ căn lề: báo cho người soạn biết định dạng nào không lên website. */
export const TICKET_PRICE_STYLE_HINT =
  "Trang Giá vé trên website chỉ giữ căn lề của chữ; màu chữ, cỡ chữ, giãn dòng, thụt lề và độ rộng cột không hiển thị. Bảng luôn có viền. Xem trước hiển thị đúng như website.";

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
 * GIỮ ĐỒNG BỘ với `app/(root)/ticket-price/ticket-price-content.ts` của repo ncc-cinema-website: trang Giá vé bỏ mọi
 * style inline, chỉ giữ `text-align`.
 */
const STYLE_ATTRIBUTE = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi;
const TEXT_ALIGN =
  /(?:^|;)\s*text-align\s*:\s*(left|right|center|justify)\s*(?:!important\s*)?(?=;|$)/i;

export const toTicketPriceHtml = (html: string): string =>
  html.replace(
    STYLE_ATTRIBUTE,
    (_attribute, _quoted, doubleQuoted?: string, singleQuoted?: string) => {
      const match = TEXT_ALIGN.exec(doubleQuoted ?? singleQuoted ?? "");
      return match ? ` style="text-align: ${match[1].toLowerCase()}"` : "";
    }
  );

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
