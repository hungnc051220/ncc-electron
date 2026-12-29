// Cả màn Lập kế hoạch chiếu phim với API giả (MSW): kế hoạch mở mặc định, quyền, Gửi duyệt, từ chối, xóa phim, lỗi tải.
import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { usePermissionStore } from "@renderer/store/permission.store";
import { usePlanDeskStore } from "@renderer/store/planDesk.store";
import { server } from "@renderer/test/msw/server";
import type { PermissionAction } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PlanCinemaPage from "./PlanCinemaPage";
import { FILMS, rawScreening, ROOMS, RULES } from "./testUtils";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://plan-cinema-page.test";
const page = <T,>(data: T[]) =>
  HttpResponse.json({ data, total: data.length, current: 1, pageSize: 500, pageCount: 1 });

const setup = async ({
  status = 0 as number | null,
  screeningsFail = false,
  empty = false
} = {}) => {
  await initApi(API);
  const plan = {
    id: 1,
    name: "Kế hoạch tuần 1",
    desciption: "",
    status,
    createdOnUtc: "2099-01-01T09:00:00+07:00",
    createdUser: "Người lập",
    startDate: "",
    endDate: ""
  };
  const other = { ...plan, id: 2, name: "Tuần phim thiếu nhi", status: 1 };
  const own = empty ? [] : [rawScreening(1, "09:00"), rawScreening(2, "10:00")];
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
/**
 * So thẳng chữ trên nút. `findByRole(…, { name })` trên cả màn duyệt lại toàn bộ stylesheet antd cho từng phần tử, mỗi
 * test mất hơn 20 giây và dễ quá giờ. Trong hộp thoại (ít phần tử) vẫn dùng `getByRole`.
 */
const matching = (selector: string, name: RegExp) =>
  [...document.querySelectorAll<HTMLElement>(selector)].filter((element) =>
    name.test(element.getAttribute("aria-label") ?? element.textContent ?? "")
  );
const findOne = (selector: string, name: RegExp) =>
  waitFor(() => {
    const found = matching(selector, name);
    expect(found, `${selector} ${name}`).toHaveLength(1);
    return found[0];
  }, wait);
const button = (name: RegExp) => findOne("button", name);
const has = (name: RegExp) => matching("button", name).length > 0;
/** Ô chọn của bảng phim, ô đầu là chọn tất cả; bỏ qua ô ẩn trong hàng đo bề rộng của antd. */
const checkboxes = () =>
  waitFor(() => {
    const found = document.querySelectorAll(".ant-table-thead input, .ant-table-row input");
    expect(found).toHaveLength(FILMS.length + 1);
    return found;
  }, wait);
const loaded = () => findOne('[role="tab"]', /2 suất, 2 trùng/);

describe("PlanCinemaPage", { timeout: 30000 }, () => {
  beforeEach(() => {
    usePlanDeskStore.setState(usePlanDeskStore.getInitialState());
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

  it("đang tải: hiện khung chờ thay tên kế hoạch, tải xong thì bỏ hết", async () => {
    await setup();
    renderPage();
    expect(screen.getByRole("status", { name: "Đang tải kế hoạch" })).toBeInTheDocument();
    expect(screen.getByRole("status", { name: "Đang tải tên kế hoạch" })).toBeInTheDocument();
    expect(screen.queryByText("Chọn kế hoạch")).toBeNull();
    await loaded();
    expect(screen.queryByRole("status", { name: /Đang tải/ })).toBeNull();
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

  it("đổi thứ tự phim: gửi thứ tự mới và báo đã lưu, lỗi thì báo lỗi", async () => {
    await setup();
    const orders: number[][] = [];
    server.use(
      http.patch(`${API}/api/pos/plan-film`, async ({ request }) => {
        const { data } = (await request.json()) as { data: { filmId: number }[] };
        orders.push(data.map((film) => film.filmId));
        return orders.length === 1
          ? HttpResponse.json({ ok: true })
          : HttpResponse.json({ message: "Không lưu được thứ tự" }, { status: 400 });
      })
    );
    renderPage();
    await loaded();
    fireEvent.click(screen.getByText("Danh sách phim"));
    const boxes = await checkboxes();
    fireEvent.click(boxes[2]);
    fireEvent.click(await button(/Đưa lên đầu/));
    expect(await screen.findByText("Đã lưu thứ tự phim", undefined, wait)).toBeInTheDocument();
    expect(orders[0].slice(0, 2)).toEqual([FILMS[1].id, FILMS[0].id]);

    fireEvent.click(await button(/Đưa lên đầu/));
    expect(await screen.findByText("Không lưu được thứ tự", undefined, wait)).toBeInTheDocument();
  });

  it("xóa phim: phim còn suất được giữ lại, chỉ gửi phim chưa có suất", async () => {
    const writes = await setup();
    renderPage();
    await loaded();
    fireEvent.click(screen.getByText("Danh sách phim"));
    const boxes = await checkboxes();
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

  it("kế hoạch mới: không tự có ngày nào, chỉ hiện ngày người dùng thêm và xóa được ngày trống", async () => {
    await setup({ empty: true });
    renderPage();
    expect(
      await screen.findByText("Kế hoạch chưa có ngày chiếu nào", undefined, wait)
    ).toBeInTheDocument();
    expect(screen.queryAllByRole("tab")).toHaveLength(0);

    const input = screen.getByRole("textbox", { name: "Thêm ngày chiếu" });
    fireEvent.mouseDown(input);
    fireEvent.click(input);
    const days = document.querySelectorAll<HTMLElement>(
      ".ant-picker-cell-in-view:not(.ant-picker-cell-disabled)"
    );
    fireEvent.click(days[days.length - 1]);
    const tab = await screen.findByRole("tab", { name: /Trống/ });
    expect(tab).toHaveAttribute("aria-selected", "true");
    expect(screen.queryByText("Kế hoạch chưa có ngày chiếu nào")).not.toBeInTheDocument();

    fireEvent.contextMenu(tab, { clientX: 20, clientY: 20 });
    fireEvent.click(await screen.findByRole("menuitem", { name: /Xóa ngày/ }));
    await waitFor(() => expect(screen.queryAllByRole("tab")).toHaveLength(0));
    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
  });

  it("chỉ xem: kế hoạch chưa có ngày thì không có nút thêm ngày", async () => {
    await setup({ empty: true });
    renderPage(["access", "list", "view"]);
    await screen.findByText("Kế hoạch chưa có ngày chiếu nào", undefined, wait);
    expect(screen.queryByRole("textbox", { name: "Thêm ngày chiếu" })).not.toBeInTheDocument();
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
