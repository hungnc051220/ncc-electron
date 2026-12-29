import { describe, expect, it } from "vitest";
import { isPlanHoldingRooms, isRejectedPlan, statusGroupOf } from "./planStatus";

describe("trạng thái kế hoạch", () => {
  it("bị từ chối là Đang cập nhật, lưu trữ cũ nằm chung Đã duyệt", () => {
    expect([null, undefined, 0, 2].map(statusGroupOf)).toEqual(Array(4).fill("updating"));
    expect(statusGroupOf(1)).toBe("pending");
    expect([3, 4].map(statusGroupOf)).toEqual(["approved", "approved"]);
    expect(isRejectedPlan(2)).toBe(true);
    expect(isRejectedPlan(0)).toBe(false);
  });

  it("chỉ kế hoạch lưu trữ hoặc đã xóa là không giữ phòng", () => {
    expect([null, 0, 1, 2, 3].every((status) => isPlanHoldingRooms({ status }))).toBe(true);
    expect(isPlanHoldingRooms({ status: 4 })).toBe(false);
    expect(isPlanHoldingRooms({ status: 3, deleted: true })).toBe(false);
  });
});
