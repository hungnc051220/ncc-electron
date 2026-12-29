import type { PlanCinemaProps } from "@shared/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PlanSwitcher from "./PlanSwitcher";

vi.mock("@renderer/hooks/planCinemas/usePlanCinemas", () => ({
  usePlanCinemas: () => ({ data: { data: [], total: 0 }, isFetching: false, isError: false })
}));
vi.mock("@renderer/hooks/planCinemas/usePlanStatusCounts", () => ({
  usePlanStatusCounts: () => ({ updating: 1, pending: 2, approved: 3 })
}));

describe("PlanSwitcher", () => {
  it.each([
    ["đang cập nhật", 0, /Đang cập nhật/],
    ["chờ duyệt", 1, /Chờ duyệt/],
    ["bị từ chối", 2, /Đang cập nhật/],
    ["đã duyệt", 3, /Đã duyệt/]
  ])("kế hoạch %s: mở đúng nhóm trạng thái", async (_, status, tab) => {
    const plan = { id: 1, name: "Kế hoạch tuần 1", status } as PlanCinemaProps;
    render(<PlanSwitcher planId={1} plan={plan} onSelect={vi.fn()} />);
    fireEvent.click(screen.getByRole("button", { name: /Kế hoạch tuần 1/ }));
    expect(await screen.findByRole("tab", { name: tab })).toHaveAttribute("aria-selected", "true");
  });
});
