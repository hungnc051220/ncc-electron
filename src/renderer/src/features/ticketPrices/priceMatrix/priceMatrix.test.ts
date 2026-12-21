import type { DayPartProps, SeatTypeProps, TicketPriceProps } from "@shared/types";
import { describe, expect, it } from "vitest";
import {
  buildDefaultPriceLookup,
  buildPriceMatrix,
  collectSeatColumns,
  compareVersionCodes,
  getCellKey,
  getSeatRank,
  listPricingDays,
  pickDefaultPricingDay,
  toPricingDay,
  type DaypartRow,
  type VersionRow
} from "./priceMatrix";

const daypart = (
  id: number,
  dateTypeId: number,
  name: string,
  fromTime: string,
  toTime: string
): DayPartProps => ({ id, dateTypeId, name, fromTime, toTime, deleted: false }) as DayPartProps;

const seat = (id: number, name: string, positionCode: string, extra: Partial<SeatTypeProps> = {}) =>
  ({ id, name, positionCode, isSeat: true, deleted: false, ...extra }) as SeatTypeProps;

// Thứ tự cố tình lộn xộn so với nghiệp vụ.
const DAYPARTS = [
  daypart(14, 2, "Sau 23h", "23:00:00", "23:59:00"),
  daypart(11, 1, "Từ 17h đến trước 23h", "17:00:00", "22:59:00"),
  daypart(13, 2, "Trước 12h", "08:00:00", "11:59:00"),
  daypart(10, 1, "Từ 12h đến trước 17h", "12:00:00", "16:59:00"),
  daypart(9, 1, "Trước 12h", "08:00:00", "11:59:00")
];

const SEATS = [
  seat(7, "Hạng B", "B"),
  seat(9, "Ghế đôi", "DOI"),
  seat(5, "Hạng A", "A"),
  seat(2, "Ghế VIP", "V"),
  seat(1, "Ghế thường", "T"),
  seat(8, "Hạng D", "HD"),
  seat(6, "Hạng C", "HC"),
  seat(20, "Lối đi", "LD", { isSeat: false })
];

let nextId = 100;
const price = (
  versionCode: string,
  daypartId: number,
  positionId: number,
  value: number,
  extra: Partial<TicketPriceProps> = {}
): TicketPriceProps =>
  ({
    id: nextId++,
    versionCode,
    daypartId,
    positionId,
    price: value,
    daypart: DAYPARTS.find((item) => item.id === daypartId),
    position: SEATS.find((item) => item.id === positionId),
    ...extra
  }) as TicketPriceProps;

const daypartRows = (version: VersionRow) =>
  version.children.flatMap((group) => group.children) as DaypartRow[];

const countCellRecords = (rows: VersionRow[]) =>
  rows
    .flatMap(daypartRows)
    .reduce(
      (sum, row) => sum + Object.values(row.cells).reduce((s, cell) => s + cell.records.length, 0),
      0
    );

describe("sorting", () => {
  it("orders versions 2D → 3D → the rest naturally", () => {
    expect(["IMAX", "3D", "4DX", "2D"].sort(compareVersionCodes)).toEqual([
      "2D",
      "3D",
      "4DX",
      "IMAX"
    ]);
  });

  it("orders seat types normal → VIP → double → tier A–D → others, whatever the code", () => {
    const columns = collectSeatColumns([], [...SEATS, seat(30, "Ghế sweetbox", "SB")]);
    expect(columns.map((column) => column.name)).toEqual([
      "Ghế thường",
      "Ghế VIP",
      "Ghế đôi",
      "Hạng A",
      "Hạng B",
      "Hạng C",
      "Hạng D",
      "Ghế sweetbox"
    ]);
    expect(getSeatRank({ name: "Ghế thường", positionCode: "THUONG" })).toBe(0);
    expect(getSeatRank({ name: "Couple", positionCode: "DOI" })).toBe(2);
  });
});

describe("buildPriceMatrix", () => {
  const records = [
    price("3D", 10, 1, 90000),
    price("2D", 11, 2, 85000),
    price("2D", 9, 1, 55000),
    price("2D", 13, 1, 70000),
    price("2D", 10, 5, 650000),
    price("2D", 10, 1, 70000),
    price("2D", 9, 2, 65000)
  ];

  const build = (overrides: Partial<Parameters<typeof buildPriceMatrix>[0]> = {}) =>
    buildPriceMatrix({
      records,
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "default",
      ...overrides
    });

  it("groups version → date type → daypart in business order, all in one tree", () => {
    const { rows } = build();

    expect(rows.map((row) => row.versionCode)).toEqual(["2D", "3D"]);
    expect(rows[0].children.map((row) => row.dateTypeId)).toEqual([1, 2]);
    expect(rows[0].children[0].children.map((row) => row.daypart.id)).toEqual([9, 10, 11]);
    expect(rows[0].children[1].children.map((row) => row.daypart.id)).toEqual([13, 14]);
    // 3D cũng có đủ khung giờ để thêm giá từ ô trống.
    expect(daypartRows(rows[1])).toHaveLength(5);
  });

  it("builds unique, stable row keys", () => {
    const keys = build().rows.flatMap((version) => [
      version.key,
      ...version.children.flatMap((group) => [group.key, ...group.children.map((row) => row.key)])
    ]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(build().rows.map((row) => row.key)).toEqual(["v:2D", "v:3D"]);
  });

  it("generates one shared set of seat columns from the catalogue, hiding non-seat positions", () => {
    const { seatColumns } = build();
    expect(seatColumns.map((column) => column.positionId)).toEqual([1, 2, 9, 5, 7, 6, 8]);
  });

  it("adds a column for a seat type that only exists in the price data", () => {
    const extra = price("2D", 9, 44, 120000, {
      position: { id: 44, name: "Ghế giường nằm", positionCode: "GN" } as SeatTypeProps
    });
    const { seatColumns, rows } = build({ records: [...records, extra] });
    expect(seatColumns.at(-1)).toMatchObject({ positionId: 44, name: "Ghế giường nằm" });
    expect(daypartRows(rows[0])[0].cells[44].effective.price).toBe(120000);
  });

  it("leaves a missing price as an empty cell, never 0", () => {
    const row = daypartRows(build().rows[0])[0];
    expect(row.cells[9]).toBeUndefined();
    expect(row.cells[1].effective.price).toBe(55000);
  });

  it("keeps every record of the view in exactly one cell", () => {
    const matrix = build();
    expect(countCellRecords(matrix.rows)).toBe(records.length);
    expect(matrix.visibleRecordCount).toBe(records.length);
    expect(matrix.rows[0].recordCount).toBe(6);
  });

  it("keeps records pointing at a deleted daypart or unknown seat type", () => {
    const orphan = price("2D", 99, 1, 40000, {
      daypart: { id: 99, name: "Suất đêm", dateTypeId: 1, fromTime: "00:30:00" } as DayPartProps
    });
    const matrix = build({ records: [...records, orphan] });
    const rows = daypartRows(matrix.rows[0]);
    const row = rows.find((item) => item.daypart.id === 99);
    expect(row?.daypart.missing).toBe(true);
    expect(row?.cells[1].effective.price).toBe(40000);
    // Sắp theo giờ bắt đầu: 00:30 đứng đầu nhóm Ngày thường.
    expect(matrix.rows[0].children[0].children[0].daypart.id).toBe(99);
    expect(countCellRecords(matrix.rows)).toBe(records.length + 1);
  });

  it("filters versions, date types and seat types", () => {
    const matrix = build({ filters: { versionCodes: ["3D"], dateTypeIds: [1], positionIds: [1] } });
    expect(matrix.rows.map((row) => row.versionCode)).toEqual(["3D"]);
    expect(matrix.rows[0].children.map((row) => row.dateTypeId)).toEqual([1]);
    expect(matrix.seatColumns.map((column) => column.positionId)).toEqual([1]);
    expect(matrix.visibleRecordCount).toBe(1);
  });

  it("lists group keys for expand/collapse", () => {
    const matrix = build();
    expect(matrix.versionKeys).toEqual(["v:2D", "v:3D"]);
    expect(matrix.groupKeys).toEqual(
      expect.arrayContaining(["v:2D", "v:2D|dt:1", "v:2D|dt:2", "v:3D", "v:3D|dt:1"])
    );
  });

  it("still renders priced cells without the catalogues", () => {
    const matrix = buildPriceMatrix({ records, mode: "default" });
    expect(matrix.seatColumns.map((column) => column.positionId)).toEqual([1, 2, 5]);
    expect(countCellRecords(matrix.rows)).toBe(records.length);
  });
});

describe("duplicates", () => {
  it("keeps all duplicates and marks the highest id as effective (backend rule)", () => {
    const first = price("2D", 9, 1, 55000, { id: 501 });
    const latest = price("2D", 9, 1, 60000, { id: 502 });
    const older = price("2D", 9, 1, 50000, { id: 400 });
    const matrix = buildPriceMatrix({
      records: [first, latest, older],
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "default"
    });
    const cell = daypartRows(matrix.rows[0])[0].cells[1];
    expect(cell.records.map((record) => record.id)).toEqual([502, 501, 400]);
    expect(cell.effective.price).toBe(60000);
    expect(matrix.duplicateCellCount).toBe(1);
    expect(matrix.visibleRecordCount).toBe(3);
  });
});

describe("pricing date", () => {
  // 01/01/2027 00:00 giờ VN được lưu dưới dạng UTC của ngày hôm trước.
  const DAY_A = "2026-12-31T17:00:00.000Z";
  const DAY_B = "2027-01-05T05:00:00.000Z";
  const defaultPrice = price("2D", 9, 1, 55000);
  const dayA = price("2D", 9, 1, 99000, { pricingDate: DAY_A });
  const dayA2 = price("2D", 9, 2, 120000, { pricingDate: DAY_A });
  const dayB = price("3D", 10, 1, 88000, { pricingDate: DAY_B });
  const records = [defaultPrice, dayA, dayA2, dayB];

  it("reads the applied day in Vietnam time like the backend", () => {
    expect(toPricingDay(DAY_A)).toBe("2027-01-01");
    expect(toPricingDay(null)).toBeNull();
    expect(toPricingDay(undefined)).toBeNull();
  });

  it("shows only prices without a date in the default view", () => {
    const matrix = buildPriceMatrix({
      records,
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "default"
    });
    expect(matrix.visibleRecordCount).toBe(1);
    expect(daypartRows(matrix.rows[0])[0].cells[1].effective.price).toBe(55000);
  });

  it("shows only the prices of the selected day, never the default ones", () => {
    const matrix = buildPriceMatrix({
      records,
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "date",
      pricingDay: "2027-01-01"
    });
    const row = daypartRows(matrix.rows[0])[0];
    expect(row.cells[1].effective.price).toBe(99000);
    expect(row.cells[2].effective.price).toBe(120000);
    expect(matrix.visibleRecordCount).toBe(2);
    // 3D vẫn có hàng (không có giá ngày này) để thêm giá riêng.
    expect(matrix.rows.map((item) => item.versionCode)).toEqual(["2D", "3D"]);
    expect(matrix.rows[1].recordCount).toBe(0);
  });

  it("does not apply a dated price to another day", () => {
    const matrix = buildPriceMatrix({
      records,
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "date",
      pricingDay: "2027-01-02"
    });
    expect(matrix.visibleRecordCount).toBe(0);
  });

  it("shows nothing in the date view until a day is chosen", () => {
    const matrix = buildPriceMatrix({
      records,
      dayparts: DAYPARTS,
      seatTypes: SEATS,
      mode: "date"
    });
    expect(matrix.visibleRecordCount).toBe(0);
  });

  it("lists configured days with their counts and picks the next upcoming one", () => {
    const days = listPricingDays(records);
    expect(days).toEqual([
      { day: "2027-01-01", count: 2 },
      { day: "2027-01-05", count: 1 }
    ]);
    expect(pickDefaultPricingDay(days, "2027-01-02")).toBe("2027-01-05");
    expect(pickDefaultPricingDay(days, "2027-02-01")).toBe("2027-01-05");
    expect(pickDefaultPricingDay([], "2027-02-01")).toBeNull();
  });

  it("every record belongs to exactly one view (no loss between default and dated)", () => {
    const viewTotal =
      buildPriceMatrix({ records, mode: "default" }).visibleRecordCount +
      listPricingDays(records).reduce(
        (sum, { day }) =>
          sum + buildPriceMatrix({ records, mode: "date", pricingDay: day }).visibleRecordCount,
        0
      );
    expect(viewTotal).toBe(records.length);
  });

  it("exposes the default price used as fallback for an empty dated cell", () => {
    const lookup = buildDefaultPriceLookup(records);
    expect(lookup.get(getCellKey("2D", 9, 1))?.effective.price).toBe(55000);
    expect(lookup.get(getCellKey("2D", 9, 2))).toBeUndefined();
  });
});
