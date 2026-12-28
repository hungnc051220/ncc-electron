// Cả màn Lập kế hoạch chiếu phim với API giả (MSW): kế hoạch mở mặc định, quyền, Gửi duyệt, từ chối, xóa phim, lỗi tải.
import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type { PermissionAction } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PlanCinemaPage from "./PlanCinemaPage";
import { DATE, FILMS, rawScreening, ROOMS, RULES } from "./testUtils";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://plan-cinema-page.test";
const page = <T,>(data: T[]) =>
  HttpResponse.json({ data, total: data.length, current: 1, pageSize: 500, pageCount: 1 });

const setup = async ({ status = 0 as number | null, screeningsFail = false } = {}) => {
  await initApi(API);
  const plan = {
    id: 1,
    name: "Kế hoạch tuần 1",
    desciption: "",
    status,
    createdOnUtc: "2099-01-01T09:00:00+07:00",
    createdUser: "Người lập",
    startDate: DATE,
    endDate: DATE
  };
  const other = { ...plan, id: 2, name: "Tuần phim thiếu nhi", status: 1 };
  const own = [rawScreening(1, "09:00"), rawScreening(2, "10:00")];
  const held = [rawScreening(9, "11:30", { planCinemaId: 2 })];
  const writes: { method: string; path: string; body: unknown }[] = [];
  const record = async (request: Request) => {
    const text = await request.text();
    writes.push({
      method: request.method,
      path: new URL(request.url).pathname,
      body: text ? JSON.parse(text) : null
    });
  };
  const filterOf = (request: Request) =>
    JSON.parse(new URL(request.url).searchParams.get("filter") ?? "{}");
  server.use(
    http.get(`${API}/api/pos/plan-cinema`, ({ request }) => {
      const filter = filterOf(request);
      // Chỉ danh sách Đang cập nhật quyết định kế hoạch mở mặc định.
      if (filter.or) return page([plan]);
      return page(filter.id ? [other] : []);
    }),
    http.get(`${API}/api/pos/plan-cinema/1`, () => HttpResponse.json({ ...plan })),
    http.patch(`${API}/api/pos/plan-cinema/1`, async ({ request }) => {
      await record(request);
      plan.status = 1;
      return HttpResponse.json(plan);
    }),
    http.post(`${API}/api/pos/plan-cinema/approve-reject`, async ({ request }) => {
      await record(request);
      plan.status = 2;
      return HttpResponse.json({ ok: true });
    }),
    http.get(`${API}/api/pos/plan-film`, () =>
      page(
        FILMS.map((film, order) => ({
          planCinemaId: 1,
          filmId: film.id,
          order,
          film: { filmName: film.name, versionCode: film.versionCode, duration: film.duration }
        }))
      )
    ),
    http.delete(`${API}/api/pos/plan-film`, async ({ request }) => {
      await record(request);
      return HttpResponse.json({ ok: true });
    }),
    http.get(`${API}/api/pos/plan-screenings`, ({ request }) => {
      if (screeningsFail) return HttpResponse.json({ message: "lỗi" }, { status: 500 });
      return page(filterOf(request).planCinemaId === 1 ? own : held);
    }),
    http.get(`${API}/api/pos/rooms`, () => page(ROOMS)),
    http.get(`${API}/api/pos/date-in-year`, () => page([])),
    http.get(`${API}/api/pos/pricing/rules/current`, () => HttpResponse.json(RULES))
  );
  return writes;
};

const ALL: PermissionAction[] = ["access", "list", "view", "create", "update", "delete", "approve"];
const renderPage = (actions: PermissionAction[] = ALL) => {
  usePermissionStore.setState({
    assignments: [
      {
        permissionKey: "plan_cinema",
        actions: Object.fromEntries(actions.map((action) => [action, true]))
      }
    ]
  });
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <PlanCinemaPage />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};
const wait = { timeout: 8000 };
const button = (name: RegExp) => screen.findByRole("button", { name }, wait);
const has = (name: RegExp) => screen.queryByRole("button", { name }) !== null;
const loaded = () => screen.findByRole("tab", { name: /2 suất, 2 trùng/ }, wait);

describe("PlanCinemaPage", { timeout: 30000 }, () => {
  beforeEach(() => {
    // Bản giả trong test/setup.ts là arrow function, `new ResizeObserver()` không dùng được.
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });

  it("mở sẵn kế hoạch đang cập nhật mới nhất, đủ thao tác khi có đủ quyền", async () => {
    await setup();
    renderPage();
    await loaded();
    expect(await button(/Kế hoạch tuần 1/)).toBeInTheDocument();
    expect(screen.getByText("Đang cập nhật")).toBeInTheDocument();
    expect(has(/Gửi duyệt/)).toBe(true);
    expect(has(/Thêm kế hoạch/)).toBe(true);
    expect(has(/Thêm hàng loạt/)).toBe(true);
    expect(has(/Lưu trữ|Khôi phục/)).toBe(false);
  });

  it.each<[string, PermissionAction[], boolean, boolean, boolean]>([
    ["chỉ xem", ["access", "list", "view"], false, false, false],
    ["người lập, không có quyền duyệt", ["view", "create", "update", "delete"], false, true, true],
    ["có duyệt nhưng không có update", ["view", "approve"], false, false, false],
    ["có duyệt và update", ["view", "update", "approve"], true, false, true]
  ])("quyền: %s", async (_, actions, canSubmit, canCreate, canAdd) => {
    await setup();
    renderPage(actions);
    await loaded();
    expect(has(/Gửi duyệt/)).toBe(canSubmit);
    expect(has(/Thêm kế hoạch/)).toBe(canCreate);
    expect(has(/Thêm hàng loạt/)).toBe(canAdd);
  });

  it("Gửi duyệt: nêu suất trùng và phim chưa có suất, chỉ gửi khi xác nhận", async () => {
    const writes = await setup();
    renderPage();
    await loaded();
    // Suất của kế hoạch khác tải sau: chờ lịch đánh dấu xong.
    await button(/1 suất trùng kế hoạch khác/);
    fireEvent.click(await button(/Gửi duyệt/));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("2 chỗ trùng phòng, trùng giờ")).toBeInTheDocument();
    expect(within(dialog).getByText(/của Tuần phim thiếu nhi/)).toBeInTheDocument();
    expect(within(dialog).getByText("Đại dương xanh (3D)")).toBeInTheDocument();
    expect(writes).toEqual([]);

    fireEvent.click(within(dialog).getByRole("button", { name: "Gửi duyệt" }));
    // Vẫn ở lại kế hoạch, chuyển sang hai nút duyệt.
    expect(await button(/Không chấp nhận/)).toBeInTheDocument();
    expect(writes).toEqual([
      { method: "PATCH", path: "/api/pos/plan-cinema/1", body: { status: 1 } }
    ]);
  });

  it("Không chấp nhận: kế hoạch về Đang cập nhật và ghi lần duyệt trước", async () => {
    const writes = await setup({ status: 1 });
    renderPage();
    fireEvent.click(await button(/Không chấp nhận/));
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Không chấp nhận" }));
    expect(await button(/Gửi duyệt/)).toBeInTheDocument();
    expect(screen.getByText("Đang cập nhật")).toBeInTheDocument();
    expect(screen.getByText("Lần duyệt trước")).toBeInTheDocument();
    expect(writes).toEqual([
      {
        method: "POST",
        path: "/api/pos/plan-cinema/approve-reject",
        body: { id: 1, isApproved: false }
      }
    ]);
  });

  it("xóa phim: phim còn suất được giữ lại, chỉ gửi phim chưa có suất", async () => {
    const writes = await setup();
    renderPage();
    await loaded();
    fireEvent.click(screen.getByText("Danh sách phim"));
    const boxes = await screen.findAllByRole("checkbox", undefined, wait);
    fireEvent.click(boxes[0]);
    fireEvent.click(await button(/Xóa khỏi kế hoạch/));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText(/1 phim còn suất chiếu nên được giữ lại/)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Xóa 1 phim" }));
    await waitFor(() => expect(writes).toHaveLength(1));
    expect(writes[0]).toMatchObject({
      method: "DELETE",
      body: { data: [{ planCinemaId: 1, filmId: 2 }] }
    });
  });

  it("không tải được suất: báo lỗi và có nút Tải lại, không hiện lịch trống", async () => {
    await setup({ screeningsFail: true });
    renderPage();
    expect(
      await screen.findByText("Chưa tải được kế hoạch chiếu phim", undefined, wait)
    ).toBeInTheDocument();
    expect(has(/Tải lại/)).toBe(true);
    expect(screen.queryByText("Xếp lịch")).not.toBeInTheDocument();
  });
});
