import { usePlanDeskStore } from "@renderer/store/planDesk.store";
import { render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import TraySplit from "./TraySplit";

const trayBasis = (boxWidth: number, trayWidth: number) => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(boxWidth);
  usePlanDeskStore.setState({ trayWidth });
  render(
    <TraySplit open tray="Khay" collapsed={null}>
      Lịch
    </TraySplit>
  );
  return screen.getByText("Khay").style.minWidth;
};

describe("TraySplit", () => {
  const original = window.ResizeObserver;
  beforeEach(() => {
    // Bản giả trong test/setup.ts là arrow function, `new ResizeObserver()` không dùng được.
    window.ResizeObserver = class {
      observe() {}
      unobserve() {}
      disconnect() {}
    };
  });
  afterEach(() => {
    vi.restoreAllMocks();
    window.ResizeObserver = original;
    usePlanDeskStore.setState(usePlanDeskStore.getInitialState());
  });

  it("bề rộng lưu từ màn lớn thu về một nửa cửa sổ nhỏ, không che lịch và không mất giá trị đã lưu", () => {
    expect(trayBasis(1000, 900)).toBe("494px");
    expect(usePlanDeskStore.getState().trayWidth).toBe(900);
  });

  it("đủ chỗ thì giữ đúng bề rộng đã lưu", () => {
    expect(trayBasis(1800, 360)).toBe("354px");
  });
});
