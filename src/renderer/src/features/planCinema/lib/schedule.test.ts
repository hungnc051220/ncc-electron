import { describe, expect, it } from "vitest";
import { DATE, FILMS, screening } from "../testUtils";
import {
  filmColor,
  filmEditions,
  findBlocking,
  formatEnd,
  formatMinutes,
  includesText,
  isTooClose,
  markConflicts,
  parseTime,
  planSlots,
  roomLabel,
  roomShort,
  slotDateTime,
  toDateRanges,
  type SlotDraft
} from "./schedule";

const films = new Map(FILMS.map((film) => [film.id, film]));
const slot = (start: number, extra: Partial<SlotDraft> = {}): SlotDraft => ({
  filmId: 1,
  roomId: 1,
  date: DATE,
  start,
  ...extra
});

describe("tên phòng", () => {
  it.each([
    ["1", "Phòng 1", "P1"],
    ["12", "Phòng 12", "P12"],
    ["Phòng 3", "Phòng 3", "P3"],
    ["Nhà hát Star Galaxy", "Nhà hát Star Galaxy", "Nhà hát Star Galaxy"]
  ])("%s → %s, viết tắt %s", (name, label, short) => {
    expect(roomLabel(name)).toBe(label);
    expect(roomShort(roomLabel(name))).toBe(short);
  });
});

describe("phân biệt phim", () => {
  it("24 phim đầu không trùng màu", () => {
    expect(new Set(Array.from({ length: 24 }, (_, index) => filmColor(index))).size).toBe(24);
  });

  it("chỉ gắn nhãn khi có nhiều bản của cùng một phim, bỏ qua 3D", () => {
    const editions = filmEditions([
      "AVENGERS: NGÀY TẬN THẾ - T13",
      "AVENGERS: NGÀY TẬN THẾ (3D) - T13",
      "AVENGERS: NGÀY TẬN THẾ (INFINITY VISION) - T13",
      "PHIM ANGRY BIRDS 3-P (LỒNG TIẾNG)",
      "PHIM ANGRY BIRDS 3-P (PHỤ ĐỀ)",
      "MUÔNG THÚ BÁNH QUY-P (LỒNG TIẾNG)"
    ]);
    expect(Object.fromEntries(editions)).toEqual({
      "AVENGERS: NGÀY TẬN THẾ (INFINITY VISION) - T13": "INFINITY VISION",
      "PHIM ANGRY BIRDS 3-P (LỒNG TIẾNG)": "LỒNG TIẾNG",
      "PHIM ANGRY BIRDS 3-P (PHỤ ĐỀ)": "PHỤ ĐỀ"
    });
  });
});

describe("giờ chiếu", () => {
  it.each([
    ["9", 540],
    ["9h", 540],
    ["9h30", 570],
    ["9:05", 545],
    ["14.30", 870],
    ["930", 570],
    ["0930", 570],
    ["2359", 1439]
  ])("đọc %s", (text, minutes) => expect(parseTime(text)).toBe(minutes));

  it.each(["", "abc", "24h", "9h60", "12345", "9h3x"])("không nhận %s", (text) =>
    expect(parseTime(text)).toBeNull()
  );

  it("giờ kết thúc qua nửa đêm ghi rõ ngày hôm sau", () => {
    expect(formatMinutes(1510)).toBe("01:10");
    expect(formatEnd(1510)).toBe("01:10 (+1)");
    expect(formatEnd(600)).toBe("10:00");
  });

  it("gửi giờ chiếu kèm múi giờ, giữ nguyên ngày và giờ địa phương", () => {
    expect(slotDateTime(slot(19 * 60 + 5))).toMatch(/^2099-01-05T19:05:00([+-]\d{2}:\d{2}|Z)$/);
  });
});

describe("trùng giờ", () => {
  it("hai suất cùng phòng phải cách nhau ít nhất 5 phút", () => {
    expect(isTooClose({ start: 540, end: 640 }, { start: 644, end: 700 })).toBe(true);
    expect(isTooClose({ start: 540, end: 640 }, { start: 645, end: 700 })).toBe(false);
  });

  it("một suất dài đè nhiều suất phía sau thì mọi suất đều được đánh dấu", () => {
    const long = screening(1, "09:00", { filmId: 2 });
    const first = screening(2, "09:10", {
      filmInfo: { filmName: "Ngắn", duration: 20 } as never
    });
    const second = screening(3, "10:00", {
      filmInfo: { filmName: "Ngắn", duration: 20 } as never
    });
    const free = screening(4, "14:00");
    markConflicts([second, free, long, first]);
    expect(first.conflictWith?.id).toBe(1);
    expect(second.conflictWith?.id).toBe(1);
    expect(long.conflictWith?.id).toBe(2);
    expect(free.conflictWith).toBeNull();
  });

  it("khác phòng hoặc khác ngày thì không trùng", () => {
    const items = markConflicts([
      screening(1, "09:00"),
      screening(2, "09:00", { roomId: 2 }),
      screening(3, "09:00", { projectDate: "2099-01-06" })
    ]);
    expect(items.every((item) => item.conflictWith === null)).toBe(true);
  });

  it("dời suất không tự trùng với chính nó", () => {
    const item = screening(1, "09:00");
    const target = { date: DATE, roomId: 1, start: 560, end: 660 };
    expect(findBlocking([item], target)?.id).toBe(1);
    expect(findBlocking([item], target, [1])).toBeNull();
  });

  it("lô nhiều suất: trùng suất đã có và trùng lẫn nhau, suất nhập trước được giữ", () => {
    const other = { ...screening(9, "09:00", { planCinemaId: 2 }), planName: "Tuần phim" };
    const planned = planSlots([slot(560), slot(700), slot(750), slot(810)], films, [other]);
    expect(planned.map((item) => item.conflict?.label ?? null)).toEqual([
      "Kẻ gác đêm (09:00–10:40) của Tuần phim",
      null,
      "suất 11:40–13:20 vừa nhập",
      null
    ]);
  });

  it("bỏ suất của phim không có trong kế hoạch", () => {
    expect(planSlots([slot(540, { filmId: 99 })], films, [])).toEqual([]);
  });
});

it("gom ngày liền nhau thành khoảng, qua cả tháng", () => {
  expect(toDateRanges(["2027-02-01", "2027-01-31", "2027-02-05", "2027-01-31"])).toEqual([
    ["2027-01-31", "2027-02-01"],
    ["2027-02-05", "2027-02-05"]
  ]);
});

it("tìm không dấu", () => {
  expect(includesText("Đại dương xanh", "dai DUONG")).toBe(true);
  expect(includesText("Kẻ gác đêm", "ngày")).toBe(false);
});
