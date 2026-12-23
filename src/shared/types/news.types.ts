/**
 * Quản lý bài viết (POS) — contract của NestJS V3 `api/pos/news` và `api/pos/news-categories`
 * (backend `src/modules/news/dtos/news-admin-*.dto.ts`). Ngày giờ là giờ Việt Nam dạng
 * `YYYY-MM-DDTHH:mm:ss`, không kèm múi giờ (lưu nguyên như website-admin cũ).
 */
export type NewsTab =
  | "news"
  | "promotion"
  | "festival"
  | "about"
  | "policy"
  | "faq"
  | "u22"
  | "other";

export type NewsCoverSource = "IMAGE_URL" | "LEGACY_PICTURE" | "NONE";

/** Danh sách công khai đọc nhóm bài viết: có lọc ngày + Công khai, trang nội dung (không lọc), hoặc không có. */
export type NewsPublicList = "DATED" | "CONTENT" | "NONE";

export type NewsWebsiteStatus =
  | "VISIBLE"
  | "HIDDEN"
  | "SCHEDULED"
  | "EXPIRED"
  | "MISSING_DATES"
  | "OTHER_LANGUAGE"
  | "ALWAYS_SHOWN"
  | "NOT_LISTED";

export interface NewsListItem {
  id: number;
  title: string;
  zoneId: number;
  zoneName: string | null;
  zoneDeleted: boolean;
  tab: NewsTab;
  published: boolean;
  startDate: string | null;
  endDate: string | null;
  createdOn: string | null;
  orderNo: number | null;
  isHot: boolean;
  isFocus: boolean;
  coverUrl: string | null;
  coverSource: NewsCoverSource;
  publicList: NewsPublicList;
  websiteStatus: NewsWebsiteStatus;
  hideEffective: boolean;
}

export interface NewsListPage {
  data: NewsListItem[];
  total: number;
  current: number;
  pageSize: number;
  pageCount: number;
  now: string;
}

export interface NewsListQuery {
  tab?: NewsTab;
  zoneId?: number;
  keyword?: string;
  published?: boolean;
  current?: number;
  pageSize?: number;
}

export interface NewsDetail extends NewsListItem {
  short: string;
  /** HTML đúng như đang lưu. */
  full: string;
  allowComments: boolean;
  metaKeywords: string | null;
  metaDescription: string | null;
  metaTitle: string | null;
  galleryUrls: string[];
  languageId: number;
  viewCount: number | null;
  commentCount: number;
  /** Gửi lại khi lưu (khóa lạc quan): 409 `NEWS_CHANGED` nếu bài đã bị người khác sửa. */
  revision: string;
}

export interface NewsTabOption {
  key: NewsTab;
  label: string;
  zoneIds: number[] | null;
}

export interface NewsLimits {
  titleMax: number;
  shortMax: number;
  metaKeywordsMax: number;
  metaTitleMax: number;
  metaDescriptionMax: number;
  fullMaxChars: number;
  galleryMax: number;
  imageMaxBytes: number;
}

export interface NewsOptions {
  tabs: NewsTabOption[];
  /** `NEWS_COVER_IMAGE_WRITE_ENABLED`: được lưu ảnh đại diện mới (tắt khi app khách còn đọc API cũ). */
  coverImageWriteEnabled: boolean;
  /** Nhóm có nhiều ảnh (Giới thiệu). */
  galleryZoneId: number;
  limits: NewsLimits;
}

export interface NewsCategory {
  id: number;
  name: string;
  parentZoneId: number;
  parentZoneName: string | null;
  type: number;
  published: boolean;
  deleted: boolean;
  displayOrder: number;
  articleCount: number;
  tab: NewsTab;
  publicList: NewsPublicList;
}

export interface NewsCategoryList {
  data: NewsCategory[];
}

/** Trường sửa được; khi sửa chỉ gửi trường đã đổi. */
export interface NewsEditableFields {
  title?: string;
  zoneId?: number;
  short?: string;
  full?: string;
  orderNo?: number;
  startDate?: string | null;
  allowComments?: boolean;
  isHot?: boolean;
  isFocus?: boolean;
  metaKeywords?: string | null;
  metaDescription?: string | null;
  metaTitle?: string | null;
  /** `undefined` giữ nguyên, `null` gỡ ảnh, URL = ảnh mới vừa tải lên. */
  coverImageUrl?: string | null;
  galleryUrls?: string[];
}

export interface CreateNewsDto extends NewsEditableFields {
  title: string;
  zoneId: number;
  full: string;
  published?: boolean;
}

export interface UpdateNewsDto extends NewsEditableFields {
  revision: string;
}

export interface PublishNewsDto {
  published: boolean;
}

export interface NewsImageUploadResponse {
  url: string;
}

/* ---------- Tab "Giá vé" (NestJS V3 `api/pos/news/ticket-price`, Topic.Id = 12) ---------- */

/** Nguồn của ngày áp dụng: đã lưu từ POS, hoặc giá trị cũ 01/06/2023 (chưa lưu lần nào). */
export type TicketPriceDateSource = "stored" | "legacyDefault";

/** Nội dung trang Giá vé của website (`/ticket-price`). Chỉ để hiển thị, không ảnh hưởng giá bán. */
export interface TicketPriceContent {
  title: string;
  /** Ngày `YYYY-MM-DD` (không giờ, không múi giờ). */
  effectiveDate: string;
  effectiveDateSource: TicketPriceDateSource;
  /** HTML như đang lưu. */
  body: string;
  bodyLength: number;
  /** Gửi lại khi lưu (409 `NEWS_CHANGED` nếu người khác vừa lưu). */
  revision: string;
  websitePath: string;
}

/** Chỉ gửi trường đã đổi; `body` chỉ gửi khi nội dung thực sự được sửa. Không có id: luôn là Topic 12. */
export interface UpdateTicketPriceContentDto {
  revision: string;
  title?: string;
  effectiveDate?: string;
  body?: string;
}
