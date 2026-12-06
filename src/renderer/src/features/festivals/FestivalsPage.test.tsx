import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type { FestivalDetail, FestivalListItem, PermissionAction } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import FestivalsPage from "./FestivalsPage";
import { FESTIVAL_PERMISSION_KEY } from "./festival.utils";
import { keyboardDrag, mockSortableLayout } from "./sortableTestUtils";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://festivals-page.test";
const BASE = `${API}/api/pos/festivals`;

const item = (overrides: Partial<FestivalListItem>): FestivalListItem => ({
  id: 7,
  name: "LHP Châu Âu 2026",
  description: null,
  bannerUrl: null,
  startDate: "2026-12-10",
  endDate: "2026-12-20",
  displayFrom: "2026-12-06",
  displayTo: "2026-12-22",
  displayStartAt: "2026-12-06T00:00:00+07:00",
  displayEndAt: "2026-12-23T00:00:00+07:00",
  isPublished: true,
  displayOrder: 0,
  version: 3,
  eventStatus: "UPCOMING",
  displayStatus: "VISIBLE",
  filmCount: 2,
  publishedFilmCount: 1,
  invalidFilmCount: 1,
  createdOnUtc: "2026-12-01T03:00:00.000Z",
  createdBy: "admin",
  updatedOnUtc: null,
  updatedBy: null,
  ...overrides
});

const DETAIL: FestivalDetail = {
  ...item({}),
  films: [
    {
      filmId: 11502,
      filmName: "Panorama 3",
      filmNameEn: null,
      imageUrl: null,
      statusCode: "FESTIVAL",
      statusName: "Liên hoan phim",
      filmPublished: true,
      filmSellOnline: true,
      filmDeleted: false,
      isPublished: true,
      displayOrder: 2,
      warnings: [],
      scheduleStatus: "NO_SCHEDULE",
      nextScreeningAt: null,
      lastScreeningAt: null,
      upcomingScreenings: 0,
      onSaleScreenings: 0
    },
    {
      filmId: 11404,
      filmName: "Phim cũ",
      filmNameEn: null,
      imageUrl: null,
      statusCode: "SHOWING",
      statusName: "Đang chiếu",
      filmPublished: true,
      filmSellOnline: true,
      filmDeleted: false,
      isPublished: false,
      displayOrder: 1,
      warnings: ["FILM_NOT_FESTIVAL"],
      scheduleStatus: "ENDED",
      nextScreeningAt: null,
      lastScreeningAt: null,
      upcomingScreenings: 0,
      onSaleScreenings: 0
    }
  ]
};

const FULL: PermissionAction[] = [
  "access",
  "list",
  "view",
  "create",
  "update",
  "delete",
  "approve",
  "configure"
];

type Requests = { method: string; url: URL; body?: unknown }[];
let requests: Requests;

const setupServer = (rows: FestivalListItem[] = [item({})]) => {
  server.use(
    http.get(BASE, () =>
      HttpResponse.json({
        data: rows,
        total: rows.length,
        current: 1,
        pageSize: 20,
        pageCount: 1,
        today: "2026-12-06"
      })
    ),
    http.get(`${BASE}/7`, () => HttpResponse.json(DETAIL))
  );
};

const renderPage = (actions: PermissionAction[] = FULL) => {
  usePermissionStore.setState({
    assignments: [
      {
        permissionKey: FESTIVAL_PERMISSION_KEY,
        actions: Object.fromEntries(actions.map((action) => [action, true])) as Record<
          PermissionAction,
          boolean
        >
      }
    ]
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter initialEntries={["/festivals"]}>
            <FestivalsPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

const findModal = async (title: string | RegExp) => {
  const titles = await screen.findAllByText(title, {
    selector: ".ant-modal-title, .ant-modal-confirm-title"
  });
  return titles[titles.length - 1].closest<HTMLElement>(".ant-modal")!;
};

const clickButton = (container: HTMLElement, text: string | RegExp) =>
  fireEvent.click(within(container).getByText(text).closest("button")!);

const openRowMenu = async (name: string) => {
  fireEvent.click(await screen.findByLabelText(`Thao tác ${name}`));
  return waitFor(() => {
    const menus = document.querySelectorAll<HTMLElement>(
      ".ant-dropdown:not(.ant-dropdown-hidden) [role='menu']"
    );
    if (!menus.length) throw new Error("Menu thao tác chưa mở");
    return menus[menus.length - 1];
  });
};

const slow = { timeout: 4000 };

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
  );
});

beforeEach(async () => {
  await initApi(API);
  useAuthStore.getState().login("staff-token", "staff-refresh", 12);
  requests = [];
  server.events.on("request:start", async ({ request }) => {
    const contentType = request.headers.get("content-type");
    const body = contentType?.includes("application/json")
      ? await request.clone().json()
      : undefined;
    requests.push({ method: request.method, url: new URL(request.url), body });
  });
  setupServer();
});

afterEach(() => {
  server.events.removeAllListeners();
});

// Form tests mount the full modal (antd + dnd-kit); a loaded full-suite run needs more than 30 s.
describe("FestivalsPage", { timeout: 60_000 }, () => {
  it("lists festivals with event/display statuses and film counts", async () => {
    renderPage();

    expect(await screen.findByText("LHP Châu Âu 2026")).toBeInTheDocument();
    expect(screen.getByText("10/12/2026 – 20/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Sắp diễn ra")).toBeInTheDocument();
    expect(screen.getByText("Đang hiển thị")).toBeInTheDocument();
    expect(screen.getByText("1 phim cần kiểm tra")).toBeInTheDocument();
    expect(screen.getByText("Tổng 1 Liên hoan phim")).toBeInTheDocument();
  });

  it("sends filters to the server", async () => {
    renderPage();
    await screen.findByText("LHP Châu Âu 2026");

    fireEvent.change(screen.getByLabelText("Tìm theo tên Liên hoan phim"), {
      target: { value: "chau au" }
    });

    await waitFor(
      () =>
        expect(
          requests.some(
            (request) =>
              request.url.pathname === "/api/pos/festivals" &&
              request.url.searchParams.get("keyword") === "chau au"
          )
        ).toBe(true),
      slow
    );
  });

  it("does not load anything without read permission", async () => {
    renderPage(["create"]);

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem Liên hoan phim")
    ).toBeInTheDocument();
    expect(screen.queryByText("Thêm Liên hoan phim")).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("gates create, publish and delete by permission", async () => {
    renderPage(["access", "list", "view"]);
    await screen.findByText("LHP Châu Âu 2026");

    expect(screen.queryByText("Thêm Liên hoan phim")).not.toBeInTheDocument();
    expect(screen.getByText("Sắp xếp hiển thị")).toBeInTheDocument();
    expect(screen.getByLabelText("Công khai LHP Châu Âu 2026")).toBeDisabled();
    const menu = await openRowMenu("LHP Châu Âu 2026");
    expect(within(menu).getByText("Xem chi tiết")).toBeInTheDocument();
    expect(within(menu).queryByText("Xóa")).not.toBeInTheDocument();
  });

  it("hides after an impact confirmation and resends with acknowledgeImpact", async () => {
    let patchCount = 0;
    server.use(
      http.patch(`${BASE}/7/publish`, () => {
        patchCount += 1;
        return patchCount === 1
          ? HttpResponse.json(
              {
                statusCode: 409,
                code: "FESTIVAL_VISIBILITY_IMPACT",
                message: "Phim vẫn còn suất chiếu.",
                details: {
                  warnings: [
                    {
                      kind: "HIDDEN_NOW",
                      filmId: 11504,
                      filmName: "BOSS",
                      upcomingScreenings: 1,
                      onSaleScreenings: 1,
                      nextScreeningAt: "2026-12-18T09:00:00+07:00",
                      lastScreeningAt: "2026-12-18T09:00:00+07:00",
                      displayUntil: null
                    }
                  ]
                }
              },
              { status: 409 }
            )
          : HttpResponse.json({ ...DETAIL, isPublished: false, version: 4 });
      })
    );
    renderPage();

    fireEvent.click(await screen.findByLabelText("Công khai LHP Châu Âu 2026"));
    clickButton(await findModal("Ẩn “LHP Châu Âu 2026” khỏi website?"), "Ẩn khỏi website");

    const impact = await findModal("Xác nhận ảnh hưởng hiển thị trên website");
    expect(impact).toHaveTextContent("BOSS (#11504)");
    expect(impact).toHaveTextContent("1 suất sắp chiếu (1 suất đang bán online)");
    expect(impact).toHaveTextContent(
      "Không có suất chiếu, đơn hàng, ghế hay thanh toán nào bị hủy."
    );
    clickButton(impact, "Vẫn tiếp tục");

    expect(await screen.findByText("Đã ẩn Liên hoan phim", {}, slow)).toBeInTheDocument();
    const bodies = requests.filter((request) => request.method === "PATCH").map((r) => r.body);
    expect(bodies).toEqual([
      { isPublished: false, version: 3 },
      { isPublished: false, version: 3, acknowledgeImpact: true }
    ]);
  });

  it("deletes with the read version after confirmation", async () => {
    server.use(http.delete(`${BASE}/7`, () => HttpResponse.json({ id: 7, deleted: true })));
    renderPage();

    fireEvent.click(within(await openRowMenu("LHP Châu Âu 2026")).getByText("Xóa"));
    const confirm = await findModal("Xóa Liên hoan phim “LHP Châu Âu 2026”?");
    expect(confirm).toHaveTextContent("Phim, suất chiếu, đơn hàng, ghế và thanh toán không bị xóa");
    clickButton(confirm, "Xóa");

    expect(await screen.findByText("Đã xóa Liên hoan phim", {}, slow)).toBeInTheDocument();
    const deleted = requests.find((request) => request.method === "DELETE")!;
    expect(Object.fromEntries(deleted.url.searchParams)).toEqual({ version: "3" });
  });

  it("edits with the read version, film order and offers reload on FESTIVAL_CHANGED", async () => {
    let putCount = 0;
    server.use(
      http.put(`${BASE}/7`, () => {
        putCount += 1;
        return putCount === 1
          ? HttpResponse.json(
              {
                statusCode: 409,
                code: "FESTIVAL_CHANGED",
                message: "Liên hoan phim vừa được người khác thay đổi.",
                details: { currentVersion: 4 }
              },
              { status: 409 }
            )
          : HttpResponse.json(DETAIL);
      })
    );
    renderPage();

    fireEvent.click(within(await openRowMenu("LHP Châu Âu 2026")).getByText("Sửa"));
    const dialog = await findModal("Sửa Liên hoan phim #7");
    expect(
      await within(dialog).findByText("Không còn trạng thái Liên hoan phim", {}, slow)
    ).toBeInTheDocument();
    // Order only changes by dragging (keyboard here): move "Phim cũ" below "Panorama 3".
    mockSortableLayout();
    await keyboardDrag(within(dialog).getByLabelText("Kéo để đổi thứ tự Phim cũ (#11404)"), 1);
    clickButton(dialog, "Lưu thay đổi");

    expect(
      await within(dialog).findByText("Có người khác vừa lưu Liên hoan phim này", {}, slow)
    ).toBeInTheDocument();
    const putBody = requests.find((request) => request.method === "PUT")?.body as object;
    expect(putBody).not.toHaveProperty("displayOrder");
    expect(putBody).toMatchObject({
      name: "LHP Châu Âu 2026",
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      displayFrom: "2026-12-06",
      displayTo: "2026-12-22",
      isPublished: true,
      version: 3,
      films: [
        { filmId: 11502, isPublished: true, displayOrder: 1 },
        { filmId: 11404, isPublished: false, displayOrder: 2 }
      ]
    });
    expect(within(dialog).getByText("Tải bản mới nhất")).toBeInTheDocument();
  });

  it("disables fields the user may not change", async () => {
    renderPage(["access", "list", "view", "configure"]);

    fireEvent.click(within(await openRowMenu("LHP Châu Âu 2026")).getByText("Sửa"));
    const dialog = await findModal("Sửa Liên hoan phim #7");
    await within(dialog).findByText("Panorama 3", {}, slow);

    expect(
      within(dialog).getByPlaceholderText("Ví dụ: Liên hoan phim Châu Âu 2026")
    ).toBeDisabled();
    expect(within(dialog).getByRole("switch", { name: /Công khai/ })).toBeDisabled();
    expect(within(dialog).getByText("Thêm phim")).toBeInTheDocument();
    expect(within(dialog).getByText("Cần quyền “Duyệt” để đổi.")).toBeInTheDocument();
  });

  it("validates required fields before creating", async () => {
    renderPage();

    await screen.findByText("LHP Châu Âu 2026");
    clickButton(document.body, "Thêm Liên hoan phim");
    const dialog = await findModal("Thêm Liên hoan phim");
    clickButton(dialog, "Tạo Liên hoan phim");

    expect(
      await within(dialog).findByText("Vui lòng nhập tên Liên hoan phim", {}, slow)
    ).toBeInTheDocument();
    expect(within(dialog).getByText("Chọn ngày bắt đầu và kết thúc")).toBeInTheDocument();
    expect(within(dialog).getByText("Chọn ngày bắt đầu và kết thúc hiển thị")).toBeInTheDocument();
    expect(requests.some((request) => request.method === "POST")).toBe(false);
  });

  it("opens the display order modal read-only without update permission", async () => {
    server.use(
      http.get(`${BASE}/display-order`, () =>
        HttpResponse.json({
          items: [
            {
              id: 7,
              name: "LHP Châu Âu 2026",
              bannerUrl: null,
              startDate: "2026-12-10",
              endDate: "2026-12-20",
              displayFrom: "2026-12-06",
              displayTo: "2026-12-22",
              displayOrder: 1,
              version: 3,
              displayStatus: "VISIBLE"
            }
          ],
          today: "2026-12-06"
        })
      )
    );
    renderPage(["access", "list", "view"]);
    await screen.findByText("LHP Châu Âu 2026");

    clickButton(document.body, "Sắp xếp hiển thị");
    const dialog = await findModal("Sắp xếp hiển thị Liên hoan phim");
    expect(
      await within(dialog).findByText("Diễn ra 10/12/2026 – 20/12/2026", {}, slow)
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("Bạn chỉ có quyền xem thứ tự.", { exact: false })
    ).toBeInTheDocument();
    expect(within(dialog).queryByText("Lưu thứ tự")).not.toBeInTheDocument();
    expect(within(dialog).getByLabelText("Kéo để đổi thứ tự LHP Châu Âu 2026")).toBeDisabled();
  });
});
