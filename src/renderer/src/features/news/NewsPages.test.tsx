import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type {
  NewsCategoryList,
  NewsDetail,
  NewsListItem,
  NewsOptions,
  PermissionAction
} from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import NewsDetailPage from "./NewsDetailPage";
import NewsEditorPage from "./NewsEditorPage";
import NewsListPage from "./NewsListPage";
import { NEWS_PERMISSION_KEY } from "./news.utils";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://news-pages.test";
const BASE = `${API}/api/pos/news`;

const OPTIONS: NewsOptions = {
  tabs: [
    { key: "news", label: "Tin tức", zoneIds: [3] },
    { key: "promotion", label: "Khuyến mãi", zoneIds: [7] },
    { key: "festival", label: "Liên hoan phim", zoneIds: [2021] },
    { key: "about", label: "Giới thiệu", zoneIds: [1] },
    { key: "policy", label: "Chính sách & Điều khoản", zoneIds: [2026] },
    { key: "faq", label: "Hỏi đáp", zoneIds: [9] },
    { key: "u22", label: "U22", zoneIds: [2027] },
    { key: "other", label: "Bài viết khác", zoneIds: null }
  ],
  coverImageWriteEnabled: false,
  galleryZoneId: 1,
  limits: {
    titleMax: 1000,
    shortMax: 4000,
    metaKeywordsMax: 400,
    metaTitleMax: 400,
    metaDescriptionMax: 4000,
    fullMaxChars: 6_000_000,
    galleryMax: 30,
    imageMaxBytes: 5 * 1024 * 1024
  }
};

const CATEGORIES: NewsCategoryList = {
  data: [
    { id: 3, name: "Tin tức", tab: "news" },
    { id: 7, name: "Khuyến mãi", tab: "promotion" },
    { id: 2026, name: "Chính sách", tab: "policy" }
  ].map((category, index) => ({
    ...category,
    tab: category.tab as NewsCategoryList["data"][number]["tab"],
    parentZoneId: 0,
    parentZoneName: null,
    type: 1,
    published: true,
    deleted: false,
    displayOrder: index,
    articleCount: 10,
    publicList: category.id === 2026 ? "CONTENT" : "DATED"
  }))
};

const item = (overrides: Partial<NewsListItem> = {}): NewsListItem => ({
  id: 9618,
  title: "Tin rạp tháng 12",
  zoneId: 3,
  zoneName: "Tin tức",
  zoneDeleted: false,
  tab: "news",
  published: true,
  startDate: "2026-12-01T08:00:00",
  endDate: "2026-12-31T00:00:00",
  createdOn: "2026-11-30T09:00:00",
  orderNo: 2,
  isHot: true,
  isFocus: false,
  coverUrl: null,
  coverSource: "NONE",
  publicList: "DATED",
  websiteStatus: "VISIBLE",
  hideEffective: true,
  ...overrides
});

const detail = (overrides: Partial<NewsDetail> = {}): NewsDetail => ({
  ...item(),
  short: "Mô tả",
  full: '<table><tr><td style="font-family:Arial">Giá vé</td></tr></table>',
  allowComments: false,
  metaKeywords: null,
  metaDescription: null,
  metaTitle: null,
  galleryUrls: [],
  languageId: 2,
  viewCount: 50,
  commentCount: 0,
  revision: "B".repeat(64),
  ...overrides
});

const ALL: PermissionAction[] = ["access", "list", "view", "create", "update", "approve"];

type Requests = { method: string; url: URL; body?: unknown }[];
let requests: Requests;

const setupServer = (rows: NewsListItem[] = [item()], article: NewsDetail = detail()) => {
  server.use(
    http.get(`${BASE}/options`, () => HttpResponse.json(OPTIONS)),
    http.get(`${API}/api/pos/news-categories`, () => HttpResponse.json(CATEGORIES)),
    http.get(BASE, () =>
      HttpResponse.json({
        data: rows,
        total: rows.length,
        current: 1,
        pageSize: 20,
        pageCount: 1,
        now: "2026-12-08T10:00:00"
      })
    ),
    http.get(`${BASE}/:id`, () => HttpResponse.json(article))
  );
};

const renderAt = (path: string, actions: PermissionAction[] = ALL) => {
  usePermissionStore.setState({
    assignments: [
      {
        permissionKey: NEWS_PERMISSION_KEY,
        actions: Object.fromEntries(actions.map((action) => [action, true])) as Record<
          PermissionAction,
          boolean
        >
      }
    ]
  });
  const router = createMemoryRouter(
    [
      { path: "/news", element: <NewsListPage /> },
      { path: "/news/new", element: <NewsEditorPage /> },
      { path: "/news/:id", element: <NewsDetailPage /> },
      {
        path: "/news/:id/edit",
        element: (
          <>
            <Link to="/">Đi tới trang khác</Link>
            <NewsEditorPage />
          </>
        )
      },
      { path: "/", element: <div>Đã rời trang sửa</div> }
    ],
    { initialEntries: [path] }
  );
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <RouterProvider router={router} />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return router;
};

const findModal = async (title: string | RegExp) => {
  const titles = await screen.findAllByText(title, {
    selector: ".ant-modal-title, .ant-modal-confirm-title"
  });
  return titles[titles.length - 1].closest<HTMLElement>(".ant-modal")!;
};

const clickButton = (container: HTMLElement, text: string | RegExp) =>
  fireEvent.click(within(container).getByText(text).closest("button")!);

const slow = { timeout: 4000 };

beforeAll(() => {
  // The data router (needed by useBlocker) builds a fetch Request with the jsdom AbortSignal, which Node's
  // Request refuses: drop the signal in tests (no loader runs, nothing to abort).
  const NodeRequest = globalThis.Request;
  vi.stubGlobal(
    "Request",
    class extends NodeRequest {
      constructor(input: RequestInfo | URL, init?: RequestInit) {
        const rest = { ...init };
        delete rest.signal;
        super(input, rest);
      }
    }
  );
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
  queryClient.clear();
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

describe("NewsListPage", { timeout: 60_000 }, () => {
  it("shows the 8 tabs once each and the article columns", async () => {
    renderAt("/news");

    expect(await screen.findByText("Tin rạp tháng 12")).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual(OPTIONS.tabs.map((tab) => tab.label));
    expect(screen.getByText("Đang hiển thị")).toBeInTheDocument();
    expect(screen.getByText("Bắt đầu: 08:00 01/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Không ảnh")).toBeInTheDocument();
    expect(screen.getByText("Tổng 1 bài viết")).toBeInTheDocument();
  });

  it("sends tab, search and published filters to the server", async () => {
    renderAt("/news");
    await screen.findByText("Tin rạp tháng 12");

    fireEvent.click(screen.getByRole("tab", { name: "Khuyến mãi" }));
    fireEvent.change(screen.getByLabelText("Tìm theo tiêu đề hoặc mã bài viết"), {
      target: { value: "ưu đãi" }
    });

    await waitFor(
      () =>
        expect(
          requests.some(
            (request) =>
              request.url.pathname === "/api/pos/news" &&
              request.url.searchParams.get("tab") === "promotion" &&
              request.url.searchParams.get("keyword") === "ưu đãi" &&
              request.url.searchParams.get("current") === "1"
          )
        ).toBe(true),
      slow
    );
  });

  it("loads nothing without read permission", async () => {
    renderAt("/news", ["create"]);

    expect(await screen.findByText("Bạn chưa được cấp quyền xem bài viết")).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("gates create and publish by permission", async () => {
    renderAt("/news", ["list"]);
    await screen.findByText("Tin rạp tháng 12");

    expect(screen.queryByText("Thêm bài viết")).not.toBeInTheDocument();
    expect(screen.getByLabelText("Công khai Tin rạp tháng 12")).toBeDisabled();
  });

  it("warns that hiding a content-page article does not remove it from the website", async () => {
    setupServer([
      item({
        id: 77,
        title: "Chính sách bảo mật",
        zoneId: 2026,
        tab: "policy",
        publicList: "CONTENT",
        websiteStatus: "ALWAYS_SHOWN",
        hideEffective: false
      })
    ]);
    server.use(
      http.patch(`${BASE}/77/publish`, () =>
        HttpResponse.json(detail({ id: 77, published: false }))
      )
    );
    renderAt("/news?tab=policy");
    await screen.findByText("Chính sách bảo mật");

    fireEvent.click(screen.getByLabelText("Công khai Chính sách bảo mật"));
    const modal = await findModal("Ẩn “Chính sách bảo mật”?");
    expect(within(modal).getByText(/KHÔNG gỡ bài khỏi website/)).toBeInTheDocument();
    clickButton(modal, "Ẩn");

    await waitFor(
      () =>
        expect(requests.find((request) => request.method === "PATCH")?.body).toEqual({
          published: false
        }),
      slow
    );
  });
});

describe("NewsEditorPage", { timeout: 60_000 }, () => {
  it("opens a legacy article in HTML mode and saves metadata without resending the content", async () => {
    server.use(http.put(`${BASE}/9618`, () => HttpResponse.json(detail({ title: "Tin rạp mới" }))));
    renderAt("/news/9618/edit");

    expect(await screen.findByText("Bài viết cũ có định dạng riêng")).toBeInTheDocument();
    expect(screen.getByLabelText("Nội dung HTML")).toHaveValue(detail().full);
    expect(screen.getByText("Chưa cho phép đổi ảnh đại diện")).toBeInTheDocument();

    fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Tin rạp mới" } });
    fireEvent.click(screen.getByText("Lưu thay đổi").closest("button")!);

    await waitFor(
      () =>
        expect(requests.find((request) => request.method === "PUT")?.body).toEqual({
          revision: "B".repeat(64),
          title: "Tin rạp mới"
        }),
      slow
    );
  });

  it("asks to reload when the article changed meanwhile (409 NEWS_CHANGED)", async () => {
    server.use(
      http.put(`${BASE}/9618`, () =>
        HttpResponse.json(
          {
            statusCode: 409,
            code: "NEWS_CHANGED",
            message: "Bài viết vừa được người khác thay đổi."
          },
          { status: 409 }
        )
      )
    );
    renderAt("/news/9618/edit");
    await screen.findByLabelText("Nội dung HTML");

    fireEvent.change(screen.getByLabelText("Nội dung HTML"), {
      target: { value: "<p>Nội dung mới</p>" }
    });
    fireEvent.click(screen.getByText("Lưu thay đổi").closest("button")!);

    const modal = await findModal("Bài viết vừa được người khác thay đổi");
    expect(requests.find((request) => request.method === "PUT")?.body).toMatchObject({
      full: "<p>Nội dung mới</p>"
    });
    clickButton(modal, "Tải lại");
    await waitFor(
      () =>
        expect(
          requests.filter(
            (request) => request.method === "GET" && request.url.pathname === "/api/pos/news/9618"
          )
        ).toHaveLength(2),
      slow
    );
  });

  it("warns before leaving with unsaved changes", async () => {
    const router = renderAt("/news/9618/edit");
    await screen.findByLabelText("Nội dung HTML");

    fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Đang sửa" } });
    fireEvent.click(screen.getByText("Trang chủ"));

    const modal = await findModal("Rời trang khi chưa lưu?");
    clickButton(modal, "Ở lại");
    await waitFor(() => expect(router.state.location.pathname).toBe("/news/9618/edit"));

    fireEvent.click(screen.getByText("Đi tới trang khác"));
    clickButton(await findModal("Rời trang khi chưa lưu?"), "Rời trang");
    expect(await screen.findByText("Đã rời trang sửa")).toBeInTheDocument();
  });

  it("refuses to open the editor without the update permission", async () => {
    renderAt("/news/9618/edit", ["list", "view"]);

    expect(await screen.findByText("Bạn chưa có quyền sửa bài viết")).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("creates a hidden article by default", async () => {
    server.use(http.post(BASE, () => HttpResponse.json(detail({ id: 9700, published: false }))));
    renderAt("/news/new?zoneId=3&tab=news");
    await screen.findByText("Thêm bài viết", { selector: "h2" });

    fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Bài mới" } });
    fireEvent.click(screen.getByText("HTML"));
    fireEvent.change(await screen.findByLabelText("Nội dung HTML"), {
      target: { value: "<p>Xin chào</p>" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Thêm bài viết" }));

    await waitFor(
      () =>
        expect(requests.find((request) => request.method === "POST")?.body).toMatchObject({
          title: "Bài mới",
          zoneId: 3,
          full: "<p>Xin chào</p>",
          published: false
        }),
      slow
    );
  });
});

describe("NewsDetailPage", { timeout: 60_000 }, () => {
  it("previews the stored HTML in a sandboxed frame", async () => {
    renderAt("/news/9618");

    const frame = await screen.findByTitle("Xem trước nội dung bài viết");
    expect(frame).toHaveAttribute("sandbox", "");
    expect(frame.getAttribute("srcdoc")).toContain("font-family:Arial");
    expect(screen.getByText("Sửa bài viết")).toBeInTheDocument();
  });
});
