import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorStatus,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import type {
  CreateNewsDto,
  NewsDetail,
  NewsLimits,
  NewsWebsiteStatus,
  PermissionAction,
  UpdateNewsDto
} from "@shared/types";
import axios from "axios";
import dayjs from "dayjs";

export const NEWS_PERMISSION_KEY = "news";

/* ---------- Quyền (key `news`) ---------- */

export interface NewsPermissions {
  /** Backend: đọc danh sách/chi tiết = `access` | `list` | `view`. */
  canRead: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  /** "Duyệt": công khai/ẩn bài viết. */
  canApprove: boolean;
}

/** Quyền lấy từ assignment thật của key `news`; thiếu key ⇒ không có quyền (fail-closed). */
export const resolveNewsPermissions = (
  can: (permissionKey: string, action: PermissionAction) => boolean
): NewsPermissions => ({
  canRead: (["access", "list", "view"] as const).some((action) => can(NEWS_PERMISSION_KEY, action)),
  canCreate: can(NEWS_PERMISSION_KEY, "create"),
  canUpdate: can(NEWS_PERMISSION_KEY, "update"),
  canApprove: can(NEWS_PERMISSION_KEY, "approve")
});

/* ---------- Trạng thái trên website ---------- */

export const WEBSITE_STATUS_LABEL: Record<NewsWebsiteStatus, string> = {
  VISIBLE: "Đang hiển thị",
  HIDDEN: "Đang ẩn",
  SCHEDULED: "Chờ đến ngày hiển thị",
  EXPIRED: "Hết hạn hiển thị",
  MISSING_DATES: "Thiếu ngày hiển thị",
  OTHER_LANGUAGE: "Khác ngôn ngữ",
  ALWAYS_SHOWN: "Luôn hiển thị",
  NOT_LISTED: "Không có danh sách"
};

export const WEBSITE_STATUS_COLOR: Record<NewsWebsiteStatus, string> = {
  VISIBLE: "success",
  HIDDEN: "default",
  SCHEDULED: "gold",
  EXPIRED: "volcano",
  MISSING_DATES: "orange",
  OTHER_LANGUAGE: "default",
  ALWAYS_SHOWN: "blue",
  NOT_LISTED: "default"
};

export const WEBSITE_STATUS_HINT: Record<NewsWebsiteStatus, string> = {
  VISIBLE: "Đã Công khai và trong khoảng ngày hiển thị: đang hiện trên website/app.",
  HIDDEN: "Chưa Công khai: không hiện trong danh sách của website/app.",
  SCHEDULED: "Đã Công khai, website/app sẽ tự hiện từ ngày bắt đầu (giờ Việt Nam).",
  EXPIRED: "Đã qua ngày kết thúc: website/app không còn hiện bài viết trong danh sách.",
  MISSING_DATES:
    "Đã Công khai nhưng thiếu ngày bắt đầu hoặc kết thúc: danh sách của website/app không hiện bài viết.",
  OTHER_LANGUAGE: "Bài viết không phải tiếng Việt: danh sách của website/app không hiện.",
  ALWAYS_SHOWN:
    "Trang nội dung của website (Giới thiệu, Hỏi đáp, Chính sách, U22) hiện bài viết bất kể Công khai và ngày hiển thị.",
  NOT_LISTED:
    "Nhóm này không có danh sách công khai; bài viết chỉ mở được bằng đường dẫn trực tiếp."
};

/** Câu cảnh báo khi Ẩn bài mà website vẫn hiện (nhóm nội dung / không có danh sách). */
export const HIDE_NOT_EFFECTIVE_WARNING =
  "Ẩn bài viết thuộc nhóm này KHÔNG gỡ bài khỏi website: trang nội dung vẫn hiện bài viết và đường dẫn trực tiếp vẫn mở được. Hành vi hiển thị hiện tại được giữ nguyên.";

/* ---------- Ngày giờ (giờ Việt Nam, không múi giờ) ---------- */

export const NEWS_DATE_FORMAT = "YYYY-MM-DDTHH:mm:ss";
export const DISPLAY_DATE_TIME_FORMAT = "HH:mm DD/MM/YYYY";

/** `2026-12-10T09:30:00` → `09:30 10/12/2026`; chỉ đổi chuỗi, không đổi múi giờ. */
export const formatNewsDateTime = (value: string | null | undefined) => {
  const match = value ? /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value) : null;
  return match ? `${match[4]}:${match[5]} ${match[3]}/${match[2]}/${match[1]}` : "—";
};

export const parseNewsDate = (value: string | null | undefined) =>
  value ? dayjs(value.slice(0, 19)) : null;

export const toNewsDate = (value: dayjs.Dayjs | null | undefined) =>
  value ? value.format(NEWS_DATE_FORMAT) : null;

/* ---------- Ảnh ---------- */

export const NEWS_IMAGE_MIME_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif"
] as const;
export const NEWS_IMAGE_DEFAULT_MAX_BYTES = 5 * 1024 * 1024;
export const NEWS_IMAGE_ACCEPT = NEWS_IMAGE_MIME_TYPES.join(",");

/** Lỗi của ảnh vừa chọn, `null` = được tải lên (backend kiểm tra lại theo nội dung file). */
export const validateNewsImageFile = (
  file: Pick<File, "type" | "size">,
  maxBytes = NEWS_IMAGE_DEFAULT_MAX_BYTES
): string | null => {
  if (!(NEWS_IMAGE_MIME_TYPES as readonly string[]).includes(file.type))
    return "Ảnh phải là JPG, PNG, WebP hoặc GIF";
  if (file.size > maxBytes)
    return `Ảnh phải nhỏ hơn hoặc bằng ${Math.round(maxBytes / 1024 / 1024)} MB`;
  return null;
};

/* ---------- HTML bài cũ ---------- */

/** Nội dung lớn hơn mức này mở ở chế độ HTML (trình soạn trực quan rất chậm với ảnh base64 nhúng). */
export const VISUAL_EDITOR_MAX_CHARS = 1_000_000;

/** Thẻ và thuộc tính mà trình soạn trực quan (Quill 2) giữ nguyên khi lưu. */
const QUILL_TAGS = new Set([
  "P",
  "BR",
  "STRONG",
  "B",
  "EM",
  "I",
  "U",
  "S",
  "A",
  "IMG",
  "H1",
  "H2",
  "H3",
  "H4",
  "H5",
  "H6",
  "OL",
  "UL",
  "LI",
  "BLOCKQUOTE",
  "PRE",
  "SPAN",
  "SUB",
  "SUP",
  "CODE"
]);

const QUILL_ATTRIBUTES: Record<string, string[]> = {
  A: ["href", "target", "rel"],
  IMG: ["src", "alt", "width", "height"],
  LI: ["data-list"],
  PRE: ["data-language", "spellcheck"]
};

const isQuillClass = (value: string) =>
  value
    .split(/\s+/)
    .filter(Boolean)
    .every((name) => name.startsWith("ql-"));

/** Kiểu inline mà trình soạn tạo ra (màu chữ, màu nền, căn lề): giữ nguyên khi mở lại. */
const isQuillStyle = (value: string) =>
  value
    .split(";")
    .map((declaration) => declaration.trim())
    .filter(Boolean)
    .every((declaration) => {
      const [property, ...rest] = declaration.split(":");
      const name = property.trim().toLowerCase();
      const styleValue = rest.join(":").trim().toLowerCase();
      if (name === "color" || name === "background-color") return true;
      return name === "text-align" && ["center", "right", "justify"].includes(styleValue);
    });

/**
 * Lý do bài viết nên mở ở chế độ HTML: nội dung có định dạng mà trình soạn trực quan sẽ bỏ hoặc đổi khi lưu
 * (bảng, div, style, font…), hoặc quá lớn. Rỗng = mở bằng trình soạn trực quan an toàn.
 */
export const detectLegacyHtml = (html: string): string[] => {
  if (!html.trim()) return [];
  const reasons = new Set<string>();
  if (html.length > VISUAL_EDITOR_MAX_CHARS) reasons.add("nội dung lớn hơn 1 triệu ký tự");
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  for (const element of Array.from(doc.body.querySelectorAll("*"))) {
    if (!QUILL_TAGS.has(element.tagName)) {
      reasons.add(`thẻ <${element.tagName.toLowerCase()}>`);
      continue;
    }
    for (const attribute of Array.from(element.attributes)) {
      if (attribute.name === "class" && isQuillClass(attribute.value)) continue;
      if (attribute.name === "style" && isQuillStyle(attribute.value)) continue;
      if (QUILL_ATTRIBUTES[element.tagName]?.includes(attribute.name)) continue;
      reasons.add(`thuộc tính ${attribute.name}`);
    }
  }
  return [...reasons];
};

/**
 * `getSemanticHTML()` của Quill 2 đổi MỌI dấu cách thành `&nbsp;` (trình duyệt không xuống dòng được). Một chuỗi
 * n dấu cách liền nhau → (n − 1) `&nbsp;` + 1 dấu cách: giữ khoảng trắng người dùng gõ, câu vẫn xuống dòng.
 */
export const normalizeEditorSpaces = (html: string) =>
  html.replace(/(?:&nbsp;)+/g, (run) => `${"&nbsp;".repeat(run.length / 6 - 1)} `);

/** Nội dung có chữ hoặc ảnh (backend báo lỗi nếu rỗng). */
export const hasVisibleContent = (html: string) => {
  const doc = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html");
  const text = (doc.body.textContent ?? "").replace(/\s| /g, "");
  return text.length > 0 || !!doc.body.querySelector("img,iframe,video,table");
};

/* ---------- Dữ liệu form ---------- */

export interface NewsFormValues {
  title: string;
  zoneId?: number;
  short?: string;
  orderNo?: number | null;
  startDate?: dayjs.Dayjs | null;
  endDate?: dayjs.Dayjs | null;
  allowComments: boolean;
  isHot: boolean;
  isFocus: boolean;
  metaTitle?: string | null;
  metaKeywords?: string | null;
  metaDescription?: string | null;
  published: boolean;
}

/** Trạng thái ảnh của form: `undefined` = giữ ảnh hiện tại. */
export interface NewsImageState {
  coverImageUrl?: string | null;
  galleryUrls: string[];
}

export const toFormValues = (news: NewsDetail): NewsFormValues => ({
  title: news.title,
  zoneId: news.zoneId,
  short: news.short ?? "",
  orderNo: news.orderNo,
  startDate: parseNewsDate(news.startDate),
  endDate: parseNewsDate(news.endDate),
  allowComments: news.allowComments,
  isHot: news.isHot,
  isFocus: news.isFocus,
  metaTitle: news.metaTitle ?? "",
  metaKeywords: news.metaKeywords ?? "",
  metaDescription: news.metaDescription ?? "",
  published: news.published
});

const blankToNull = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

/** Ngày so ở mức giây (backend cũng so như vậy), để mở rồi lưu không đổi ngày đang lưu. */
const sameDate = (stored: string | null, next: string | null) =>
  (stored?.slice(0, 19) ?? null) === next;

export const toCreateNewsDto = (
  values: NewsFormValues,
  full: string,
  images: NewsImageState,
  galleryZoneId: number
): CreateNewsDto => ({
  title: values.title.trim(),
  zoneId: values.zoneId!,
  short: values.short?.trim() ?? "",
  full,
  orderNo: values.orderNo ?? 0,
  startDate: toNewsDate(values.startDate),
  endDate: toNewsDate(values.endDate),
  allowComments: values.allowComments,
  isHot: values.isHot,
  isFocus: values.isFocus,
  metaTitle: blankToNull(values.metaTitle),
  metaKeywords: blankToNull(values.metaKeywords),
  metaDescription: blankToNull(values.metaDescription),
  published: values.published,
  ...(images.coverImageUrl ? { coverImageUrl: images.coverImageUrl } : {}),
  ...(values.zoneId === galleryZoneId ? { galleryUrls: images.galleryUrls } : {})
});

/**
 * Body PUT: chỉ trường đã đổi so với bản đã tải. `full` chỉ gửi khi người dùng đã sửa nội dung, để bài cũ mở rồi
 * lưu giữ nguyên HTML từng byte. `published` không gửi ở đây (đổi qua PATCH publish, cần quyền Duyệt).
 */
export const toUpdateNewsDto = (
  current: NewsDetail,
  values: NewsFormValues,
  edits: { full?: string; images: NewsImageState; galleryZoneId: number }
): UpdateNewsDto => {
  const dto: UpdateNewsDto = { revision: current.revision };
  // So với giá trị thô: bài cũ có khoảng trắng thừa mà người dùng không sửa thì giữ nguyên.
  if (values.title !== current.title) dto.title = values.title.trim();
  if (values.zoneId !== undefined && values.zoneId !== current.zoneId) dto.zoneId = values.zoneId;
  if ((values.short ?? "") !== (current.short ?? "")) dto.short = values.short?.trim() ?? "";
  const orderNo = values.orderNo ?? 0;
  if (orderNo !== (current.orderNo ?? 0)) dto.orderNo = orderNo;
  const startDate = toNewsDate(values.startDate);
  if (!sameDate(current.startDate, startDate)) dto.startDate = startDate;
  const endDate = toNewsDate(values.endDate);
  if (!sameDate(current.endDate, endDate)) dto.endDate = endDate;
  for (const key of ["allowComments", "isHot", "isFocus"] as const) {
    if (values[key] !== current[key]) dto[key] = values[key];
  }
  for (const key of ["metaTitle", "metaKeywords", "metaDescription"] as const) {
    const next = blankToNull(values[key]);
    if ((values[key] ?? "") !== (current[key] ?? "") && next !== (current[key] ?? null))
      dto[key] = next;
  }
  if (edits.full !== undefined && edits.full !== current.full) dto.full = edits.full;
  if (edits.images.coverImageUrl !== undefined) dto.coverImageUrl = edits.images.coverImageUrl;
  const zoneId = values.zoneId ?? current.zoneId;
  if (
    zoneId === edits.galleryZoneId &&
    edits.images.galleryUrls.join(",") !== current.galleryUrls.join(",")
  ) {
    dto.galleryUrls = edits.images.galleryUrls;
  }
  return dto;
};

/** PUT chỉ có `revision` = không có gì để lưu. */
export const hasUpdateChanges = (dto: UpdateNewsDto) => Object.keys(dto).length > 1;

/* ---------- Giới hạn kích thước ---------- */

/** Giới hạn body của POST/PUT bài viết trên backend (20 MiB), trừ phần dự phòng. */
export const NEWS_WRITE_BODY_MAX_BYTES = 20 * 1024 * 1024 - 64 * 1024;

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

/** Lỗi kích thước trước khi gửi (backend trả 500 chung khi body vượt giới hạn), `null` = gửi được. */
export const checkNewsPayloadSize = (
  dto: CreateNewsDto | UpdateNewsDto,
  limits: Pick<NewsLimits, "fullMaxChars">
): string | null => {
  if (dto.full !== undefined && dto.full.length > limits.fullMaxChars) {
    return `Nội dung bài viết quá dài (${dto.full.length.toLocaleString("vi-VN")} / ${limits.fullMaxChars.toLocaleString("vi-VN")} ký tự). Hãy thay ảnh dán trực tiếp bằng ảnh tải lên.`;
  }
  if (utf8Length(JSON.stringify(dto)) > NEWS_WRITE_BODY_MAX_BYTES) {
    return "Dữ liệu bài viết vượt quá 20 MB. Hãy thay ảnh dán trực tiếp (base64) bằng ảnh tải lên.";
  }
  return null;
};

/* ---------- Lỗi API ---------- */

export const NEWS_ERROR_CODES = {
  permission: "NEWS_PERMISSION_DENIED",
  notFound: "NEWS_NOT_FOUND",
  invalid: "NEWS_INVALID",
  changed: "NEWS_CHANGED",
  coverDisabled: "NEWS_COVER_IMAGE_WRITE_DISABLED",
  imageInvalid: "NEWS_IMAGE_INVALID",
  imageTooLarge: "NEWS_IMAGE_TOO_LARGE",
  uploadFailed: "NEWS_IMAGE_UPLOAD_FAILED"
} as const;

export type NewsFormField =
  | "title"
  | "zoneId"
  | "short"
  | "full"
  | "orderNo"
  | "startDate"
  | "endDate"
  | "metaTitle"
  | "metaKeywords"
  | "metaDescription"
  | "coverImageUrl"
  | "galleryUrls";

const FORM_FIELDS: readonly NewsFormField[] = [
  "title",
  "zoneId",
  "short",
  "full",
  "orderNo",
  "startDate",
  "endDate",
  "metaTitle",
  "metaKeywords",
  "metaDescription",
  "coverImageUrl",
  "galleryUrls"
];

const NETWORK_ERROR_HINT = "Không kết nối được máy chủ, vui lòng kiểm tra mạng rồi thử lại.";
const NO_PERMISSION_MESSAGE = "Bạn không có quyền thực hiện thao tác này với bài viết";
const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

export const getNewsErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error) && !error.response) return `${fallback}. ${NETWORK_ERROR_HINT}`;
  const status = getApiErrorStatus(error);
  if (status === 401) return SESSION_EXPIRED_MESSAGE;
  if (status === 403 && !getApiErrorCode(error)) return NO_PERMISSION_MESSAGE;
  if (status === 422) return `Dữ liệu không hợp lệ: ${getSafeApiErrorMessage(error, fallback)}`;
  return getSafeApiErrorMessage(error, fallback);
};

export type NewsError =
  | { kind: "changed"; message: string }
  | { kind: "notFound"; message: string }
  | { kind: "permission"; message: string }
  | { kind: "invalid"; field: NewsFormField | null; message: string }
  | { kind: "coverDisabled"; message: string }
  | { kind: "image"; message: string }
  | { kind: "other"; message: string };

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

/** Phân loại lỗi để UI chọn hướng xử lý (tải lại, báo lỗi trường…). */
export const classifyNewsError = (error: unknown, fallback: string): NewsError => {
  const code = getApiErrorCode(error);
  const message = getNewsErrorMessage(error, fallback);
  switch (code) {
    case NEWS_ERROR_CODES.changed:
      return { kind: "changed", message };
    case NEWS_ERROR_CODES.notFound:
      return { kind: "notFound", message };
    case NEWS_ERROR_CODES.permission:
      return { kind: "permission", message };
    case NEWS_ERROR_CODES.coverDisabled:
      return { kind: "coverDisabled", message };
    case NEWS_ERROR_CODES.imageInvalid:
    case NEWS_ERROR_CODES.imageTooLarge:
    case NEWS_ERROR_CODES.uploadFailed:
      return { kind: "image", message };
    case NEWS_ERROR_CODES.invalid: {
      const field = asRecord(getApiErrorDetails(error)).field;
      return {
        kind: "invalid",
        field: FORM_FIELDS.find((name) => name === field) ?? null,
        message
      };
    }
  }
  const status = getApiErrorStatus(error);
  if (status === 404) return { kind: "notFound", message };
  if (status === 403) return { kind: "permission", message };
  return { kind: "other", message };
};

/* ---------- Xem trước ---------- */

/**
 * Tài liệu cho iframe xem trước (sandbox không script): HTML đã được backend làm sạch khi lưu, bài cũ có thể chưa;
 * iframe `sandbox=""` chặn script, form và điều hướng nên vẫn an toàn.
 */
export const toPreviewDocument = (title: string, html: string) =>
  `<!doctype html><html><head><meta charset="utf-8"><base target="_blank"><style>body{font-family:Arial,Helvetica,sans-serif;line-height:1.6;margin:16px;color:#1f2937;word-wrap:break-word}img{max-width:100%;height:auto}table{border-collapse:collapse;max-width:100%}td,th{border:1px solid #d1d5db;padding:4px}</style></head><body><h1 style="font-size:22px">${escapeHtml(title)}</h1>${html}</body></html>`;

export const escapeHtml = (value: string) =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
