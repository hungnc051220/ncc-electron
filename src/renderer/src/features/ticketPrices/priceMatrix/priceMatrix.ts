// Ma trận giá vé thường (phương án 7): chuyển danh sách cấu hình giá dạng phẳng thành cây
// Phiên bản → Loại ngày → Ca chiếu, cột là loại ghế. Chỉ đọc dữ liệu gốc, không sửa bản ghi nào.
import { compareNaturalText } from "@renderer/lib/utils";
import type { DayPartProps, SeatTypeProps, TicketPriceProps } from "@shared/types";
import dayjs from "dayjs";
import timezone from "dayjs/plugin/timezone";
import utc from "dayjs/plugin/utc";

dayjs.extend(utc);
dayjs.extend(timezone);

/** Backend đọc mọi ngày giá theo giờ Việt Nam (pricing-calendar.ts `PRICING_TIME_ZONE`). */
export const PRICING_TIME_ZONE = "Asia/Ho_Chi_Minh";

/** `default`: giá có `pricingDate = null`; `date`: giá riêng của đúng một ngày chiếu. */
export type PriceViewMode = "default" | "date";

/**
 * Nhóm giá của khung giờ (`DayPart.DateTypeId`). Backend: 2 là nhóm giá cuối tuần và ngày lễ chọn
 * "Giá ngày lễ" (`PRICING_DATE_TYPE_HOLIDAY`); 1 là ngày thường.
 */
export const DATE_TYPE_LABELS: Record<number, string> = {
  1: "Ngày thường",
  2: "Cuối tuần / Ngày lễ"
};

export const getDateTypeLabel = (dateTypeId: number) =>
  DATE_TYPE_LABELS[dateTypeId] ??
  (dateTypeId > 0 ? `Loại ngày ${dateTypeId}` : "Chưa rõ loại ngày");

/** Ngày áp dụng (YYYY-MM-DD theo giờ VN) như backend `toPricingDay`; `null` là giá mặc định. */
export const toPricingDay = (value?: string | null): string | null => {
  if (!value) return null;
  const parsed = dayjs(value);
  return parsed.isValid() ? parsed.tz(PRICING_TIME_ZONE).format("YYYY-MM-DD") : null;
};

export const formatPricingDay = (day: string) => dayjs(day).format("DD/MM/YYYY");

// ---------- Sắp xếp theo nghiệp vụ ----------

const normalize = (value?: string | null) =>
  (value ?? "").trim().toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d");

const VERSION_PRIORITY = ["2d", "3d"];

/** Mã phiên bản của bản ghi; backend bắt buộc có, phòng thủ dữ liệu cũ thiếu mã. */
export const versionOf = (record: Pick<TicketPriceProps, "versionCode">) =>
  record.versionCode ?? "";

/** 2D → 3D → các phiên bản khác theo thứ tự tự nhiên (4DX, IMAX…). */
export const compareVersionCodes = (left: string, right: string) => {
  const rank = (code: string) => {
    const index = VERSION_PRIORITY.indexOf(normalize(code));
    return index === -1 ? VERSION_PRIORITY.length : index;
  };
  return rank(left) - rank(right) || compareNaturalText(left, right) || left.localeCompare(right);
};

/** Ngày thường (1) → Cuối tuần / Ngày lễ (2) → loại khác theo id; chưa rõ (0) cuối cùng. */
export const compareDateTypeIds = (left: number, right: number) => {
  const rank = (id: number) => (id > 0 ? id : Number.MAX_SAFE_INTEGER);
  return rank(left) - rank(right);
};

const TIME_PATTERN = /(\d{1,2}):(\d{2})/;

/** "HH:mm[:ss]" → phút trong ngày; không đọc được → cuối danh sách. */
export const toMinuteOfDay = (value?: string | null) => {
  const match = TIME_PATTERN.exec(value ?? "");
  if (!match) return Number.MAX_SAFE_INTEGER;
  return Number(match[1]) * 60 + Number(match[2]);
};

export interface MatrixDaypart {
  id: number;
  name: string;
  dateTypeId: number;
  fromTime?: string;
  toTime?: string;
  /** Khung giờ đã xóa hoặc không còn trong danh mục nhưng vẫn có bản ghi giá trỏ tới. */
  missing?: boolean;
}

/** Ca chiếu theo giờ bắt đầu thực tế, rồi giờ kết thúc, rồi id (ổn định). */
export const compareDayparts = (left: MatrixDaypart, right: MatrixDaypart) =>
  toMinuteOfDay(left.fromTime) - toMinuteOfDay(right.fromTime) ||
  toMinuteOfDay(left.toTime) - toMinuteOfDay(right.toTime) ||
  left.id - right.id;

export const formatTimeRange = (daypart: Pick<MatrixDaypart, "fromTime" | "toTime">) => {
  const short = (value?: string) => TIME_PATTERN.exec(value ?? "")?.[0].padStart(5, "0");
  const from = short(daypart.fromTime);
  const to = short(daypart.toTime);
  return from && to ? `${from} – ${to}` : (from ?? to ?? "");
};

export interface SeatColumn {
  positionId: number;
  name: string;
  positionCode?: string;
  color?: string;
}

/**
 * Hạng ưu tiên của loại ghế: Ghế thường → VIP → Ghế đôi → Hạng A, B, C, D… → loại khác. Mã ghế không
 * thống nhất giữa các môi trường (T/THUONG, V/VIP, DOI…) nên xét cả mã lẫn tên; định danh cột luôn là id.
 */
export const getSeatRank = (seat: Pick<SeatColumn, "name" | "positionCode">) => {
  const name = normalize(seat.name);
  const code = normalize(seat.positionCode);
  const tier = /^hang\s*([a-z])$/.exec(name);
  if (tier) return 10 + tier[1].charCodeAt(0) - 97;
  if (/\bdoi\b|couple|double/.test(name) || ["doi", "couple", "double"].includes(code)) return 2;
  if (/\bvip\b/.test(name) || ["v", "vip"].includes(code)) return 1;
  if (/\bthuong\b|standard|normal/.test(name) || ["t", "thuong", "normal", "std"].includes(code)) {
    return 0;
  }
  return 100;
};

export const compareSeatColumns = (left: SeatColumn, right: SeatColumn) =>
  getSeatRank(left) - getSeatRank(right) ||
  compareNaturalText(left.name, right.name) ||
  left.positionId - right.positionId;

// ---------- Cấu trúc cây hiển thị ----------

export interface PriceCellData {
  key: string;
  versionCode: string;
  daypartId: number;
  positionId: number;
  /** Mọi bản ghi của ô (cùng phiên bản, ca chiếu, loại ghế và ngày áp dụng), bản đang áp dụng đứng đầu. */
  records: TicketPriceProps[];
  /** Bản backend chọn khi tính giá: cùng mức ưu tiên ngày thì `id` lớn nhất thắng. */
  effective: TicketPriceProps;
}

interface BaseRow {
  key: string;
  versionCode: string;
  recordCount: number;
}

export interface VersionRow extends BaseRow {
  kind: "version";
  children: DateTypeRow[];
}

export interface DateTypeRow extends BaseRow {
  kind: "dateType";
  dateTypeId: number;
  children: DaypartRow[];
}

export interface DaypartRow extends BaseRow {
  kind: "daypart";
  dateTypeId: number;
  daypart: MatrixDaypart;
  cells: Record<number, PriceCellData>;
}

export type PriceMatrixRow = VersionRow | DateTypeRow | DaypartRow;

export interface PriceMatrixFilters {
  versionCodes?: string[];
  dateTypeIds?: number[];
  positionIds?: number[];
}

export interface BuildPriceMatrixInput {
  records: TicketPriceProps[];
  dayparts?: DayPartProps[];
  seatTypes?: SeatTypeProps[];
  mode: PriceViewMode;
  /** YYYY-MM-DD, bắt buộc khi `mode = "date"`. */
  pricingDay?: string | null;
  filters?: PriceMatrixFilters;
}

export interface PriceMatrix {
  rows: VersionRow[];
  seatColumns: SeatColumn[];
  /** Khóa các hàng nhóm (phiên bản, loại ngày) để điều khiển mở/thu gọn. */
  versionKeys: string[];
  groupKeys: string[];
  /** Số bản ghi hiển thị trong ma trận (sau bộ lọc). */
  visibleRecordCount: number;
  /** Số ô có nhiều hơn một bản ghi. */
  duplicateCellCount: number;
}

export const getCellKey = (versionCode: string, daypartId: number, positionId: number) =>
  `${versionCode}|${daypartId}|${positionId}`;

const versionRowKey = (versionCode: string) => `v:${versionCode}`;
const dateTypeRowKey = (versionCode: string, dateTypeId: number) =>
  `v:${versionCode}|dt:${dateTypeId}`;
const daypartRowKey = (versionCode: string, daypartId: number) =>
  `v:${versionCode}|dp:${daypartId}`;

/** Bản ghi thuộc chế độ xem: mặc định = không có ngày; theo ngày = đúng ngày chọn (giờ VN). */
export const isInView = (
  record: TicketPriceProps,
  mode: PriceViewMode,
  pricingDay?: string | null
) => {
  const day = toPricingDay(record.pricingDate);
  return mode === "default" ? day === null : !!pricingDay && day === pricingDay;
};

/** Bản đang áp dụng đứng đầu: `id` giảm dần (backend `shouldReplacePricing`, cùng mức ưu tiên ngày). */
const byEffectiveFirst = (left: TicketPriceProps, right: TicketPriceProps) =>
  (right.id || 0) - (left.id || 0);

/** Gom bản ghi theo ô; không bỏ bản ghi nào kể cả khi trùng cấu hình. */
export const groupCells = (records: TicketPriceProps[]) => {
  const cells = new Map<string, PriceCellData>();
  records.forEach((record) => {
    const versionCode = versionOf(record);
    const key = getCellKey(versionCode, record.daypartId, record.positionId);
    const cell = cells.get(key);
    if (cell) {
      cell.records.push(record);
    } else {
      cells.set(key, {
        key,
        versionCode,
        daypartId: record.daypartId,
        positionId: record.positionId,
        records: [record],
        effective: record
      });
    }
  });
  cells.forEach((cell) => {
    cell.records.sort(byEffectiveFirst);
    cell.effective = cell.records[0];
  });
  return cells;
};

/** Giá mặc định đang áp dụng của từng ô, dùng làm gợi ý khi xem giá theo ngày. */
export const buildDefaultPriceLookup = (records: TicketPriceProps[]) =>
  groupCells(records.filter((record) => toPricingDay(record.pricingDate) === null));

export interface PricingDayOption {
  day: string;
  count: number;
}

/** Các ngày đã có giá riêng, tăng dần. */
export const listPricingDays = (records: TicketPriceProps[]): PricingDayOption[] => {
  const counts = new Map<string, number>();
  records.forEach((record) => {
    const day = toPricingDay(record.pricingDate);
    if (day) counts.set(day, (counts.get(day) ?? 0) + 1);
  });
  return [...counts.entries()]
    .map(([day, count]) => ({ day, count }))
    .sort((left, right) => left.day.localeCompare(right.day));
};

/** Ngày mở mặc định: ngày có cấu hình gần nhất từ hôm nay, không có thì ngày muộn nhất. */
export const pickDefaultPricingDay = (days: PricingDayOption[], today: string) =>
  days.find((option) => option.day >= today)?.day ?? days.at(-1)?.day ?? null;

const toMatrixDaypart = (daypart: DayPartProps, missing = false): MatrixDaypart => ({
  id: daypart.id,
  name: daypart.name,
  dateTypeId: Number(daypart.dateTypeId) || 0,
  fromTime: daypart.fromTime,
  toTime: daypart.toTime,
  missing
});

const toSeatColumn = (seat: SeatTypeProps): SeatColumn => ({
  positionId: seat.id,
  name: seat.name,
  positionCode: seat.positionCode,
  color: seat.color
});

/** Danh sách phiên bản: mọi `versionCode` có trong dữ liệu (cả giá mặc định và giá theo ngày). */
export const listVersionCodes = (records: TicketPriceProps[]) =>
  [...new Set(records.map(versionOf))].sort(compareVersionCodes);

/**
 * Ca chiếu hiển thị: danh mục khung giờ chưa xóa, cộng khung giờ mà bản ghi trong chế độ xem đang trỏ
 * tới nhưng không còn trong danh mục (không làm mất bản ghi).
 */
export const collectDayparts = (viewRecords: TicketPriceProps[], dayparts: DayPartProps[] = []) => {
  const map = new Map<number, MatrixDaypart>();
  dayparts
    .filter((item) => !item.deleted)
    .forEach((item) => map.set(item.id, toMatrixDaypart(item)));
  viewRecords.forEach((record) => {
    if (map.has(record.daypartId)) return;
    map.set(
      record.daypartId,
      record.daypart
        ? toMatrixDaypart({ ...record.daypart, id: record.daypartId }, true)
        : {
            id: record.daypartId,
            name: `Ca chiếu #${record.daypartId}`,
            dateTypeId: 0,
            missing: true
          }
    );
  });
  return [...map.values()];
};

/**
 * Cột loại ghế: loại ghế là ghế thật (`isSeat`) chưa xóa trong danh mục, cộng mọi loại ghế có bản ghi
 * giá (kể cả đã xóa/không còn trong danh mục). Cột giống nhau ở mọi phiên bản và mọi chế độ xem.
 */
export const collectSeatColumns = (
  records: TicketPriceProps[],
  seatTypes: SeatTypeProps[] = []
) => {
  const map = new Map<number, SeatColumn>();
  seatTypes
    .filter((seat) => !seat.deleted && seat.isSeat !== false)
    .forEach((seat) => map.set(seat.id, toSeatColumn(seat)));
  records.forEach((record) => {
    if (map.has(record.positionId)) return;
    const known = seatTypes.find((seat) => seat.id === record.positionId);
    const source = known ?? record.position;
    map.set(
      record.positionId,
      source
        ? toSeatColumn({ ...source, id: record.positionId })
        : { positionId: record.positionId, name: `Loại ghế #${record.positionId}` }
    );
  });
  return [...map.values()].sort(compareSeatColumns);
};

const includes = <T>(selected: T[] | undefined, value: T) =>
  !selected || selected.length === 0 || selected.includes(value);

export const buildPriceMatrix = ({
  records,
  dayparts,
  seatTypes,
  mode,
  pricingDay,
  filters = {}
}: BuildPriceMatrixInput): PriceMatrix => {
  const viewRecords = records.filter((record) => isInView(record, mode, pricingDay));
  const seatColumns = collectSeatColumns(records, seatTypes).filter((column) =>
    includes(filters.positionIds, column.positionId)
  );
  const visiblePositionIds = new Set(seatColumns.map((column) => column.positionId));
  const versionCodes = listVersionCodes(records).filter((code) =>
    includes(filters.versionCodes, code)
  );
  const matrixDayparts = collectDayparts(viewRecords, dayparts)
    .filter((daypart) => includes(filters.dateTypeIds, daypart.dateTypeId))
    .sort(compareDayparts);
  const dateTypeIds = [...new Set(matrixDayparts.map((daypart) => daypart.dateTypeId))].sort(
    compareDateTypeIds
  );
  const cells = groupCells(viewRecords);

  const versionKeys: string[] = [];
  const groupKeys: string[] = [];
  let visibleRecordCount = 0;
  let duplicateCellCount = 0;

  const rows = versionCodes.map<VersionRow>((versionCode) => {
    const children = dateTypeIds.map<DateTypeRow>((dateTypeId) => {
      const daypartRows = matrixDayparts
        .filter((daypart) => daypart.dateTypeId === dateTypeId)
        .map<DaypartRow>((daypart) => {
          const rowCells: Record<number, PriceCellData> = {};
          let recordCount = 0;
          visiblePositionIds.forEach((positionId) => {
            const cell = cells.get(getCellKey(versionCode, daypart.id, positionId));
            if (!cell) return;
            rowCells[positionId] = cell;
            recordCount += cell.records.length;
            if (cell.records.length > 1) duplicateCellCount += 1;
          });
          visibleRecordCount += recordCount;
          return {
            kind: "daypart",
            key: daypartRowKey(versionCode, daypart.id),
            versionCode,
            dateTypeId,
            daypart,
            cells: rowCells,
            recordCount
          };
        });
      const key = dateTypeRowKey(versionCode, dateTypeId);
      groupKeys.push(key);
      return {
        kind: "dateType",
        key,
        versionCode,
        dateTypeId,
        children: daypartRows,
        recordCount: daypartRows.reduce((sum, row) => sum + row.recordCount, 0)
      };
    });
    const key = versionRowKey(versionCode);
    versionKeys.push(key);
    groupKeys.push(key);
    return {
      kind: "version",
      key,
      versionCode,
      children,
      recordCount: children.reduce((sum, row) => sum + row.recordCount, 0)
    };
  });

  return { rows, seatColumns, versionKeys, groupKeys, visibleRecordCount, duplicateCellCount };
};
