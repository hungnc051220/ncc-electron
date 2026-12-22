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
  PermissionAction,
  TicketPriceContent
} from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { createMemoryRouter, Link, RouterProvider } from "react-router";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import NewsEditorPage from "./NewsEditorPage";
import NewsListPage from "./NewsListPage";
import { NEWS_PERMISSION_KEY } from "./news.utils";
import TicketPriceEditorPage from "./ticketPrice/TicketPriceEditorPage";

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
  // Danh sách định nghĩa (dl) trình soạn trực quan không giữ được: bài mở thẳng ở chế độ HTML.
  full: "<dl><dt>Giá vé</dt><dd>50.000đ</dd></dl>",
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
      { path: "/news/ticket-price/edit", element: <TicketPriceEditorPage /> },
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
// Trình soạn (Tiptap) được tải lười: lần import đầu trong test có thể mất vài giây.
const editorLoad = { timeout: 20_000 };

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
  it("shows the 8 article tabs once each, then Giá vé, and the article columns", async () => {
    renderAt("/news");

    expect(await screen.findByText("Tin rạp tháng 12")).toBeInTheDocument();
    const tabs = screen.getAllByRole("tab").map((tab) => tab.textContent);
    expect(tabs).toEqual([...OPTIONS.tabs.map((tab) => tab.label), "Giá vé"]);
    expect(screen.getByText("Tin nổi bật")).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: "Mã" })).toBeInTheDocument();
    expect(screen.getByText("9618")).toBeInTheDocument();
    expect(screen.getByText("Công khai")).toBeInTheDocument();
    expect(screen.queryByText("Đang hiển thị")).not.toBeInTheDocument();
    expect(screen.getByText("08:00 01/12/2026")).toBeInTheDocument();
    expect(screen.getByText("09:00 30/11/2026")).toBeInTheDocument();
    expect(screen.queryByText("Thứ tự")).not.toBeInTheDocument();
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

  it("hides deleted groups and article counts in the group filter", async () => {
    const news = CATEGORIES.data[0];
    server.use(
      http.get(`${API}/api/pos/news-categories`, () =>
        HttpResponse.json({
          data: [
            news,
            { ...news, id: 4, name: "Tin cũ", deleted: true },
            { ...news, id: 5, name: "Sự kiện " }
          ]
        })
      )
    );
    renderAt("/news");
    await screen.findByText("Tin rạp tháng 12");

    fireEvent.mouseDown(await screen.findByLabelText("Lọc theo nhóm bài viết"));
    const options = await screen.findAllByText(/./, {
      selector: ".ant-select-item-option-content"
    });
    expect(options.map((option) => option.textContent)).toEqual(["Tin tức", "Sự kiện"]);
  });

  it("keeps a deleted group in the filter while it is the selected one", async () => {
    const news = CATEGORIES.data[0];
    server.use(
      http.get(`${API}/api/pos/news-categories`, () =>
        HttpResponse.json({ data: [news, { ...news, id: 4, name: "Tin cũ", deleted: true }] })
      )
    );
    renderAt("/news?zoneId=4");

    expect(await screen.findByText("Tin cũ (đã xóa)")).toBeInTheDocument();
  });

  it("labels a hidden article like the status filter", async () => {
    setupServer([item({ published: false })]);
    renderAt("/news");
    await screen.findByText("Tin rạp tháng 12");

    const row = screen.getByText("Tin rạp tháng 12").closest("tr")!;
    expect(within(row).getByText("Đang ẩn")).toBeInTheDocument();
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
    // Chỉ xem: không có nút thao tác, tiêu đề không bấm được.
    expect(screen.queryByLabelText("Thao tác Tin rạp tháng 12")).not.toBeInTheDocument();
    expect(screen.getByText("Tin rạp tháng 12").tagName).toBe("SPAN");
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

    fireEvent.click(screen.getByLabelText("Thao tác Chính sách bảo mật"));
    fireEvent.click(await screen.findByText("Ẩn bài viết"));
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

    expect(
      await screen.findByText("Bài viết cũ có định dạng riêng", undefined, editorLoad)
    ).toBeInTheDocument();
    expect(screen.getByLabelText("Nội dung HTML")).toHaveValue(detail().full);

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
    await screen.findByLabelText("Nội dung HTML", undefined, editorLoad);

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
    await screen.findByLabelText("Tiêu đề");

    fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Đang sửa" } });
    fireEvent.click(screen.getByLabelText("Quay lại danh sách bài viết"));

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
    await screen.findByRole("heading", { level: 1, name: "Thêm bài viết" });
    await screen.findByLabelText("Tiêu đề");

    fireEvent.change(screen.getByLabelText("Tiêu đề"), { target: { value: "Bài mới" } });
    fireEvent.click(await screen.findByRole("button", { name: "Sửa mã HTML" }, editorLoad));
    fireEvent.change(await screen.findByLabelText("Nội dung HTML"), {
      target: { value: "<p>Xin chào</p>" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Lưu bài viết" }));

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

describe("NewsListPage title", { timeout: 60_000 }, () => {
  it("opens the editor from the title (no detail page any more)", async () => {
    const router = renderAt("/news");
    fireEvent.click(await screen.findByText("Tin rạp tháng 12"));

    await waitFor(() => expect(router.state.location.pathname).toBe("/news/9618/edit"));
  });
});

const TICKET_PRICE: TicketPriceContent = {
  title: "Giá vé",
  effectiveDate: "2023-06-01",
  effectiveDateSource: "legacyDefault",
  // Nội dung cũ soạn bằng Quill (bảng gộp ô + lớp ql-align): trình soạn mở ở chế độ HTML hoặc trực quan.
  body: '<p class="ql-align-center"><strong>GIÁ VÉ 2D</strong></p><table><tbody><tr><td colspan="2">Ngày thường</td></tr><tr><td>Trước 12h</td><td>60.000</td></tr></tbody></table>',
  bodyLength: 160,
  revision: "C".repeat(64),
  websitePath: "/ticket-price"
};

describe("Tab Giá vé", { timeout: 60_000 }, () => {
  const TICKET_URL = `${BASE}/ticket-price`;
  const useTicketPrice = (content: TicketPriceContent = TICKET_PRICE) =>
    server.use(http.get(TICKET_URL, () => HttpResponse.json(content)));

  it("shows one fixed row (no create, search, filters or paging) and never lists News", async () => {
    useTicketPrice();
    renderAt("/news?tab=ticket-price");

    expect(await screen.findByText("Giá vé", { selector: "button" })).toBeInTheDocument();
    expect(screen.getByText("01/06/2023")).toBeInTheDocument();
    expect(screen.getByText("/ticket-price")).toBeInTheDocument();
    expect(
      screen.getByText(
        "Nội dung chỉ dùng để công bố thông tin, không ảnh hưởng đến giá vé thực tế khi bán vé."
      )
    ).toBeInTheDocument();
    expect(screen.getByText("Xem trước").closest("button")).toBeInTheDocument();
    expect(screen.getByText("Chỉnh sửa").closest("button")).toBeInTheDocument();
    expect(screen.queryByText("Thêm bài viết")).not.toBeInTheDocument();
    expect(
      screen.queryByPlaceholderText("Tìm theo tiêu đề hoặc mã bài viết")
    ).not.toBeInTheDocument();
    expect(screen.queryByText(/Tổng \d+ bài viết/)).not.toBeInTheDocument();
    expect(
      requests.some(
        (request) => request.method === "GET" && request.url.pathname === "/api/pos/news"
      )
    ).toBe(false);
  });

  it("previews like the website page: title, date and the content with tables", async () => {
    useTicketPrice();
    renderAt("/news?tab=ticket-price");
    fireEvent.click((await screen.findByText("Xem trước")).closest("button")!);

    const frame = await screen.findByTitle("Xem trước bài viết");
    const html = frame.getAttribute("srcdoc") ?? "";
    expect(html).toContain("(Áp dụng từ ngày 01/06/2023)");
    expect(html).toContain('<td colspan="2">Ngày thường</td>');
    expect(html).toContain("ticket-price-content");
  });

  it("hides Chỉnh sửa without the update permission", async () => {
    useTicketPrice();
    renderAt("/news?tab=ticket-price", ["access", "list", "view"]);

    expect(await screen.findByText("01/06/2023")).toBeInTheDocument();
    expect(screen.queryByText("Chỉnh sửa")).not.toBeInTheDocument();
  });

  it("saves only the changed fields: title and date, without resending the stored HTML", async () => {
    useTicketPrice();
    server.use(
      http.put(TICKET_URL, () => HttpResponse.json({ ...TICKET_PRICE, title: "Giá vé 2027" }))
    );
    const router = renderAt("/news/ticket-price/edit");
    const title = await screen.findByLabelText("Tiêu đề", undefined, editorLoad);
    await screen.findByText(/Trang Giá vé trên website chỉ giữ căn lề/, undefined, editorLoad);
    expect(screen.queryByText("Ảnh đại diện")).not.toBeInTheDocument();
    expect(screen.queryByText("Nhóm bài viết")).not.toBeInTheDocument();

    fireEvent.change(title, { target: { value: "Giá vé 2027" } });
    fireEvent.click(screen.getByText("Lưu thông tin").closest("button")!);

    await waitFor(
      () =>
        expect(requests.find((request) => request.method === "PUT")?.body).toEqual({
          revision: "C".repeat(64),
          title: "Giá vé 2027"
        }),
      slow
    );
    // Mở thẳng trang sửa: lưu xong quay về tab Giá vé.
    await waitFor(() => expect(router.state.location.search).toBe("?tab=ticket-price"), slow);
  });

  it("edits the version read when the editor opens, not the one cached by the tab", async () => {
    // Tab đã tải bản cũ; người khác lưu xong trước khi mở trang sửa.
    queryClient.setQueryData(["news", "ticket-price"], {
      ...TICKET_PRICE,
      title: "Bản cũ trong cache",
      revision: "D".repeat(64)
    });
    useTicketPrice();
    server.use(http.put(TICKET_URL, () => HttpResponse.json(TICKET_PRICE)));
    renderAt("/news/ticket-price/edit");

    const title = await screen.findByLabelText("Tiêu đề", undefined, editorLoad);
    expect(title).toHaveValue("Giá vé");
    fireEvent.change(title, { target: { value: "Giá vé mới" } });
    fireEvent.click(screen.getByText("Lưu thông tin").closest("button")!);

    await waitFor(
      () =>
        expect(requests.find((request) => request.method === "PUT")?.body).toEqual({
          revision: "C".repeat(64),
          title: "Giá vé mới"
        }),
      slow
    );
  });

  it("open then save without changes sends nothing", async () => {
    useTicketPrice();
    renderAt("/news/ticket-price/edit");
    await screen.findByLabelText("Tiêu đề", undefined, editorLoad);

    fireEvent.click(screen.getByText("Lưu thông tin").closest("button")!);

    expect(await screen.findByText("Không có thay đổi để lưu.")).toBeInTheDocument();
    expect(requests.some((request) => request.method === "PUT")).toBe(false);
  });

  it("asks to reload when another staff member saved first (409 NEWS_CHANGED)", async () => {
    useTicketPrice();
    server.use(
      http.put(TICKET_URL, () =>
        HttpResponse.json(
          {
            statusCode: 409,
            code: "NEWS_CHANGED",
            message: "Nội dung Giá vé vừa được người khác thay đổi."
          },
          { status: 409 }
        )
      )
    );
    renderAt("/news/ticket-price/edit");
    fireEvent.change(await screen.findByLabelText("Tiêu đề", undefined, editorLoad), {
      target: { value: "Giá vé (A)" }
    });
    fireEvent.click(screen.getByText("Lưu thông tin").closest("button")!);

    const modal = await findModal("Nội dung Giá vé vừa được người khác thay đổi");
    clickButton(modal, "Tải lại");
    await waitFor(
      () =>
        expect(
          requests.filter(
            (request) =>
              request.method === "GET" && request.url.pathname === "/api/pos/news/ticket-price"
          )
        ).toHaveLength(2),
      slow
    );
  });

  it("refuses to open the editor without the update permission", async () => {
    renderAt("/news/ticket-price/edit", ["access", "list", "view"]);

    expect(await screen.findByText("Bạn chưa có quyền sửa nội dung Giá vé")).toBeInTheDocument();
    expect(requests.some((request) => request.url.pathname === "/api/pos/news/ticket-price")).toBe(
      false
    );
  });
});
