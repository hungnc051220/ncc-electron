import { server } from "@renderer/test/msw/server";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { initApi } from "./client";
import { planCinemasApi, type PlanCinemasQuery } from "./planCinemas.api";
import { planScreeningsApi, type PlanScreeningsQuery } from "./planScreenings.api";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://plan-cinema-api.test";
const emptyPage = { data: [], total: 0, current: 1, pageSize: 20, pageCount: 0 };

describe("bộ lọc của màn Lập kế hoạch chiếu phim", () => {
  let filters: unknown[] = [];
  beforeEach(async () => {
    await initApi(API);
    filters = [];
    server.use(
      http.get(`${API}/api/pos/:list`, ({ request }) => {
        filters.push(JSON.parse(new URL(request.url).searchParams.get("filter") ?? "null"));
        return HttpResponse.json(emptyPage);
      })
    );
  });
  const plans = (query: Partial<PlanCinemasQuery>) =>
    planCinemasApi.getAll({ current: 1, pageSize: 20, ...query });
  const screenings = (query: PlanScreeningsQuery) => planScreeningsApi.getAll(query);

  it("ba nhóm trạng thái", async () => {
    await plans({ statusGroup: "updating" });
    await plans({ statusGroup: "pending" });
    await plans({ statusGroup: "approved" });
    expect(filters).toEqual([
      { or: [{ status: { in: [0, 2] } }, { status: null }] },
      { status: 1 },
      { status: { in: [3, 4] } }
    ]);
  });

  it("nhóm trạng thái kết hợp với tên và ngày lập", async () => {
    await plans({
      statusGroup: "approved",
      name: "tuần 01",
      fromDate: "2027-01-01",
      toDate: "2027-01-31"
    });
    expect(filters[0]).toEqual({
      status: { in: [3, 4] },
      name: { like: "%tuần 01%" },
      createdOnUtc: { between: ["2027-01-01", "2027-01-31"] }
    });
  });

  it("tra tên kế hoạch theo id; activeKey của màn Lịch chiếu giữ nguyên", async () => {
    await plans({ ids: [3, 5] });
    await plans({ activeKey: "3" });
    await plans({ activeKey: "0" });
    expect(filters).toEqual([
      { id: { in: [3, 5] } },
      { status: "3" },
      { or: [{ status: { in: [0, 2] } }, { status: null }] }
    ]);
  });

  it("suất của kế hoạch và suất của các kế hoạch khác", async () => {
    await screenings({ planCinemaId: 7 });
    await screenings({ excludePlanCinemaId: 7, fromDate: "2027-01-01", toDate: "2027-01-07" });
    expect(filters).toEqual([
      { planCinemaId: 7 },
      { planCinemaId: { ne: 7 }, projectDate: { between: ["2027-01-01", "2027-01-07"] } }
    ]);
  });
});
