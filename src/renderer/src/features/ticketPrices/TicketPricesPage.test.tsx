import { queryClient } from "@renderer/lib/queryClient";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import TicketPricesPage from "./TicketPricesPage";
import { setupU22Server, U22_TEST_API, U22TestProviders } from "./u22Price.testUtils";

// Giá vé chỉ tải sau khi đã xác định bảng giá (không bao giờ hiện nhầm bảng): chuỗi tải dài hơn 1 giây mặc định.
configure({ asyncUtilTimeout: 5000 });

const DAYPARTS = [
  { id: 2, dateTypeId: 1, name: "Từ 12h đến trước 17h", fromTime: "12:00:00", toTime: "16:59:00" },
  { id: 1, dateTypeId: 1, name: "Trước 12h", fromTime: "08:00:00", toTime: "11:59:00" },
  { id: 3, dateTypeId: 2, name: "Trước 12h", fromTime: "08:00:00", toTime: "11:59:00" }
].map((item) => ({ ...item, deleted: false }));

const SEAT_TYPES = [
  { id: 2, name: "Ghế VIP", positionCode: "V" },
  { id: 1, name: "Ghế thường", positionCode: "T" },
  { id: 9, name: "Ghế đôi", positionCode: "DOI" }
].map((item) => ({ ...item, isSeat: true, deleted: false }));

const priceRow = (
  id: number,
  versionCode: string,
  daypartId: number,
  positionId: number,
  price: number,
  pricingDate: string | null = null
) => ({
  id,
  versionCode,
  daypartId,
  positionId,
  price,
  pricingDate,
  deleted: false,
  createdOnUtc: "2026-01-01T00:00:00.000Z",
  createdUser: "admin",
  updatedOnUtc: "2026-01-01T00:00:00.000Z",
  updatedUser: "admin",
  daypart: DAYPARTS.find((item) => item.id === daypartId),
  position: SEAT_TYPES.find((item) => item.id === positionId)
});

const TICKET_PRICE_ROWS = [
  priceRow(11, "2D", 1, 1, 75000),
  priceRow(12, "3D", 2, 2, 95000),
  priceRow(13, "2D", 3, 1, 85000),
  // Giá riêng ngày 01/01/2027 (giờ VN), không được hiện ở chế độ Giá mặc định.
  priceRow(14, "2D", 1, 1, 99000, "2026-12-31T17:00:00.000Z")
];

const paged = <T,>(items: T[], url: URL) => {
  const current = Number(url.searchParams.get("current") || 1);
  const pageSize = Number(url.searchParams.get("pageSize") || 20);
  return HttpResponse.json({
    data: items.slice((current - 1) * pageSize, current * pageSize),
    total: items.length,
    current,
    pageSize,
    pageCount: Math.ceil(items.length / pageSize) || 1
  });
};

const renderPage = (
  actions: Record<string, boolean> = { access: true, list: true, create: true, update: true },
  rows: ReturnType<typeof priceRow>[] = TICKET_PRICE_ROWS
) => {
  usePermissionStore.setState({ assignments: [{ permissionKey: "ticket_prices", actions }] });
  const state = { pricingGets: 0, deletedIds: [] as number[], pageSizes: [] as number[] };
  let data = [...rows];
  server.use(
    http.get(`${U22_TEST_API}/api/pos/pricing`, ({ request }) => {
      state.pricingGets += 1;
      const url = new URL(request.url);
      state.pageSizes.push(Number(url.searchParams.get("pageSize")));
      return paged(data, url);
    }),
    http.delete(`${U22_TEST_API}/api/pos/pricing/:id`, ({ params }) => {
      state.deletedIds.push(Number(params.id));
      data = data.filter((item) => item.id !== Number(params.id));
      return HttpResponse.json({});
    }),
    http.get(`${U22_TEST_API}/api/pos/day-part`, ({ request }) =>
      paged(DAYPARTS, new URL(request.url))
    ),
    http.get(`${U22_TEST_API}/api/pos/position`, ({ request }) =>
      paged(SEAT_TYPES, new URL(request.url))
    )
  );
  render(
    <U22TestProviders>
      <TicketPricesPage />
    </U22TestProviders>
  );
  return state;
};

const openU22Tab = () => fireEvent.click(screen.getByRole("tab", { name: "Giá vé U22" }));

// Dialog/bảng antd: khi chạy song song toàn bộ test có thể chậm hơn mặc định 5 s (như test voucher giấy).
describe("TicketPricesPage", { timeout: 30000 }, () => {
  beforeEach(() => queryClient.clear());

  it("keeps the Giá vé tab as before and does not read the U22 configuration", async () => {
    const state = await setupU22Server();
    renderPage();

    expect(
      await screen.findByRole("button", {
        name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường"
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Thêm giá vé/ })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chỉnh sửa giá/ })).not.toBeInTheDocument();
    expect(state.getCount).toBe(0);
  });

  it("shows every version in one matrix: seat columns in business order, no pagination", async () => {
    await setupU22Server();
    renderPage();

    await screen.findByRole("button", {
      name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường"
    });
    expect(document.querySelectorAll(".ticket-price-matrix table thead")).toHaveLength(1);
    const headers = within(document.querySelector(".ticket-price-matrix thead") as HTMLElement)
      .getAllByRole("columnheader")
      .map((cell) => cell.textContent);
    expect(headers).toEqual(["Ca chiếu", "Ghế thường", "Ghế VIP", "Ghế đôi"]);
    expect(screen.getByText("2D")).toBeInTheDocument();
    expect(screen.getByText("3D")).toBeInTheDocument();
    expect(screen.getAllByText("Ngày thường").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Cuối tuần / Ngày lễ").length).toBeGreaterThan(0);
    expect(
      screen.getByRole("button", { name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường" })
    ).toHaveTextContent("75.000");
    // Giá riêng theo ngày không trộn vào giá mặc định.
    expect(screen.queryByText(/99\.000/)).not.toBeInTheDocument();
    expect(document.querySelector(".ant-pagination")).toBeNull();
  });

  it("loads every page of prices past 100 records", async () => {
    await setupU22Server();
    const many = Array.from({ length: 130 }, (_, index) =>
      priceRow(1000 + index, `V${index}`, 1, 1, 50000 + index)
    );
    const state = renderPage(undefined, many);

    expect(await screen.findByText("V129")).toBeInTheDocument();
    expect(state.pricingGets).toBe(2);
    expect(state.pageSizes).toEqual([100, 100]);
  });

  it("opens every version by default and collapses/expands one version", async () => {
    await setupU22Server();
    renderPage();
    const cellName = "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường";
    const otherVersionCell = "Sửa giá 3D · Ngày thường · Từ 12h đến trước 17h · Ghế VIP";
    await screen.findByRole("button", { name: cellName });
    expect(screen.getByRole("button", { name: otherVersionCell })).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Mở tất cả|Thu gọn tất cả/ })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Thu gọn phiên bản 2D" }));
    expect(screen.queryByRole("button", { name: cellName })).not.toBeInTheDocument();
    expect(screen.getByRole("button", { name: otherVersionCell })).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Mở rộng phiên bản 2D" }));
    expect(screen.getByRole("button", { name: cellName })).toBeInTheDocument();
  });

  it("opens the edit form of the clicked price with its own values", async () => {
    await setupU22Server();
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Sửa giá 3D · Ngày thường · Từ 12h đến trước 17h · Ghế VIP"
      })
    );

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Cập nhật giá vé")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Nhập mã phiên bản")).toHaveValue("3D");
    expect(within(dialog).getByText("Ghế VIP")).toBeInTheDocument();
    expect(within(dialog).getByText("Từ 12h đến trước 17h")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Nhập giá vé")).toHaveValue("95,000");
  });

  it("prefills the create form from an empty cell and saves nothing on cancel", async () => {
    await setupU22Server();
    const posts: unknown[] = [];
    server.use(
      http.post(`${U22_TEST_API}/api/pos/pricing`, async ({ request }) => {
        posts.push(await request.json());
        return HttpResponse.json({});
      })
    );
    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: "Thêm giá 3D · Ngày thường · Trước 12h · Ghế đôi" })
    );
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("Thêm mới giá vé")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Nhập mã phiên bản")).toHaveValue("3D");
    expect(within(dialog).getByText("Ghế đôi")).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText("Nhập giá vé")).toHaveValue("");

    fireEvent.click(within(dialog).getByRole("button", { name: /Hủy|Cancel/ }));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(posts).toHaveLength(0);
  });

  it("deletes the clicked price after confirmation and reloads the matrix", async () => {
    await setupU22Server();
    const state = renderPage({ access: true, list: true, update: true, delete: true });

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Thao tác giá 2D · Ngày thường · Trước 12h · Ghế thường"
      })
    );
    fireEvent.click(await screen.findByText("Xóa"));
    const dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("2D · Ngày thường · Trước 12h · Ghế thường · giá mặc định");
    fireEvent.click(within(dialog).getByRole("button", { name: /OK|Đồng ý/ }));

    await waitFor(() => expect(state.deletedIds).toEqual([11]));
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường" })
      ).not.toBeInTheDocument()
    );
    expect(state.pricingGets).toBeGreaterThanOrEqual(2);
  });

  it("respects permissions: read-only cells without create/update/delete", async () => {
    await setupU22Server();
    renderPage({ access: true, list: true });

    expect(await screen.findByText("75.000 ₫")).toBeInTheDocument();
    expect(
      screen.queryByRole("button", { name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường" })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Thêm giá / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^Thao tác giá / })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm giá vé/ })).not.toBeInTheDocument();
  });

  it("shows the prices of a specific day without the default ones", async () => {
    await setupU22Server();
    renderPage();
    await screen.findByRole("button", {
      name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường"
    });

    fireEvent.click(screen.getByText("Giá theo ngày cụ thể"));

    const cell = await screen.findByRole("button", {
      name: "Sửa giá 2D · Ngày thường · Trước 12h · Ghế thường · ngày 01/01/2027"
    });
    expect(cell).toHaveTextContent("99.000");
    expect(screen.queryByText(/75\.000/)).not.toBeInTheDocument();
    expect(screen.queryByText(/95\.000/)).not.toBeInTheDocument();
  });

  it("shows the two U22 groups, the 7 days and the last update on the Giá vé U22 tab", async () => {
    await setupU22Server();
    renderPage();

    openU22Tab();

    expect(await screen.findByTestId("u22-group-weekday")).toHaveTextContent("55.000đ");
    expect(screen.getByTestId("u22-group-weekend")).toHaveTextContent("70.000đ");
    expect(screen.getByTestId("u22-day-priceSat")).toHaveTextContent("70.000đ");
    expect(screen.getByTestId("u22-last-update")).toHaveTextContent("migration · 08/11/2026 09:00");
    expect(screen.getByRole("link", { name: "Mở Danh sách ngày" })).toHaveAttribute(
      "href",
      "/holidays"
    );
    expect(screen.queryByRole("button", { name: /Thêm giá vé/ })).not.toBeInTheDocument();
  });

  it("shows Giá riêng từng thứ for a group with weekday-specific prices", async () => {
    await setupU22Server({
      config: {
        priceMon: 55000,
        priceTue: 55000,
        priceWed: 55000,
        priceThu: 55000,
        priceFri: 80000,
        priceSat: 90000,
        priceSun: 90000,
        version: 3,
        updatedUser: "admin",
        updatedOnUtc: "2026-11-08T03:15:00.000Z"
      }
    });
    renderPage();

    openU22Tab();

    expect(await screen.findByTestId("u22-group-weekend")).toHaveTextContent("Giá riêng từng thứ");
    expect(screen.getByTestId("u22-day-priceFri")).toHaveTextContent("80.000đ");
  });

  it("edits through the real API flow: the tab shows the saved prices and version", async () => {
    const state = await setupU22Server();
    renderPage();
    openU22Tab();

    fireEvent.click(await screen.findByRole("button", { name: /Chỉnh sửa giá/ }));
    const dialog = await screen.findByRole("dialog");
    fireEvent.change(within(dialog).getByLabelText("Giá Thứ 2 – Thứ 5"), {
      target: { value: "60000" }
    });
    fireEvent.change(within(dialog).getByLabelText("Giá Thứ 6 – Chủ nhật"), {
      target: { value: "90000" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /Lưu giá/ }));

    await waitFor(() =>
      expect(screen.getByTestId("u22-group-weekday")).toHaveTextContent("60.000đ")
    );
    expect(screen.getByTestId("u22-group-weekend")).toHaveTextContent("90.000đ");
    expect(state.config.version).toBe(2);
    expect(state.putBodies[0]).toMatchObject({ priceMon: 60000, priceSun: 90000, version: 1 });
  });

  it("hides Chỉnh sửa giá without ticket_prices.update", async () => {
    await setupU22Server();
    renderPage({ access: true, list: true, update: false });

    openU22Tab();

    expect(await screen.findByTestId("u22-group-weekday")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chỉnh sửa giá/ })).not.toBeInTheDocument();
  });

  it("503: shows the configuration error with Thử lại, hides Chỉnh sửa giá, never falls back to 55.000đ", async () => {
    const state = await setupU22Server({
      getError: {
        status: 503,
        body: {
          statusCode: 503,
          code: "U22_PRICE_CONFIG_UNAVAILABLE",
          message: "Chưa đọc được cấu hình giá vé U22. Liên hệ quản trị viên."
        }
      }
    });
    renderPage();

    openU22Tab();

    expect(await screen.findByText("Không đọc được cấu hình giá vé U22")).toBeInTheDocument();
    expect(screen.queryByText("55.000đ")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Chỉnh sửa giá/ })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(state.getCount).toBe(2));
  });

  it("Cấu hình phụ thu vé with unsaved changes: changing tab or Làm mới asks first (stay / discard)", async () => {
    await setupU22Server();
    const surcharge = {
      isEnabled: false,
      normalSeatSurcharge: 0,
      vipSeatSurcharge: 5000,
      coupleSeatSurcharge: 20000,
      normal3DSurcharge: 15000,
      holiday3DSurcharge: 25000,
      longFilmMinDuration: 150,
      longFilmSurcharge: 10000,
      version: 1,
      updatedUser: "migration",
      updatedOnUtc: "2026-12-14T03:00:00.000Z"
    };
    let surchargeGets = 0;
    server.use(
      http.get(`${U22_TEST_API}/api/pos/ticket-surcharge/config`, () => {
        surchargeGets += 1;
        return HttpResponse.json(surcharge);
      })
    );
    renderPage();
    fireEvent.click(screen.getByRole("tab", { name: "Cấu hình phụ thu vé" }));
    // Khôi phục + Lưu cấu hình nằm trên header trang, ngay bên phải nút Làm mới.
    const actions = await screen.findByTestId("surcharge-actions");
    const refreshButton = screen.getByRole("button", { name: /Làm mới/ });
    expect(refreshButton.parentElement).toContainElement(actions);
    expect(
      refreshButton.compareDocumentPosition(actions) & Node.DOCUMENT_POSITION_FOLLOWING
    ).toBeTruthy();
    expect(
      within(actions)
        .getAllByRole("button")
        .map((button) => button.textContent)
    ).toEqual(["Khôi phục dữ liệu đã lưu", "Lưu cấu hình"]);
    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
    const findLeaveDialog = () => screen.findByRole("dialog", { name: "Thay đổi chưa được lưu" });

    fireEvent.click(screen.getByRole("tab", { name: "Giá vé thường" }));
    fireEvent.click(
      within(await findLeaveDialog()).getByRole("button", { name: "Tiếp tục chỉnh sửa" })
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
    expect(screen.getByRole("tab", { name: "Cấu hình phụ thu vé" })).toHaveAttribute(
      "aria-selected",
      "true"
    );
    expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute("aria-checked", "true");

    const getsBeforeRefresh = surchargeGets;
    fireEvent.click(screen.getByRole("button", { name: /Làm mới/ }));
    fireEvent.click(within(await findLeaveDialog()).getByRole("button", { name: "Không lưu" }));
    await waitFor(() => expect(surchargeGets).toBe(getsBeforeRefresh + 1));
    await waitFor(() =>
      expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute(
        "aria-checked",
        "false"
      )
    );

    fireEvent.click(screen.getByRole("tab", { name: "Giá vé U22" }));
    expect(await screen.findByTestId("u22-long-film-note")).toBeInTheDocument();
    expect(
      screen.queryByRole("dialog", { name: "Thay đổi chưa được lưu" })
    ).not.toBeInTheDocument();
  });
});
