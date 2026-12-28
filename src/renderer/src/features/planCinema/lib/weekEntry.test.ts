import { describe, expect, it } from "vitest";
import { parseCellEntry } from "./weekEntry";

const rooms = [1, 2, 3, 10].map((number) => ({ id: number * 100, name: `Phòng ${number}` }));

describe("nhập nhanh trong ô Bảng tuần", () => {
  it("nhiều suất và khoảng phòng", () => {
    expect(parseCellEntry("9h30 p3, 14:00 p1-3; 20h phòng 10", rooms)).toEqual({
      slots: [
        { start: 570, roomId: 300 },
        { start: 840, roomId: 100 },
        { start: 840, roomId: 200 },
        { start: 840, roomId: 300 },
        { start: 1200, roomId: 1000 }
      ],
      errors: []
    });
  });

  it("trả lại phần không đọc được, thiếu phòng hoặc phòng không có", () => {
    expect(parseCellEntry("9h30, 25h p1, 9h p7, 8h p2", rooms)).toEqual({
      slots: [{ start: 480, roomId: 200 }],
      errors: ["9h30", "25h p1", "9h p7"]
    });
  });
});
