import type { FestivalFilmRow } from "../festival.utils";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { ConfigProvider } from "antd";
import { useState } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { keyboardDrag, mockSortableLayout } from "../sortableTestUtils";
import FestivalFilmTable from "./FestivalFilmTable";

const row = (filmId: number, filmName: string): FestivalFilmRow => ({
  filmId,
  filmName,
  filmNameEn: null,
  imageUrl: null,
  statusCode: "FESTIVAL",
  statusName: "Liên hoan phim",
  filmPublished: true,
  filmSellOnline: true,
  filmDeleted: false,
  isPublished: true,
  warnings: [],
  scheduleStatus: "NO_SCHEDULE",
  nextScreeningAt: null,
  lastScreeningAt: null,
  upcomingScreenings: 0,
  onSaleScreenings: 0
});

const INITIAL = [row(1, "Phim A"), row(2, "Phim B"), row(3, "Phim C")];

/** Controlled wrapper like the form: keeps the rows and reports every change. */
const Harness = ({
  editable = true,
  onChange
}: {
  editable?: boolean;
  onChange: (rows: FestivalFilmRow[]) => void;
}) => {
  const [rows, setRows] = useState(INITIAL);
  return (
    <ConfigProvider theme={{ token: { motion: false } }}>
      <FestivalFilmTable
        rows={rows}
        editable={editable}
        ineligible={[]}
        onChange={(next) => {
          setRows(next);
          onChange(next);
        }}
      />
    </ConfigProvider>
  );
};

const orderOnScreen = () =>
  within(screen.getByTestId("festival-film-table"))
    .getAllByText(/^Mã phim #\d+$/)
    .map((element) => Number(element.textContent?.replace(/\D/g, "")));

beforeEach(() => {
  mockSortableLayout();
});

describe("FestivalFilmTable", () => {
  it("has drag handles, poster, schedule, visible switch and remove, but no up/down buttons", () => {
    render(<Harness onChange={vi.fn()} />);

    expect(screen.getAllByText("Poster").length).toBeGreaterThan(0);
    expect(screen.getAllByText("Lịch chiếu").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Kéo để đổi thứ tự Phim A (#1)")).toBeInTheDocument();
    expect(screen.getByLabelText("Hiện Phim A (#1) trong Liên hoan phim")).toBeInTheDocument();
    expect(screen.getByLabelText("Bỏ Phim A (#1) khỏi Liên hoan phim")).toBeInTheDocument();
    expect(screen.queryByLabelText(/^Đưa .* (lên|xuống)$/)).not.toBeInTheDocument();
  });

  it("reorders with the keyboard (Space, arrow, Space)", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự Phim A (#1)"), 2);

    expect(onChange).toHaveBeenLastCalledWith([
      expect.objectContaining({ filmId: 2 }),
      expect.objectContaining({ filmId: 3 }),
      expect.objectContaining({ filmId: 1 })
    ]);
    expect(orderOnScreen()).toEqual([2, 3, 1]);

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự Phim C (#3)"), -1);
    expect(orderOnScreen()).toEqual([3, 2, 1]);
  });

  it("keeps the order when a keyboard drag is cancelled with Escape", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);

    await keyboardDrag(screen.getByLabelText("Kéo để đổi thứ tự Phim A (#1)"), 1, true);

    expect(onChange).not.toHaveBeenCalled();
    expect(orderOnScreen()).toEqual([1, 2, 3]);
  });

  it("hides/removes films and locks everything when not editable", () => {
    const onChange = vi.fn();
    const { unmount } = render(<Harness onChange={onChange} />);

    fireEvent.click(screen.getByLabelText("Hiện Phim B (#2) trong Liên hoan phim"));
    expect(onChange).toHaveBeenLastCalledWith(
      expect.arrayContaining([expect.objectContaining({ filmId: 2, isPublished: false })])
    );
    fireEvent.click(screen.getByLabelText("Bỏ Phim C (#3) khỏi Liên hoan phim"));
    expect(orderOnScreen()).toEqual([1, 2]);
    unmount();

    render(<Harness editable={false} onChange={onChange} />);
    expect(screen.getByLabelText("Kéo để đổi thứ tự Phim A (#1)")).toBeDisabled();
    expect(screen.getByLabelText("Hiện Phim A (#1) trong Liên hoan phim")).toBeDisabled();
    expect(screen.queryByLabelText("Bỏ Phim A (#1) khỏi Liên hoan phim")).not.toBeInTheDocument();
  });
});
