import type { TicketPriceContent, UpdateTicketPriceContentDto } from "@shared/types";
import dayjs from "dayjs";
import { toContentHtml } from "../contentHtml";
import { escapeHtml } from "../news.utils";
import { NEWS_CONTENT_CSS } from "../newsContentCss";
import { WEBSITE_FONT_FACE_CSS, WEBSITE_FONT_FAMILY } from "../websiteFont";
import { WEBSITE_PREFLIGHT_CSS } from "../websitePreflight";

/** Ngày áp dụng: backend nhận/trả `YYYY-MM-DD` (không giờ, không múi giờ), giao diện hiện `DD/MM/YYYY`. */
export const TICKET_PRICE_DATE_FORMAT = "YYYY-MM-DD";
export const TICKET_PRICE_DISPLAY_DATE_FORMAT = "DD/MM/YYYY";

export const TICKET_PRICE_NOTICE =
  "Nội dung chỉ dùng để công bố thông tin, không ảnh hưởng đến giá vé thực tế khi bán vé.";

/** `2027-01-01` → `01/01/2027` (chuỗi → chuỗi, không qua múi giờ). */
export const formatTicketPriceDate = (value: string | null | undefined) => {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})$/.exec(value) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : "—";
};

/** `YYYY-MM-DD` → ngày cho DatePicker (nửa đêm giờ máy; chỉ dùng phần ngày khi lưu lại). */
export const parseTicketPriceDate = (value: string | null | undefined) =>
  value && /^\d{4}-\d{2}-\d{2}$/.test(value) ? dayjs(value) : null;

/* ---------- Xem trước như trang /ticket-price của website ---------- */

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

/**
 * Trang xem trước (iframe `sandbox=""`, không chạy script) giống trang /ticket-price của website: nội dung hiển thị như
 * mọi trang nội dung khác (`toContentHtml` + `.news-content`).
 */
export const toTicketPricePreviewDocument = (title: string, effectiveDate: string, html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><base target="_blank"><style>${WEBSITE_FONT_FACE_CSS}${WEBSITE_PREFLIGHT_CSS}${TICKET_PRICE_PAGE_CSS}${NEWS_CONTENT_CSS}</style></head><body><div class="page"><div class="page-header"><h1 class="page-title">${escapeHtml(title)}</h1>${
    effectiveDate
      ? `<p>(Áp dụng từ ngày ${escapeHtml(formatTicketPriceDate(effectiveDate))})</p>`
      : ""
  }</div><div class="news-content">${toContentHtml(html)}</div></div></body></html>`;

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
