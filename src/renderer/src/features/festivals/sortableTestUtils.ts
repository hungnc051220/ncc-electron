/**
 * Test helpers for the dnd-kit lists of the festival screens (Vitest + jsdom only, never imported by the app).
 * jsdom has no layout, so sortable rows get fake stacked rectangles and keyboard dragging can be exercised the
 * way a user does it: focus the handle, Space to lift, arrows to move, Space to drop.
 */
import { act, fireEvent } from "@testing-library/react";
import { vi } from "vitest";

const ROW_HEIGHT = 48;
const SORTABLE_ROW_SELECTOR = "tr[data-row-key], li[data-festival-id]";

const rect = (top: number, height: number): DOMRect =>
  ({
    x: 0,
    y: top,
    top,
    left: 0,
    width: 600,
    height,
    right: 600,
    bottom: top + height,
    toJSON: () => ({})
  }) as DOMRect;

/** Stacks sortable rows vertically (by position among their siblings) and stubs `scrollIntoView`. */
export const mockSortableLayout = () => {
  const original = HTMLElement.prototype.getBoundingClientRect;
  vi.spyOn(HTMLElement.prototype, "getBoundingClientRect").mockImplementation(function (
    this: HTMLElement
  ) {
    if (!this.matches(SORTABLE_ROW_SELECTOR)) return original.call(this);
    const siblings = Array.from(this.parentElement?.children ?? []).filter((element) =>
      element.matches(SORTABLE_ROW_SELECTOR)
    );
    return rect(siblings.indexOf(this) * ROW_HEIGHT, ROW_HEIGHT);
  });
  Object.defineProperty(Element.prototype, "scrollIntoView", {
    configurable: true,
    writable: true,
    value: vi.fn()
  });
};

const nextTick = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 0)));

/** Keyboard drag from a handle: `steps` > 0 moves down, < 0 moves up; `cancel` presses Escape instead of dropping. */
export const keyboardDrag = async (handle: HTMLElement, steps: number, cancel = false) => {
  handle.focus();
  fireEvent.keyDown(handle, { key: " ", code: "Space" });
  // The sensor attaches its document listeners on the next tick.
  await nextTick();
  const key = steps > 0 ? "ArrowDown" : "ArrowUp";
  for (let step = 0; step < Math.abs(steps); step++) {
    fireEvent.keyDown(document, { key, code: key });
    await nextTick();
  }
  if (cancel) fireEvent.keyDown(document, { key: "Escape", code: "Escape" });
  else fireEvent.keyDown(document, { key: " ", code: "Space" });
  await nextTick();
};
