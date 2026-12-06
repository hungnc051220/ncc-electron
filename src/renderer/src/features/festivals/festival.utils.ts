import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorStatus,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import type {
  FestivalDisplayStatus,
  FestivalEventStatus,
  FestivalFilm,
  FestivalFilmItemDto,
  FestivalFilmOption,
  FestivalFilmScheduleStatus,
  FestivalFilmWarning,
  FestivalImpactWarning,
  FestivalIneligibleFilm,
  PermissionAction,
  SaveFestivalDto
} from "@shared/types";
import axios from "axios";
import dayjs from "dayjs";

export const FESTIVAL_PERMISSION_KEY = "festivals";

/* ---------- Quyền (key `festivals`) ---------- */

export interface FestivalPermissions {
  /** Backend: đọc danh sách/chi tiết/phim chọn được = `access` | `list` | `view`. */
  canRead: boolean;
  canCreate: boolean;
  /** Tên, mô tả, banner, ngày diễn ra, ngày hiển thị, thứ tự. */
  canUpdate: boolean;
  /** "Duyệt": công khai/ẩn trên website. */
  canApprove: boolean;
  /** "Cấu hình": thêm/bỏ/ẩn/sắp xếp phim. */
  canConfigure: boolean;
  canDelete: boolean;
}

/** Quyền lấy từ assignment thật của key `festivals`; thiếu key ⇒ không có quyền (fail-closed). */
export const resolveFestivalPermissions = (
  can: (permissionKey: string, action: PermissionAction) => boolean
): FestivalPermissions => ({
  canRead: (["access", "list", "view"] as const).some((action) =>
    can(FESTIVAL_PERMISSION_KEY, action)
  ),
  canCreate: can(FESTIVAL_PERMISSION_KEY, "create"),
  canUpdate: can(FESTIVAL_PERMISSION_KEY, "update"),
  canApprove: can(FESTIVAL_PERMISSION_KEY, "approve"),
  canConfigure: can(FESTIVAL_PERMISSION_KEY, "configure"),
  canDelete: can(FESTIVAL_PERMISSION_KEY, "delete")
});

/** Có ít nhất một quyền sửa (form mở ở chế độ sửa thay vì chỉ xem). */
export const canEditAnything = (permissions: FestivalPermissions) =>
  permissions.canUpdate || permissions.canApprove || permissions.canConfigure;

/** Phần nào của form được sửa: tạo mới cần `create`, sửa theo từng quyền như backend. */
export const resolveFormAccess = (permissions: FestivalPermissions, isCreate: boolean) => ({
  info: isCreate ? permissions.canCreate : permissions.canUpdate,
  publish: (isCreate ? permissions.canCreate : true) && permissions.canApprove,
  films: (isCreate ? permissions.canCreate : true) && permissions.canConfigure
});

/* ---------- Nhãn ---------- */

export const EVENT_STATUS_LABEL: Record<FestivalEventStatus, string> = {
  UPCOMING: "Sắp diễn ra",
  ONGOING: "Đang diễn ra",
  ENDED: "Đã kết thúc"
};

export const EVENT_STATUS_COLOR: Record<FestivalEventStatus, string> = {
  UPCOMING: "blue",
  ONGOING: "green",
  ENDED: "default"
};

export const DISPLAY_STATUS_LABEL: Record<FestivalDisplayStatus, string> = {
  UNPUBLISHED: "Chưa công khai",
  SCHEDULED: "Chờ đến ngày hiển thị",
  VISIBLE: "Đang hiển thị",
  EXPIRED: "Hết hạn hiển thị"
};

export const DISPLAY_STATUS_COLOR: Record<FestivalDisplayStatus, string> = {
  UNPUBLISHED: "default",
  SCHEDULED: "gold",
  VISIBLE: "success",
  EXPIRED: "volcano"
};

export const SCHEDULE_STATUS_LABEL: Record<FestivalFilmScheduleStatus, string> = {
  ON_SALE: "Đang bán vé",
  UPCOMING_SALE: "Có lịch, chưa mở bán",
  NO_SCHEDULE: "Chưa có lịch",
  ENDED: "Đã hết suất"
};

export const SCHEDULE_STATUS_COLOR: Record<FestivalFilmScheduleStatus, string> = {
  ON_SALE: "green",
  UPCOMING_SALE: "blue",
  NO_SCHEDULE: "default",
  ENDED: "volcano"
};

export const FILM_WARNING_LABEL: Record<FestivalFilmWarning, string> = {
  FILM_NOT_FESTIVAL: "Không còn trạng thái Liên hoan phim",
  FILM_DELETED: "Phim đã bị xóa",
  FILM_NOT_PUBLIC: "Phim đang ẩn hoặc tắt bán online",
  FILM_MISSING: "Không tìm thấy phim"
};

const INELIGIBLE_REASON_LABEL: Record<string, string> = {
  NOT_FOUND: "không tìm thấy phim",
  DELETED: "phim đã bị xóa",
  NOT_FESTIVAL: "phim không có trạng thái Liên hoan phim"
};

export const getIneligibleReasonLabel = (reason: string) =>
  INELIGIBLE_REASON_LABEL[reason] ?? reason;

/* ---------- Ngày ---------- */

export const DAY_FORMAT = "YYYY-MM-DD";
export const DISPLAY_DAY_FORMAT = "DD/MM/YYYY";

/** `2026-12-10` → `10/12/2026`, chỉ đổi chuỗi (ngày lịch, không đổi múi giờ). */
export const formatDay = (day: string | null | undefined) => {
  const match = day ? /^(\d{4})-(\d{2})-(\d{2})/.exec(day) : null;
  return match ? `${match[3]}/${match[2]}/${match[1]}` : (day ?? "—") || "—";
};

/** Ngày lịch `YYYY-MM-DD` → dayjs cho DatePicker. */
export const parseDay = (day: string) => dayjs(day);

export const formatDayRange = (from: string, to: string) =>
  from === to ? formatDay(from) : `${formatDay(from)} – ${formatDay(to)}`;

/** Giờ tường `2026-12-18T09:00:00+07:00` → `09:00 18/12/2026` (không đổi múi giờ). */
export const formatScreeningAt = (value: string | null | undefined) => {
  if (!value) return "";
  const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})/.exec(value);
  return match ? `${match[4]}:${match[5]} ${match[3]}/${match[2]}/${match[1]}` : value;
};

/** Ngày hôm nay theo giờ Việt Nam (dayjs đã đặt múi giờ mặc định Asia/Ho_Chi_Minh). */
export const vietnamToday = () => dayjs.tz().format(DAY_FORMAT);

/** Trạng thái hiển thị website sẽ có với dữ liệu trên form (cùng công thức với backend). */
export const previewDisplayStatus = (
  input: { isPublished: boolean; displayFrom?: string; displayTo?: string },
  today: string
): FestivalDisplayStatus | null => {
  if (!input.isPublished) return "UNPUBLISHED";
  if (!input.displayFrom || !input.displayTo) return null;
  if (today < input.displayFrom) return "SCHEDULED";
  if (today > input.displayTo) return "EXPIRED";
  return "VISIBLE";
};

/* ---------- Kiểm tra dữ liệu (giống backend) ---------- */

export const FESTIVAL_NAME_MAX_LENGTH = 255;
export const FESTIVAL_DESCRIPTION_MAX_LENGTH = 20000;
export const FESTIVAL_BANNER_URL_MAX_LENGTH = 1000;
export const FESTIVAL_DISPLAY_ORDER_MAX = 1000000;
export const FESTIVAL_FILMS_MAX = 500;

export const isHttpsUrl = (value: string) => /^https:\/\/\S+$/.test(value.trim());

export interface FestivalFormInput {
  name?: string;
  description?: string | null;
  bannerUrl?: string | null;
  startDate?: string;
  endDate?: string;
  displayFrom?: string;
  displayTo?: string;
  displayOrder?: number | null;
  filmIds?: number[];
}

/** Trường form nhận lỗi: ngày diễn ra/hiển thị dùng RangePicker. */
export type FestivalFormField =
  | "name"
  | "description"
  | "bannerUrl"
  | "eventDays"
  | "displayDays"
  | "displayOrder"
  | "films";

/** Trường lỗi của backend (`details.field`) → trường trên form. */
export const toFormField = (field: unknown): FestivalFormField | null => {
  switch (field) {
    case "name":
    case "description":
    case "bannerUrl":
    case "displayOrder":
    case "films":
      return field;
    case "startDate":
    case "endDate":
      return "eventDays";
    case "displayFrom":
    case "displayTo":
      return "displayDays";
    default:
      return null;
  }
};

/** Lỗi phía client (cùng quy tắc với backend); `{}` = hợp lệ. */
export const validateFestivalInput = (
  input: FestivalFormInput
): Partial<Record<FestivalFormField, string>> => {
  const errors: Partial<Record<FestivalFormField, string>> = {};
  const name = input.name?.trim() ?? "";
  if (!name) errors.name = "Vui lòng nhập tên Liên hoan phim";
  else if (name.length > FESTIVAL_NAME_MAX_LENGTH)
    errors.name = `Tên tối đa ${FESTIVAL_NAME_MAX_LENGTH} ký tự`;

  if ((input.description?.trim().length ?? 0) > FESTIVAL_DESCRIPTION_MAX_LENGTH)
    errors.description = `Mô tả tối đa ${FESTIVAL_DESCRIPTION_MAX_LENGTH} ký tự`;

  const banner = input.bannerUrl?.trim() ?? "";
  if (banner && !isHttpsUrl(banner)) errors.bannerUrl = "Ảnh banner phải là đường dẫn https://";
  else if (banner.length > FESTIVAL_BANNER_URL_MAX_LENGTH)
    errors.bannerUrl = `Đường dẫn banner tối đa ${FESTIVAL_BANNER_URL_MAX_LENGTH} ký tự`;

  if (!input.startDate || !input.endDate) errors.eventDays = "Chọn ngày bắt đầu và kết thúc";
  else if (input.endDate < input.startDate)
    errors.eventDays = "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu";

  if (!input.displayFrom || !input.displayTo)
    errors.displayDays = "Chọn ngày bắt đầu và kết thúc hiển thị";
  else if (input.displayTo < input.displayFrom)
    errors.displayDays = "Ngày kết thúc hiển thị phải bằng hoặc sau ngày bắt đầu hiển thị";

  const order = input.displayOrder ?? 0;
  if (!Number.isInteger(order) || order < 0 || order > FESTIVAL_DISPLAY_ORDER_MAX)
    errors.displayOrder = `Thứ tự là số nguyên từ 0 đến ${FESTIVAL_DISPLAY_ORDER_MAX}`;

  const filmIds = input.filmIds ?? [];
  if (new Set(filmIds).size !== filmIds.length) errors.films = "Danh sách phim có phim bị trùng";
  else if (filmIds.length > FESTIVAL_FILMS_MAX)
    errors.films = `Tối đa ${FESTIVAL_FILMS_MAX} phim trong một Liên hoan phim`;

  return errors;
};

/* ---------- Danh sách phim trên form ---------- */

/** Một dòng phim trên form: phim đã lưu (`FestivalFilm`) hoặc phim vừa chọn từ film-options. */
export type FestivalFilmRow = Omit<FestivalFilm, "displayOrder">;

export const optionToFilmRow = (option: FestivalFilmOption): FestivalFilmRow => ({
  filmId: option.filmId,
  filmName: option.filmName,
  filmNameEn: option.filmNameEn,
  imageUrl: option.imageUrl,
  statusCode: "FESTIVAL",
  statusName: "Liên hoan phim",
  filmPublished: option.filmPublished,
  filmSellOnline: option.filmSellOnline,
  filmDeleted: false,
  isPublished: true,
  // film-options chỉ trả phim FESTIVAL chưa xóa; phim ẩn/tắt bán online vẫn cảnh báo như backend.
  warnings: option.filmPublished && option.filmSellOnline ? [] : ["FILM_NOT_PUBLIC"],
  scheduleStatus: option.scheduleStatus,
  nextScreeningAt: option.nextScreeningAt,
  lastScreeningAt: option.lastScreeningAt,
  upcomingScreenings: option.upcomingScreenings,
  onSaleScreenings: option.onSaleScreenings
});

/** Phim đã lưu theo thứ tự hiển thị. */
export const toFilmRows = (films: FestivalFilm[]): FestivalFilmRow[] =>
  [...films]
    .sort((left, right) => left.displayOrder - right.displayOrder || left.filmId - right.filmId)
    .map((film) => {
      const row: FestivalFilmRow & { displayOrder?: number } = { ...film };
      delete row.displayOrder;
      return row;
    });

/** Thêm phim mới vào cuối, bỏ phim đã có trong danh sách. */
export const appendFilmRows = (rows: FestivalFilmRow[], options: FestivalFilmOption[]) => {
  const ids = new Set(rows.map((row) => row.filmId));
  return [...rows, ...options.filter((option) => !ids.has(option.filmId)).map(optionToFilmRow)];
};

export const moveFilmRow = (rows: FestivalFilmRow[], from: number, to: number) => {
  if (from === to || from < 0 || to < 0 || from >= rows.length || to >= rows.length) return rows;
  const next = [...rows];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return next;
};

/** Thứ tự gửi backend = vị trí trên bảng (1, 2, 3…). */
export const toFilmItems = (rows: FestivalFilmRow[]): FestivalFilmItemDto[] =>
  rows.map((row, index) => ({
    filmId: row.filmId,
    isPublished: row.isPublished,
    displayOrder: index + 1
  }));

export interface FestivalFormValues {
  name: string;
  description?: string | null;
  bannerUrl?: string | null;
  eventDays?: [dayjs.Dayjs, dayjs.Dayjs] | null;
  displayDays?: [dayjs.Dayjs, dayjs.Dayjs] | null;
  isPublished: boolean;
  displayOrder?: number | null;
}

const blankToNull = (value?: string | null) => {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
};

export const toSaveFestivalDto = (
  values: FestivalFormValues,
  rows: FestivalFilmRow[]
): SaveFestivalDto => ({
  name: values.name.trim(),
  description: blankToNull(values.description),
  bannerUrl: blankToNull(values.bannerUrl),
  startDate: values.eventDays![0].format(DAY_FORMAT),
  endDate: values.eventDays![1].format(DAY_FORMAT),
  displayFrom: values.displayDays![0].format(DAY_FORMAT),
  displayTo: values.displayDays![1].format(DAY_FORMAT),
  isPublished: values.isPublished,
  displayOrder: values.displayOrder ?? 0,
  films: toFilmItems(rows)
});

/* ---------- Lỗi API ---------- */

export const FESTIVAL_ERROR_CODES = {
  permission: "FESTIVAL_PERMISSION_DENIED",
  notFound: "FESTIVAL_NOT_FOUND",
  invalid: "FESTIVAL_INVALID",
  duplicate: "FESTIVAL_NAME_DUPLICATE",
  changed: "FESTIVAL_CHANGED",
  notEligible: "FESTIVAL_FILM_NOT_ELIGIBLE",
  impact: "FESTIVAL_VISIBILITY_IMPACT",
  unavailable: "FESTIVAL_UNAVAILABLE"
} as const;

const NETWORK_ERROR_HINT = "Không kết nối được máy chủ, vui lòng kiểm tra mạng rồi thử lại.";
const NO_PERMISSION_MESSAGE = "Bạn không có quyền thực hiện thao tác này với Liên hoan phim";
const SESSION_EXPIRED_MESSAGE = "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.";

/**
 * Thông báo lỗi tiếng Việt: mất mạng, 401, 403 không mã, 5xx không mã nghiệp vụ dùng câu cố định; lỗi có `code`
 * (400/403/404/409/503) giữ thông báo của backend.
 */
export const getFestivalErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error) && !error.response) return `${fallback}. ${NETWORK_ERROR_HINT}`;

  const status = getApiErrorStatus(error);
  if (status === 401) return SESSION_EXPIRED_MESSAGE;
  if (status === 403 && !getApiErrorCode(error)) return NO_PERMISSION_MESSAGE;
  if (status === 422) return `Dữ liệu không hợp lệ: ${getSafeApiErrorMessage(error, fallback)}`;
  return getSafeApiErrorMessage(error, fallback);
};

export type FestivalError =
  | { kind: "impact"; warnings: FestivalImpactWarning[]; message: string }
  | { kind: "changed"; currentVersion: number | null; message: string }
  | { kind: "duplicate"; existingId: number | null; message: string }
  | { kind: "invalid"; field: FestivalFormField | null; message: string }
  | { kind: "notEligible"; films: FestivalIneligibleFilm[]; message: string }
  | { kind: "notFound"; message: string }
  | { kind: "permission"; message: string }
  | { kind: "unavailable"; message: string }
  | { kind: "other"; message: string };

const asRecord = (value: unknown): Record<string, unknown> =>
  value && typeof value === "object" ? (value as Record<string, unknown>) : {};

const isImpactWarning = (value: unknown): value is FestivalImpactWarning =>
  typeof asRecord(value).filmId === "number";

const toPositiveInt = (value: unknown) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : null;
};

/** Phân loại lỗi để UI chọn hướng xử lý (xác nhận ảnh hưởng, tải lại, báo lỗi trường…). */
export const classifyFestivalError = (error: unknown, fallback: string): FestivalError => {
  const code = getApiErrorCode(error);
  const details = asRecord(getApiErrorDetails(error));
  const message = getFestivalErrorMessage(error, fallback);
  const status = getApiErrorStatus(error);

  switch (code) {
    case FESTIVAL_ERROR_CODES.impact:
      return {
        kind: "impact",
        warnings: Array.isArray(details.warnings) ? details.warnings.filter(isImpactWarning) : [],
        message
      };
    case FESTIVAL_ERROR_CODES.changed:
      return { kind: "changed", currentVersion: toPositiveInt(details.currentVersion), message };
    case FESTIVAL_ERROR_CODES.duplicate:
      return { kind: "duplicate", existingId: toPositiveInt(details.existingId), message };
    case FESTIVAL_ERROR_CODES.invalid:
      return { kind: "invalid", field: toFormField(details.field), message };
    case FESTIVAL_ERROR_CODES.notEligible:
      return {
        kind: "notEligible",
        films: Array.isArray(details.films)
          ? details.films.filter(
              (item): item is FestivalIneligibleFilm => typeof asRecord(item).filmId === "number"
            )
          : [],
        message
      };
    case FESTIVAL_ERROR_CODES.unavailable:
      return { kind: "unavailable", message };
    case FESTIVAL_ERROR_CODES.permission:
      return { kind: "permission", message };
    case FESTIVAL_ERROR_CODES.notFound:
      return { kind: "notFound", message };
  }
  if (status === 404) return { kind: "notFound", message };
  if (status === 403) return { kind: "permission", message };
  return { kind: "other", message };
};

/* ---------- Xác nhận ảnh hưởng hiển thị (409 FESTIVAL_VISIBILITY_IMPACT) ---------- */

export type ImpactFlowResult<T> = { status: "done"; result: T } | { status: "cancelled" };

/**
 * Gửi thao tác; nếu backend trả 409 `FESTIVAL_VISIBILITY_IMPACT` thì hỏi người dùng (liệt kê phim/suất chiếu) và
 * gửi lại đúng thao tác đó với `acknowledgeImpact: true`. Lỗi khác ném ra cho nơi gọi xử lý.
 */
export const runWithImpactConfirmation = async <T>(
  send: (acknowledgeImpact: boolean) => Promise<T>,
  confirm: (warnings: FestivalImpactWarning[], message: string) => Promise<boolean>
): Promise<ImpactFlowResult<T>> => {
  try {
    return { status: "done", result: await send(false) };
  } catch (error) {
    const classified = classifyFestivalError(error, "");
    if (classified.kind !== "impact") throw error;
    const accepted = await confirm(classified.warnings, classified.message);
    if (!accepted) return { status: "cancelled" };
    return { status: "done", result: await send(true) };
  }
};

/** Một dòng mô tả ảnh hưởng của một phim. */
export const describeImpactWarning = (warning: FestivalImpactWarning) => {
  const screenings = `${warning.upcomingScreenings} suất sắp chiếu${
    warning.onSaleScreenings ? ` (${warning.onSaleScreenings} suất đang bán online)` : ""
  }`;
  const range = warning.nextScreeningAt
    ? `, từ ${formatScreeningAt(warning.nextScreeningAt)}${
        warning.lastScreeningAt && warning.lastScreeningAt !== warning.nextScreeningAt
          ? ` đến ${formatScreeningAt(warning.lastScreeningAt)}`
          : ""
      }`
    : "";
  const effect =
    warning.kind === "HIDDEN_NOW"
      ? "Phim sẽ không còn hiển thị trên trang Liên hoan phim ngay sau khi lưu"
      : `Phim chỉ còn hiển thị trên trang Liên hoan phim đến hết ngày ${formatDay(warning.displayUntil)}, trước suất chiếu cuối`;
  return `${screenings}${range}. ${effect}.`;
};

export const filmDisplayName = (film: { filmId: number; filmName: string | null }) =>
  `${film.filmName?.trim() || "Phim"} (#${film.filmId})`;
