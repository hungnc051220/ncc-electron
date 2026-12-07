/**
 * Quản lý Liên hoan phim (backend `src/modules/festival` của `ncc-online-be-nestjs`).
 * Prefix API: `/api/pos/festivals`. Ngày là ngày lịch Việt Nam `YYYY-MM-DD`.
 */

/** Vòng đời sự kiện theo ngày diễn ra (StartDate..EndDate). */
export type FestivalEventStatus = "UPCOMING" | "ONGOING" | "ENDED";

/** Trạng thái trên website: công khai + khung ngày hiển thị (DisplayFrom..DisplayTo). */
export type FestivalDisplayStatus = "UNPUBLISHED" | "SCHEDULED" | "VISIBLE" | "EXPIRED";

/** Tình trạng bán vé của phim trên trang /festivals (theo suất chiếu của kế hoạch đã duyệt). */
export type FestivalFilmScheduleStatus = "ON_SALE" | "UPCOMING_SALE" | "NO_SCHEDULE" | "ENDED";

/** Lý do phim đã gắn không còn lên website qua Liên hoan phim (chỉ cảnh báo, không tự gỡ). */
export type FestivalFilmWarning =
  | "FILM_NOT_FESTIVAL"
  | "FILM_DELETED"
  | "FILM_NOT_PUBLIC"
  | "FILM_MISSING";

export interface FestivalScheduleSummary {
  scheduleStatus: FestivalFilmScheduleStatus;
  /** Giờ tường +07:00. */
  nextScreeningAt: string | null;
  lastScreeningAt: string | null;
  upcomingScreenings: number;
  onSaleScreenings: number;
}

export interface FestivalFilm extends FestivalScheduleSummary {
  filmId: number;
  filmName: string | null;
  filmNameEn: string | null;
  imageUrl: string | null;
  statusCode: string | null;
  statusName: string | null;
  filmPublished: boolean;
  filmSellOnline: boolean;
  filmDeleted: boolean;
  /** Hiển thị trong Liên hoan phim này. */
  isPublished: boolean;
  displayOrder: number;
  warnings: FestivalFilmWarning[];
}

export interface FestivalListItem {
  id: number;
  name: string;
  description: string | null;
  bannerUrl: string | null;
  startDate: string;
  endDate: string;
  displayFrom: string;
  displayTo: string;
  displayStartAt: string;
  displayEndAt: string;
  isPublished: boolean;
  displayOrder: number;
  version: number;
  eventStatus: FestivalEventStatus;
  displayStatus: FestivalDisplayStatus;
  filmCount: number;
  publishedFilmCount: number;
  invalidFilmCount: number;
  createdOnUtc: string;
  createdBy: string;
  updatedOnUtc: string | null;
  updatedBy: string | null;
}

export interface FestivalDetail extends FestivalListItem {
  films: FestivalFilm[];
}

export interface FestivalListQuery {
  keyword?: string;
  eventStatus?: FestivalEventStatus;
  displayStatus?: FestivalDisplayStatus;
  current?: number;
  /** 1..200. */
  pageSize?: number;
}

export interface FestivalListPage {
  data: FestivalListItem[];
  total: number;
  current: number;
  pageSize: number;
  pageCount: number;
  /** Ngày Việt Nam backend dùng để tính trạng thái. */
  today: string;
}

export interface FestivalFilmOption extends FestivalScheduleSummary {
  filmId: number;
  filmName: string | null;
  filmNameEn: string | null;
  imageUrl: string | null;
  premieredDay: string | null;
  filmPublished: boolean;
  filmSellOnline: boolean;
  /** Đã có trong Liên hoan phim `festivalId` (bản đã lưu). */
  isInFestival: boolean;
  /** Số Liên hoan phim (chưa xóa) đang chứa phim. */
  festivalCount: number;
}

export interface FestivalFilmOptionsQuery {
  /** Tên phim (không phân biệt dấu) hoặc đúng mã phim. */
  keyword?: string;
  festivalId?: number;
  current?: number;
  pageSize?: number;
}

export interface FestivalFilmOptionsPage {
  data: FestivalFilmOption[];
  total: number;
  current: number;
  pageSize: number;
  pageCount: number;
}

export interface FestivalFilmItemDto {
  filmId: number;
  isPublished: boolean;
  displayOrder: number;
}

/** `POST` (tạo) — danh sách phim gửi đủ, thay toàn bộ danh sách đã lưu. */
export interface SaveFestivalDto {
  name: string;
  description: string | null;
  bannerUrl: string | null;
  startDate: string;
  endDate: string;
  displayFrom: string;
  displayTo: string;
  isPublished: boolean;
  /**
   * Optional since Phase 2: omitted on create = appended at the end, omitted on update = kept. The admin form no
   * longer sends it; event order is changed with `PATCH /display-order`.
   */
  displayOrder?: number;
  films: FestivalFilmItemDto[];
  acknowledgeImpact?: boolean;
}

/** `PUT /:id` — bắt buộc `version` của bản đã đọc. */
export interface UpdateFestivalDto extends SaveFestivalDto {
  version: number;
}

export interface PublishFestivalDto {
  isPublished: boolean;
  version: number;
  acknowledgeImpact?: boolean;
}

export interface DeleteFestivalParams {
  id: number;
  version: number;
  acknowledgeImpact?: boolean;
}

export interface FestivalDeleteResponse {
  id: number;
  deleted: boolean;
}

export type FestivalImpactKind = "HIDDEN_NOW" | "ENDS_BEFORE_SCREENINGS";

/** `details.warnings` của lỗi 409 `FESTIVAL_VISIBILITY_IMPACT`. */
export interface FestivalImpactWarning {
  kind: FestivalImpactKind;
  filmId: number;
  filmName: string | null;
  upcomingScreenings: number;
  onSaleScreenings: number;
  nextScreeningAt: string | null;
  lastScreeningAt: string | null;
  /** Ngày cuối phim còn hiển thị sau thay đổi (mọi Liên hoan phim); `null` = không còn hiển thị. */
  displayUntil: string | null;
}

/** `details.films` của lỗi 400 `FESTIVAL_FILM_NOT_ELIGIBLE`. */
export interface FestivalIneligibleFilm {
  filmId: number;
  reason: "NOT_FOUND" | "DELETED" | "NOT_FESTIVAL" | string;
}

/* ---------- Event display order (Phase 2) ---------- */

/** `VISIBLE` = shown on the website now, `SCHEDULED` = published, display window not started yet. */
export type FestivalDisplayOrderStatus = Extract<FestivalDisplayStatus, "VISIBLE" | "SCHEDULED">;

/** One row of `GET /api/pos/festivals/display-order` (published, not expired, not deleted). */
export interface FestivalDisplayOrderItem {
  id: number;
  name: string;
  bannerUrl: string | null;
  startDate: string;
  endDate: string;
  displayFrom: string;
  displayTo: string;
  displayOrder: number;
  version: number;
  displayStatus: FestivalDisplayOrderStatus;
}

export interface FestivalDisplayOrderList {
  items: FestivalDisplayOrderItem[];
  /** Vietnam calendar day the backend used. */
  today: string;
}

/** `PATCH /api/pos/festivals/display-order`: array order = target order, exactly the current GET set. */
export interface UpdateFestivalDisplayOrderDto {
  items: { festivalId: number; version: number }[];
}

/** `details` of 409 `FESTIVAL_ORDER_CHANGED`. */
export interface FestivalOrderChangedDetails {
  reason: "SET_CHANGED" | "VERSION_CHANGED";
  festivalIds: number[];
}
