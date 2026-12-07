import type { ListSeat, PlanScreeningDetailProps } from "@shared/types";
import { render, screen, waitFor } from "@testing-library/react";
import type { ComponentProps } from "react";
import { MemoryRouter } from "react-router";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import Seats from "./Seats";

vi.mock("@renderer/hooks/seatTypes/useSeatTypes", () => ({
  useSeatTypes: () => ({ data: { data: [] } })
}));
vi.mock("react-selecto", () => ({ default: () => null }));
vi.mock("./TooltipFloating", () => ({ default: () => null }));

/** `new Image()` giả: ghi nhận mọi ảnh được nạp trước (sơ đồ ghế POS không được nạp ảnh icon nào). */
const requestedImages: string[] = [];
class FakeImage {
  onload: (() => void) | null = null;
  onerror: (() => void) | null = null;
  set src(value: string) {
    requestedImages.push(value);
    setTimeout(() => this.onload?.(), 0);
  }
}

const originalImage = globalThis.Image;

beforeAll(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      disconnect() {}
      unobserve() {}
    }
  );
  vi.stubGlobal("requestAnimationFrame", (callback: FrameRequestCallback) => {
    callback(0);
    return 1;
  });
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  vi.stubGlobal("Image", FakeImage);
  Object.defineProperty(HTMLElement.prototype, "clientWidth", {
    configurable: true,
    get: () => 600
  });
  Object.defineProperty(HTMLElement.prototype, "clientHeight", {
    configurable: true,
    get: () => 400
  });
});

afterAll(() => {
  vi.stubGlobal("Image", originalImage);
});

beforeEach(() => {
  requestedImages.length = 0;
});

const seat = (code: string, column: number, overrides: Partial<ListSeat> = {}): ListSeat => ({
  seat: String(column),
  rows: 1,
  column,
  y: 1,
  code,
  type: 0,
  status: 0,
  floor: 1,
  price: 100000,
  checkinStatus: 0,
  isInvitation: 0,
  isContract: 0,
  isHold: 0,
  positionId: 1,
  positionName: "Ghế thường",
  ...overrides
});

// Ghế đã bán thường/VIP/đôi, ghế trống, giữ chỗ, hợp đồng, vé mời.
const SEATS: ListSeat[] = [
  seat("A1", 1, { status: 1 }),
  seat("A2", 2, { status: 1, type: 1, positionId: 2 }),
  seat("A3", 3, { status: 1, type: 2, positionId: 3 }),
  seat("A4", 4),
  seat("A5", 5, { status: 1, isHold: 1 }),
  seat("A6", 6, { status: 1, isContract: 1 }),
  seat("A7", 7, { status: 1, isInvitation: 1 })
];

const data = {
  id: 1,
  filmId: 10,
  roomId: 20,
  projectDate: "2026-11-20",
  projectTime: "2026-11-20T10:00:00.000Z",
  noOnlineChairF1: "",
  noOnlineChairF2: "",
  noOnlineChairF3: "",
  roomInfo: { id: 20, name: "1" },
  filmInfo: { id: 10, filmName: "Phim" },
  listSeats: [SEATS]
} as unknown as PlanScreeningDetailProps;

const renderSeats = (props: Partial<ComponentProps<typeof Seats>> = {}) =>
  render(
    <MemoryRouter>
      <Seats
        data={data}
        orders={[]}
        currentPlanScreeningId={1}
        seatTypes={[]}
        selectedSeats={[]}
        setSelectedSeats={vi.fn()}
        {...props}
      />
    </MemoryRouter>
  );

const cell = (code: string) =>
  document.querySelector<HTMLDivElement>(`[data-seat-code='${code}']`)!;

// Nghiệp vụ 07/12/2026: icon ghế tùy chỉnh chỉ hiển thị cho khách trên Website và Mobile App NCC. Màn bán vé POS
// (nhân viên và màn hình khách) luôn dùng màu + mã ghế mặc định; Preview trong Cấu hình icon ghế vẫn dùng `Seat`.
describe("Seats on the POS ticket sale screen", () => {
  it("shows color + seat code on every seat, sold or not, and never an image", async () => {
    renderSeats();

    await waitFor(() => expect(cell("A1")).not.toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 10));
    SEATS.forEach(({ code }) => expect(cell(code)).toHaveTextContent(code));
    expect(document.querySelectorAll("[data-seat-code] img")).toHaveLength(0);
    expect(requestedImages).toEqual([]);
  });

  it("keeps the default sold seat legend", () => {
    renderSeats();

    expect(screen.getByText("Ghế đã bán").previousElementSibling?.tagName).not.toBe("IMG");
  });

  it("keeps the default UI in cancel mode", async () => {
    renderSeats({ cancelMode: true });

    await new Promise((resolve) => setTimeout(resolve, 10));
    expect(document.querySelectorAll("[data-seat-code] img")).toHaveLength(0);
    expect(cell("A1")).toHaveTextContent("A1");
  });
});
