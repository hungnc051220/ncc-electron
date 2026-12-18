import type { ComponentProps } from "react";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { ListSeat } from "@shared/types";
import Seat from "./Seat";

const createSeat = (overrides: Partial<ListSeat> = {}): ListSeat => ({
  seat: "A1",
  rows: 1,
  column: 1,
  y: 1,
  code: "A1",
  type: 0,
  status: 0,
  floor: 1,
  price: 100000,
  checkinStatus: 0,
  isInvitation: 0,
  isContract: 0,
  isHold: 0,
  positionId: 1,
  positionName: "Thuong",
  ...overrides
});

const renderSeat = (overrides: Partial<ComponentProps<typeof Seat>> = {}) => {
  const onSelect = vi.fn();
  const view = render(
    <Seat
      seat={createSeat()}
      isSelected={false}
      onSelect={onSelect}
      size={40}
      canSelect
      {...overrides}
    />
  );

  return {
    onSelect,
    unmount: view.unmount,
    seatElement: screen.getByText("A1").closest("[data-seat-code='A1']") as HTMLDivElement
  };
};

describe("Seat", () => {
  it("calls onSelect when the seat can be selected", () => {
    const { onSelect, seatElement } = renderSeat();

    fireEvent.click(seatElement);

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ code: "A1" }));
  });

  it("does not select a seat when selection is disabled", () => {
    const { onSelect, seatElement } = renderSeat({ canSelect: false });

    fireEvent.click(seatElement);

    expect(onSelect).not.toHaveBeenCalled();
    expect(seatElement).toHaveClass("cursor-not-allowed");
  });

  it("does not select a seat while another cashier is selecting it", () => {
    const { onSelect, seatElement } = renderSeat({ isSelectingByOther: true });

    fireEvent.click(seatElement);

    expect(onSelect).not.toHaveBeenCalled();
    expect(seatElement).toHaveClass("ring-1");
  });

  it("allows an already selected seat to be removed after another POS claims it", () => {
    const { onSelect, seatElement } = renderSeat({
      isSelected: true,
      isSelectingByOther: true
    });

    fireEvent.click(seatElement);

    expect(onSelect).toHaveBeenCalledWith(expect.objectContaining({ code: "A1" }));
  });

  it("shows pending and conflicted ownership states", () => {
    const pendingSeat = renderSeat({ isSelected: true, isSelectionPending: true });
    expect(pendingSeat.seatElement).toHaveClass("ring-sky-300");
    expect(pendingSeat.seatElement).not.toHaveClass("animate-pulse");
    expect(pendingSeat.seatElement).toHaveAttribute("data-seat-selection-state", "pending");
    expect(
      pendingSeat.seatElement.querySelector("[data-seat-pending-indicator]")
    ).not.toBeInTheDocument();
    pendingSeat.unmount();

    const conflictedSeat = renderSeat({ isSelected: true, isSelectionConflicted: true });
    expect(conflictedSeat.seatElement).toHaveClass("ring-red-500");
    expect(conflictedSeat.seatElement).not.toHaveClass("animate-pulse");
    expect(conflictedSeat.seatElement).toHaveAttribute("data-seat-selection-state", "conflicted");
    expect(conflictedSeat.seatElement.querySelector(".seat-conflict-flash")).toBeInTheDocument();
    expect(
      conflictedSeat.seatElement.querySelector("[data-seat-conflict-indicator]")
    ).not.toBeInTheDocument();
  });

  it("renders selected seats with the selected state color", () => {
    const { seatElement } = renderSeat({ isSelected: true });

    expect(seatElement).toHaveClass("bg-whis", "text-white");
    expect(seatElement).not.toHaveClass("animate-pulse");
    expect(seatElement).toHaveAttribute("data-seat-selection-state", "confirmed");
  });

  it("renders sold and hold states with the correct priority styling", () => {
    const { seatElement } = renderSeat({
      seat: createSeat({ status: 1, isHold: 1 })
    });

    expect(seatElement).toHaveClass("bg-roshi", "text-white");
  });

  it("renders pending payment seats in their own blinking orange, not as sold or hold seats", () => {
    const { seatElement } = renderSeat({
      seat: createSeat({ status: 1, isHold: 1 }),
      isPendingPayment: true
    });

    expect(seatElement).toHaveClass("bg-orange-500", "text-white", "seat-pending-payment");
    expect(seatElement).not.toHaveClass("bg-trunks");
    expect(seatElement).not.toHaveClass("bg-roshi");
  });

  it("stops blinking a pending payment seat while it is selected, dimmed or marked for cancel", () => {
    for (const state of [{ isSelected: true }, { isDimmed: true }, { isCancelRelated: true }]) {
      const { seatElement, unmount } = renderSeat({
        seat: createSeat({ status: 1 }),
        isPendingPayment: true,
        ...state
      });
      expect(seatElement).not.toHaveClass("seat-pending-payment");
      unmount();
    }
  });

  it("renders the sold color whenever the seat status is sold", () => {
    const { seatElement } = renderSeat({
      seat: createSeat({ status: 1 })
    });

    expect(seatElement).toHaveClass("bg-trunks", "text-white");
  });

  it("distinguishes the directly clicked cancel seat from related order seats", () => {
    const related = renderSeat({ isSelected: true, isCancelRelated: true });
    expect(related.seatElement).toHaveClass("bg-red-400", "dark:bg-red-700", "z-10");
    related.unmount();

    const primarySeat = renderSeat({
      isSelected: true,
      isCancelRelated: true,
      isCancelPrimary: true
    }).seatElement;
    expect(primarySeat).toHaveClass("bg-red-600", "dark:bg-red-500", "z-20");
  });
});
