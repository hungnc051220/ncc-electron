import {
  ordersApi,
  type PrintOnlineOrderRow,
  type PrintOnlineOrdersQuery,
  type PrintOnlineOrdersResponse
} from "@renderer/api/orders.api";
import { queryClient } from "@renderer/lib/queryClient";
import { buildTicketsFromOrder } from "@renderer/lib/utils";
import { usePermissionStore } from "@renderer/store/permission.store";
import type { OrderDetailProps } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import PrintOnlineTicketsPage from "./PrintOnlineTicketsPage";

vi.mock("@renderer/api/orders.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/api/orders.api")>();
  return {
    ...actual,
    ordersApi: {
      ...actual.ordersApi,
      getPrintOnline: vi.fn(),
      getDetail: vi.fn(),
      markPrinted: vi.fn(),
      unmarkPrinted: vi.fn()
    }
  };
});

vi.mock("@renderer/lib/utils", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/lib/utils")>();
  return { ...actual, buildTicketsFromOrder: vi.fn() };
});

const makeRow = (orderId: number, overrides: Partial<PrintOnlineOrderRow> = {}) =>
  ({
    orderId,
    barCode: `XK00${orderId}`,
    customerName: `Khách ${orderId}`,
    customerPhone: `09000000${orderId}`,
    printedOnUtc: null,
    isPrinted: false,
    filmId: 1,
    filmName: "Phim A",
    roomId: 1,
    roomName: "P1",
    projectDate: "2026-11-28",
    projectTime: "2026-11-28T19:30:00",
    ticketCount: 2,
    seats: "A1, A2",
    ...overrides
  }) satisfies PrintOnlineOrderRow;

const response = (data: PrintOnlineOrderRow[]): PrintOnlineOrdersResponse => ({
  data,
  total: data.length,
  current: 1,
  pageCount: 1,
  pageSize: 100,
  facets: {
    films: [
      { id: 1, name: "Phim A", count: 2 },
      { id: 2, name: "Phim B", count: 1 }
    ],
    rooms: [{ id: 1, name: "P1", count: 3 }]
  },
  summary: { totalOrders: 3, printedOrders: 1, totalTickets: 6 }
});

const lastQuery = () =>
  vi.mocked(ordersApi.getPrintOnline).mock.calls.at(-1)?.[0] as PrintOnlineOrdersQuery;

const renderPage = (initialEntry = "/print-online-tickets") => {
  usePermissionStore.setState({
    assignments: [
      {
        permissionKey: "print_online_tickets",
        actions: { access: true, view: true, print: true }
      }
    ]
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter initialEntries={[initialEntry]}>
            <PrintOnlineTicketsPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

describe("PrintOnlineTicketsPage", () => {
  beforeEach(() => {
    vi.mocked(ordersApi.getPrintOnline).mockReset();
    vi.mocked(ordersApi.getPrintOnline).mockResolvedValue(
      response([makeRow(1), makeRow(2), makeRow(3, { isPrinted: true })])
    );
    vi.mocked(ordersApi.getDetail).mockResolvedValue({
      order: { id: 1 }
    } as unknown as OrderDetailProps);
    vi.mocked(ordersApi.markPrinted).mockResolvedValue({});
    vi.mocked(buildTicketsFromOrder).mockResolvedValue([{ seat: "A1" }] as never);
    window.api = {
      printTickets: vi.fn().mockResolvedValue(undefined)
    } as unknown as typeof window.api;
  });

  it("gọi API theo ngày chiếu, trang 1, 20 đơn và hiển thị tổng hợp", async () => {
    renderPage();

    expect(await screen.findByText("XK001")).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ channel: "online", current: 1, pageSize: 20 });
    expect(lastQuery().projectDate).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(await screen.findByTestId("print-online-summary")).toHaveTextContent(
      "Tổng cả ngày: 3 đơn · Đã in: 1 · Chưa in: 2"
    );
  });

  it("gửi từ khóa tìm kiếm lên server sau debounce", async () => {
    renderPage();
    await screen.findByText("XK001");

    fireEvent.change(screen.getByLabelText("Tìm kiếm đơn"), { target: { value: " zz003 " } });

    await waitFor(() => expect(lastQuery().keyword).toBe("zz003"));
    expect(lastQuery().current).toBe(1);
  });

  it("sắp xếp từ header gửi sortField/sortOrder lên server", async () => {
    renderPage();
    await screen.findByText("XK001");

    fireEvent.click(screen.getByRole("columnheader", { name: /Tên khách hàng/ }));
    await waitFor(() =>
      expect(lastQuery()).toMatchObject({ sortField: "customerName", sortOrder: "asc" })
    );

    fireEvent.click(screen.getByRole("columnheader", { name: /Tên khách hàng/ }));
    await waitFor(() => expect(lastQuery().sortOrder).toBe("desc"));
  });

  it("in vé tải chi tiết đơn rồi mới in và đánh dấu đã in", async () => {
    renderPage();

    const row = (await screen.findByText("XK001")).closest("tr") as HTMLElement;
    fireEvent.click(within(row).getByLabelText("Thao tác"));
    fireEvent.click(await screen.findByText("In vé"));

    await waitFor(() =>
      expect(vi.mocked(ordersApi.markPrinted).mock.calls[0]?.[0]).toMatchObject({ orderId: 1 })
    );
    expect(ordersApi.getDetail).toHaveBeenCalledWith(1);
    expect(vi.mocked(window.api.printTickets).mock.calls[0]?.[0]).toEqual([{ seat: "A1" }]);
  });

  it("tab offline không tải sẵn danh sách, chỉ tìm khi có từ khóa và tìm trên mọi ngày", async () => {
    renderPage("/print-online-tickets?tab=offline");
    const offlineQueries = () =>
      vi
        .mocked(ordersApi.getPrintOnline)
        .mock.calls.map(([query]) => query)
        .filter((query) => query.channel === "offline");

    const panel = screen
      .getAllByRole("tabpanel", { hidden: true })
      .find((element) => element.id.endsWith("panel-offline")) as HTMLElement;
    expect(within(panel).getByText(/để tìm đơn offline/)).toBeInTheDocument();
    expect(offlineQueries()).toHaveLength(0);

    fireEvent.change(screen.getByLabelText("Tìm kiếm đơn offline"), {
      target: { value: "XK001" }
    });

    await waitFor(() => expect(offlineQueries().at(-1)).toMatchObject({ keyword: "XK001" }), {
      timeout: 3000
    });
    expect(offlineQueries().at(-1)?.projectDate).toBeUndefined();
    expect(await within(panel).findByText("XK001")).toBeInTheDocument();
    expect(within(panel).getByText(/Tìm thấy/)).toHaveTextContent("Tìm thấy 3 đơn");
  });
});
