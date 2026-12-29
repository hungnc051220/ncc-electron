// Menu chuột phải: đúng thao tác theo quyền, ngày đã qua, nhóm đang chọn; xóa vẫn phải xác nhận.
import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { queryClient } from "@renderer/lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { usePlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { useScreeningSelection } from "../../hooks/useScreeningSelection";
import { DATE, fakeWorkspace, screening } from "../../testUtils";
import { usePlanMenus } from "./usePlanMenus";

const spyOnDelete = () => vi.spyOn(planScreeningsApi, "delete").mockResolvedValue([]);
let remove: ReturnType<typeof spyOnDelete>;
beforeEach(() => {
  remove = spyOnDelete();
});

const onBulkAdd = vi.fn();
const onRemoveDay = vi.fn();
const Desk = ({ ws }: { ws: PlanWorkspace }) => {
  const scheduler = usePlanScheduler(ws);
  const selection = useScreeningSelection(ws);
  const menus = usePlanMenus({
    ws,
    scheduler,
    selection,
    onCopy: vi.fn(),
    onBulkAdd,
    onOpenDay: vi.fn(),
    onRemoveDay
  });
  return (
    <>
      {ws.screenings.map((item) => (
        <button
          key={item.id}
          onClick={() => selection.set([...selection.ids, item.id])}
          onContextMenu={(event) => menus.screening(event, item, { onDetail: vi.fn() })}
        >
          suất {item.id}
        </button>
      ))}
      <button onContextMenu={(event) => menus.day(event, DATE)}>ngày</button>
      <div onContextMenu={(event) => menus.slot(event, { roomId: 1, date: DATE, start: 1200 })}>
        phòng <input aria-label="ô nhập" />
      </div>
      <button onContextMenu={(event) => menus.film(event, 1, {})}>phim</button>
      {menus.menu.node}
    </>
  );
};
const setup = (extra: Partial<PlanWorkspace> = {}) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <Desk
            ws={fakeWorkspace({
              screenings: [screening(1, "09:00"), screening(2, "14:00")],
              ...extra
            })}
          />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
const openMenu = (text: string) =>
  fireEvent.contextMenu(screen.getByText(text), { clientX: 50, clientY: 50 });
const item = (name: RegExp) => screen.findByRole("menuitem", { name });
const names = () => screen.getAllByRole("menuitem").map((element) => element.textContent);

describe("menu chuột phải", () => {
  it("xóa suất: chỉ gửi sau khi xác nhận, đúng suất đã bấm", async () => {
    setup();
    openMenu("suất 2");
    fireEvent.click(await item(/Xóa suất chiếu/));
    const confirm = await screen.findByRole("button", { name: "Xóa 1 suất" });
    expect(remove).not.toHaveBeenCalled();
    fireEvent.click(confirm);
    await waitFor(() => expect(remove).toHaveBeenCalledWith([2]));
  });

  it("suất trong nhóm đang chọn: menu áp dụng cho cả nhóm", async () => {
    setup();
    fireEvent.click(screen.getByText("suất 1"));
    fireEvent.click(screen.getByText("suất 2"));
    openMenu("suất 2");
    expect(await screen.findByText("2 suất đang chọn")).toBeInTheDocument();
    expect(await item(/Xóa 2 suất/)).toBeInTheDocument();
  });

  it("chỉ có quyền xem: không còn mục nào sửa dữ liệu", async () => {
    setup({ can: { view: true, update: false, delete: false, online: false } as never });
    openMenu("suất 1");
    await item(/Xem chi tiết/);
    expect(names()).toEqual(["Xem chi tiết", "Mở trong Xếp lịch"]);
  });

  it("suất đã qua ngày: không chuyển phòng, không xóa được", async () => {
    setup({ screenings: [{ ...screening(1, "09:00"), isPastDay: true }] });
    openMenu("suất 1");
    expect(await item(/Xóa suất chiếu/)).toHaveAttribute("aria-disabled", "true");
    expect(await item(/Chuyển sang phòng/)).toHaveAttribute("aria-disabled", "true");
  });

  it("mọi phòng đều bận: Chuyển sang phòng mờ và nêu lý do", async () => {
    setup({
      screenings: [1, 2, 3].map((roomId) => screening(roomId, "09:00", { roomId }))
    });
    openMenu("suất 1");
    expect(await item(/Không có phòng trống/)).toHaveAttribute("aria-disabled", "true");
  });

  it("thẻ ngày: chọn mọi suất, Xóa ngày nêu số suất còn lại; phòng thì xóa suất của phòng", async () => {
    setup();
    openMenu("ngày");
    expect(await item(/Chọn 2 suất/)).toBeInTheDocument();
    fireEvent.click(await item(/Xóa ngày.*Còn 2 suất/));
    expect(onRemoveDay).toHaveBeenCalledWith(DATE);
    openMenu("phòng");
    expect(await item(/Xóa 2 suất của phòng/)).toBeInTheDocument();
  });

  it("phim còn suất: không xóa khỏi kế hoạch được, thêm suất mở form có sẵn phim", async () => {
    setup();
    openMenu("phim");
    expect(await item(/Xóa phim khỏi kế hoạch/)).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(await item(/Thêm suất cho phim này/));
    expect(onBulkAdd).toHaveBeenCalledWith(expect.objectContaining({ filmId: 1 }));
  });

  it("Esc đóng menu; ô nhập giữ menu Sao chép / Dán của ứng dụng", async () => {
    setup();
    openMenu("ngày");
    await item(/Chọn 2 suất/);
    fireEvent.keyDown(window, { key: "Escape" });
    await waitFor(() => expect(screen.queryByRole("menuitem")).not.toBeInTheDocument());
    // `true`: trình duyệt không bị chặn menu mặc định.
    expect(fireEvent.contextMenu(screen.getByLabelText("ô nhập"))).toBe(true);
    expect(screen.queryByRole("menuitem")).not.toBeInTheDocument();
  });
});
