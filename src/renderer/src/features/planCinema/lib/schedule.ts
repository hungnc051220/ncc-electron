// Hàm thuần của màn xếp lịch chiếu: thời gian, trùng giờ, đọc giờ nhập nhanh, màu phim.
import type { HolidayProps, PlanScreeningDetailProps } from "@shared/types";
import dayjs from "dayjs";

/** Quy tắc hiện có của màn hình: hai suất cùng phòng cách nhau ít nhất 5 phút. */
export const MIN_BREAK_MINUTES = 5;
export const SNAP_MINUTES = 5;

export type Screening = {
  id: number;
  raw: PlanScreeningDetailProps;
  planId: number;
  filmId: number;
  filmName: string;
  versionCode: string;
  duration: number;
  roomId: number;
  roomName: string;
  /** YYYY-MM-DD */
  date: string;
  /** Phút từ 00:00 của ngày chiếu. */
  start: number;
  end: number;
  online: boolean;
  /** Suất đã qua ngày (không xóa / sửa được, giống màn hiện tại). */
  isPastDay: boolean;
  conflictWith: Screening | null;
  /** Chỉ có ở suất của kế hoạch khác: tên kế hoạch đang giữ phòng. */
  planName?: string;
};
/** "Kẻ gác đêm (09:00–10:48)", kèm tên kế hoạch khi suất thuộc kế hoạch khác. */
export const blockLabel = (item: Screening) =>
  `${item.filmName} (${formatRange(item.start, item.end)})${item.planName ? ` của ${item.planName}` : ""}`;

export type SlotDraft = {
  filmId: number;
  roomId: number;
  date: string;
  start: number;
  /** Bán online riêng của suất (khi sao chép); bỏ trống thì theo lựa chọn chung. */
  online?: boolean;
};
export type SlotFilm = { id: number; name: string; versionCode: string; duration: number };
export type SlotConflict = { label: string };
export type PlannedSlot = SlotDraft & {
  key: string;
  film: SlotFilm;
  end: number;
  conflict: SlotConflict | null;
};

const pad = (value: number) => String(value).padStart(2, "0");

/** 1510 → "01:10" (giờ của ngày hôm sau). */
export const formatMinutes = (minutes: number) => {
  const inDay = ((minutes % 1440) + 1440) % 1440;
  return `${pad(Math.floor(inDay / 60))}:${pad(inDay % 60)}`;
};
export const formatEnd = (minutes: number) =>
  minutes >= 1440 ? `${formatMinutes(minutes)} (+1)` : formatMinutes(minutes);
export const formatRange = (start: number, end: number) =>
  `${formatMinutes(start)}–${formatMinutes(end)}`;
export const minutesOf = (value: string) => {
  const time = dayjs(value);
  return time.hour() * 60 + time.minute();
};
export const snap = (minutes: number, step = SNAP_MINUTES) => Math.round(minutes / step) * step;

const WEEKDAYS = ["CN", "T2", "T3", "T4", "T5", "T6", "T7"];
export const weekdayOf = (date: string) => WEEKDAYS[dayjs(date).day()];
export const formatDay = (date: string) => `${weekdayOf(date)} ${dayjs(date).format("DD/MM")}`;
export const formatFullDay = (date: string) =>
  `${weekdayOf(date)}, ${dayjs(date).format("DD/MM/YYYY")}`;
export const shiftDate = (date: string, days: number) =>
  dayjs(date).add(days, "day").format("YYYY-MM-DD");
/** Gom các ngày liền nhau thành khoảng `[từ, đến]` để đọc mỗi khoảng bằng một lần gọi. */
export const toDateRanges = (dates: string[]): [string, string][] => {
  const ranges: [string, string][] = [];
  [...new Set(dates)].sort().forEach((date) => {
    const last = ranges[ranges.length - 1];
    if (last && shiftDate(last[1], 1) === date) last[1] = date;
    else ranges.push([date, date]);
  });
  return ranges;
};
export const slotDateTime = (slot: Pick<SlotDraft, "date" | "start">) =>
  dayjs(`${slot.date}T00:00:00`).add(slot.start, "minute").format();
/** Tên phòng trong dữ liệu của rạp chỉ là số ("1", "12"): thêm chữ "Phòng" để không lẫn với số suất, số thứ tự. */
export const roomLabel = (name: string) => (/^\s*\d/.test(name) ? `Phòng ${name.trim()}` : name);
export const roomShort = (name: string) => name.replace(/^Phòng\s*/i, "P");

/** Hai khoảng giờ cùng phòng vi phạm giờ nghỉ tối thiểu. */
export const isTooClose = (
  left: { start: number; end: number },
  right: { start: number; end: number }
) => left.start < right.end + MIN_BREAK_MINUTES && right.start < left.end + MIN_BREAK_MINUTES;

export const toScreening = (raw: PlanScreeningDetailProps): Screening => {
  const date = dayjs(raw.projectDate).format("YYYY-MM-DD");
  const start = minutesOf(raw.projectTime);
  const duration = raw.filmInfo?.duration ?? 0;
  return {
    id: raw.id,
    raw,
    planId: raw.planCinemaId,
    filmId: raw.filmId,
    filmName: raw.filmInfo?.filmName ?? `#${raw.filmId}`,
    versionCode: raw.filmInfo?.versionCode ?? "",
    duration,
    roomId: raw.roomId,
    roomName: raw.roomInfo?.name ? roomLabel(raw.roomInfo.name) : `#${raw.roomId}`,
    date,
    start,
    end: start + duration,
    online: raw.isOnlineSelling === 1,
    isPastDay: dayjs().isAfter(dayjs(date), "day"),
    conflictWith: null
  };
};

export const slotGroupKey = (item: { date: string; roomId: number }) =>
  `${item.date}#${item.roomId}`;

/**
 * Đánh dấu các suất trùng giờ trong cùng phòng, cùng ngày. So với suất kết thúc muộn nhất phía trước nên một suất dài
 * đè lên nhiều suất sau vẫn được báo đủ.
 */
export const markConflicts = (items: Screening[]): Screening[] => {
  const groups = new Map<string, Screening[]>();
  items.forEach((item) => {
    const key = slotGroupKey(item);
    groups.set(key, [...(groups.get(key) ?? []), item]);
  });
  groups.forEach((group) => {
    group.sort((left, right) => left.start - right.start || left.id - right.id);
    let latest = group[0];
    group.slice(1).forEach((item) => {
      if (isTooClose(latest, item)) {
        item.conflictWith = latest;
        latest.conflictWith ??= item;
      }
      if (item.end > latest.end) latest = item;
    });
  });
  return items;
};

/** Suất đang chặn một khoảng giờ (bỏ qua các suất trong `ignoreIds`). */
export const findBlocking = (
  items: Screening[],
  slot: { date: string; roomId: number; start: number; end: number },
  ignoreIds: number[] = []
) =>
  items.find(
    (item) =>
      item.date === slot.date &&
      item.roomId === slot.roomId &&
      !ignoreIds.includes(item.id) &&
      isTooClose(item, slot)
  ) ?? null;

/** Kiểm tra cả lô: trùng với suất đã có và trùng lẫn nhau trong lô (suất nhập trước được giữ). */
export const planSlots = (
  drafts: SlotDraft[],
  films: Map<number, SlotFilm>,
  existing: Screening[]
): PlannedSlot[] => {
  const accepted: PlannedSlot[] = [];
  return drafts.flatMap((draft, index) => {
    const film = films.get(draft.filmId);
    if (!film) return [];
    const end = draft.start + film.duration;
    const blocking = findBlocking(existing, { ...draft, end });
    const sibling = accepted.find(
      (item) =>
        item.date === draft.date &&
        item.roomId === draft.roomId &&
        isTooClose(item, { ...draft, end })
    );
    const conflict = blocking
      ? { label: blockLabel(blocking) }
      : sibling
        ? { label: `suất ${formatRange(sibling.start, sibling.end)} vừa nhập` }
        : null;
    const planned: PlannedSlot = {
      ...draft,
      key: `${index}-${draft.date}-${draft.roomId}-${draft.start}`,
      film,
      end,
      conflict
    };
    if (!conflict) accepted.push(planned);
    return [planned];
  });
};

/** "9", "9h", "9h30", "930", "0930", "9:30", "9.30" → phút; `null` khi không đọc được. */
export const parseTime = (text: string): number | null => {
  const value = text.trim().toLowerCase();
  const separated = value.match(/^(\d{1,2})(?:[h:.](\d{0,2}))?$/);
  const compact = value.match(/^(\d{1,2})(\d{2})$/);
  const match =
    separated && (separated[2] !== undefined || value.length <= 2) ? separated : compact;
  if (!match) return null;
  const hour = Number(match[1]);
  const minute = Number(match[2] || 0);
  return hour < 24 && minute < 60 ? hour * 60 + minute : null;
};

/** Bảng màu phim lấy từ palette có sẵn của antd (blue, purple…), không tạo màu mới. */
const FILM_HUES = [
  "blue",
  "orange",
  "green",
  "magenta",
  "cyan",
  "purple",
  "gold",
  "volcano",
  "geekblue",
  "lime",
  "red",
  "yellow"
] as const;
const HUE_HEX: Record<(typeof FILM_HUES)[number], string> = {
  blue: "#1677ff",
  orange: "#fa8c16",
  green: "#52c41a",
  magenta: "#eb2f96",
  cyan: "#13c2c2",
  purple: "#722ed1",
  gold: "#faad14",
  volcano: "#fa541c",
  geekblue: "#2f54eb",
  lime: "#a0d911",
  red: "#f5222d",
  yellow: "#d4b106"
};
/** Quá 12 phim: vòng sau pha thêm màu chữ (đậm hơn ở nền sáng, nhạt hơn ở nền tối) để không trùng màu vòng đầu. */
export const filmColor = (index: number) => {
  const position = Math.max(0, index);
  const color = HUE_HEX[FILM_HUES[position % FILM_HUES.length]];
  return Math.floor(position / FILM_HUES.length) % 2
    ? `color-mix(in srgb, ${color} 50%, var(--app-text))`
    : color;
};

/** Tên phim bỏ phần trong ngoặc và nhãn độ tuổi cuối tên: "AVENGERS (3D) - T13" → "AVENGERS". */
const baseFilmName = (name: string) =>
  name
    .replace(/\([^()]*\)/g, " ")
    .replace(/\s*-\s*(?:P|K|C|T\d+)\s*$/i, "")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();
/**
 * Nhãn phân biệt các bản của cùng một phim ("INFINITY VISION", "LỒNG TIẾNG"), lấy từ phần trong ngoặc của tên. Chỉ có
 * khi danh sách có từ hai bản trở lên; bản 3D đã có nhãn riêng nên bỏ qua.
 */
export const filmEditions = (names: string[]): Map<string, string> => {
  const unique = [...new Set(names)];
  const counts = new Map<string, number>();
  unique.forEach((name) =>
    counts.set(baseFilmName(name), (counts.get(baseFilmName(name)) ?? 0) + 1)
  );
  return new Map(
    unique.flatMap((name) => {
      const edition = [...name.matchAll(/\(([^()]+)\)/g)].at(-1)?.[1].trim();
      return edition && !/^[23]D$/i.test(edition) && counts.get(baseFilmName(name))! > 1
        ? [[name, edition] as const]
        : [];
    })
  );
};

/** Nhãn ngày lễ / ngày không áp ưu đãi, bản đầy đủ và bản ngắn. */
export const dayBadge = (
  day?: Pick<HolidayProps, "isHoliday" | "holidayName" | "isPromotionExcluded">
) => {
  if (day?.isHoliday) return { text: day.holidayName ?? "Ngày lễ", short: "Lễ" };
  if (day?.isPromotionExcluded) return { text: "Ngày không áp ưu đãi", short: "Không ƯĐ" };
  return null;
};

/** Tìm không phân biệt dấu. */
export const normalizeText = (value: string) =>
  value
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();
export const includesText = (value: string, search: string) =>
  normalizeText(value).includes(normalizeText(search.trim()));
/** Tìm trong ô chọn: gõ không dấu vẫn ra ("mat ma" → "Mật mã sông Hồng"). */
export const searchOption = {
  filterOption: (input: string, option?: { title?: string; label?: unknown }) =>
    includesText(option?.title ?? String(option?.label ?? ""), input)
};
