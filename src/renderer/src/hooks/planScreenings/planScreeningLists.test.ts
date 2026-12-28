import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { expect, it, vi } from "vitest";
import { fetchAllPlanScreenings } from "./planScreeningLists";

it("bỏ qua suất đánh dấu xóa, giữ suất chưa có cờ", async () => {
  const rows = [{ id: 1, deleted: false }, { id: 2, deleted: true }, { id: 3 }];
  vi.spyOn(planScreeningsApi, "getAll").mockResolvedValue({
    data: rows,
    total: rows.length
  } as never);

  const screenings = await fetchAllPlanScreenings({ planCinemaId: 1 });

  expect(screenings.map((item) => item.id)).toEqual([1, 3]);
});
