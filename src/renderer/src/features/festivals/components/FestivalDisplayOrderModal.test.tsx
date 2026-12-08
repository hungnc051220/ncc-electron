import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { server } from "@renderer/test/msw/server";
import type { FestivalDisplayOrderItem } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { keyboardDrag, mockSortableLayout } from "../sortableTestUtils";
import FestivalDisplayOrderModal from "./FestivalDisplayOrderModal";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://festival-order.test";
const ORDER_URL = `${API}/api/pos/festivals/display-order`;

const item = (id: number, version: number, overrides: Partial<FestivalDisplayOrderItem> = {}) => ({
  id,
  name: `LHP ${id}`,
  bannerUrl: null,
  startDate: "2026-12-10",
  endDate: "2026-12-20",
  displayFrom: "2026-12-06",
  displayTo: "2026-12-31",
  displayOrder: id,
  version,
  displayStatus: "VISIBLE" as const,
  ...overrides
});

const LIST = [
  item(31, 4),
  item(32, 1, { displayStatus: "SCHEDULED", startDate: "2026-12-24", endDate: "2026-12-24" }),
  item(33, 7)
];

let getCount: number;
let patchBodies: unknown[];

const renderModal = (canUpdate = true) => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <FestivalDisplayOrderModal open canUpdate={canUpdate} onClose={onClose} />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { onClose };
};

const rowIds = () =>
  screen
    .getAllByTestId("festival-order-row")
    .map((row) => Number(row.getAttribute("data-festival-id")));

const saveButton = () => screen.getByText("Lưu thứ tự").closest("button")!;
const slow = { timeout: 4000 };

beforeEach(async () => {
  await initApi(API);
  useAuthStore.getState().login("staff-token", "staff-refresh", 12);
  mockSortableLayout();
  getCount = 0;
  patchBodies = [];
  server.use(
    http.get(ORDER_URL, () => {
      getCount += 1;
      return HttpResponse.json({ items: LIST, today: "2026-12-06" });
    })
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("FestivalDisplayOrderModal", { timeout: 30_000 }, () => {
  it("lists events with dates and display tags; Save stays disabled until the order changes", async () => {
    renderModal();

    expect(await screen.findByText("LHP 31", {}, slow)).toBeInTheDocument();
    expect(rowIds()).toEqual([31, 32, 33]);
    expect(screen.getAllByText("Đang hiển thị")).toHaveLength(2);
    expect(screen.getByText("Chờ hiển thị")).toBeInTheDocument();
    expect(screen.getByText("Diễn ra 24/12/2026")).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự LHP 31"), 1);
    expect(rowIds()).toEqual([32, 31, 33]);
    expect(saveButton()).not.toBeDisabled();

    // Back to the saved order = unchanged again.
    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự LHP 31"), -1);
    expect(rowIds()).toEqual([31, 32, 33]);
    expect(saveButton()).toBeDisabled();
  });

  it("sends the new order with the read versions, then closes", async () => {
    server.use(
      http.patch(ORDER_URL, async ({ request }) => {
        patchBodies.push(await request.json());
        return HttpResponse.json({ items: LIST, today: "2026-12-06" });
      })
    );
    const { onClose } = renderModal();
    await screen.findByText("LHP 33", {}, slow);

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự LHP 33"), -2);
    expect(rowIds()).toEqual([33, 31, 32]);
    fireEvent.click(saveButton());

    await waitFor(() => expect(onClose).toHaveBeenCalled(), slow);
    expect(patchBodies).toEqual([
      {
        items: [
          { festivalId: 33, version: 7 },
          { festivalId: 31, version: 4 },
          { festivalId: 32, version: 1 }
        ]
      }
    ]);
    expect(await screen.findByText("Đã lưu thứ tự hiển thị Liên hoan phim")).toBeInTheDocument();
  });

  it("keeps the local order on 409 FESTIVAL_ORDER_CHANGED until the user reloads", async () => {
    server.use(
      http.patch(ORDER_URL, () =>
        HttpResponse.json(
          {
            statusCode: 409,
            code: "FESTIVAL_ORDER_CHANGED",
            message: "Danh sách Liên hoan phim đã thay đổi.",
            details: { reason: "VERSION_CHANGED", festivalIds: [31] }
          },
          { status: 409 }
        )
      )
    );
    const { onClose } = renderModal();
    await screen.findByText("LHP 31", {}, slow);

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự LHP 31"), 2);
    fireEvent.click(saveButton());

    const alert = (
      await screen.findByText("Danh sách Liên hoan phim vừa thay đổi", {}, slow)
    ).closest(".ant-alert") as HTMLElement;
    expect(alert).toHaveTextContent("Danh sách Liên hoan phim đã thay đổi.");
    expect(rowIds()).toEqual([32, 33, 31]);
    expect(saveButton()).toBeDisabled();
    expect(onClose).not.toHaveBeenCalled();

    fireEvent.click(within(alert).getByText("Tải lại").closest("button")!);
    await waitFor(() => expect(getCount).toBe(2), slow);
    await waitFor(() => expect(rowIds()).toEqual([31, 32, 33]));
    expect(screen.queryByText("Danh sách Liên hoan phim vừa thay đổi")).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("is read-only without update permission", async () => {
    renderModal(false);
    await screen.findByText("LHP 31", {}, slow);

    expect(screen.queryByText("Lưu thứ tự")).not.toBeInTheDocument();
    expect(screen.getByText("Đóng")).toBeInTheDocument();
    expect(screen.getByLabelText("Kéo để đổi thứ tự LHP 31")).toBeDisabled();
  });

  it("explains an empty list", async () => {
    server.use(http.get(ORDER_URL, () => HttpResponse.json({ items: [], today: "2026-12-06" })));
    renderModal();

    expect(
      await screen.findByText(
        "Không có Liên hoan phim nào đang công khai và còn hạn hiển thị.",
        {},
        slow
      )
    ).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });
});
