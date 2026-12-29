import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { fakeWorkspace, screening } from "../../testUtils";
import SubmitReview, { listClashes } from "./SubmitReview";

describe("rà soát khi Gửi duyệt", () => {
  it("nêu mỗi cặp trùng trong kế hoạch một lần và suất trùng với kế hoạch khác", () => {
    const ws = fakeWorkspace({
      screenings: [screening(1, "09:00"), screening(2, "10:00"), screening(3, "14:00")],
      others: [{ ...screening(9, "14:30", { planCinemaId: 2 }), planName: "Tuần phim" }]
    });
    expect(listClashes(ws).map((clash) => clash.key)).toEqual(["2-1", "3-9"]);

    render(<SubmitReview ws={ws} />);
    expect(screen.getByText("2 chỗ trùng phòng, trùng giờ")).toBeInTheDocument();
    expect(
      screen.getByText("Trùng với Kẻ gác đêm (14:30–16:10) của Tuần phim")
    ).toBeInTheDocument();
    expect(screen.getByText("1 phim chưa có suất chiếu")).toBeInTheDocument();
    expect(screen.getByText("Đại dương xanh (3D)")).toBeInTheDocument();
  });

  it("không có gì cần nhắc thì không hiện danh sách nào", () => {
    const ws = fakeWorkspace({
      screenings: [screening(1, "09:00"), screening(2, "14:00", { filmId: 2 })]
    });
    const { container } = render(<SubmitReview ws={ws} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("dữ liệu tải thiếu thì nói rõ danh sách có thể chưa đủ", () => {
    render(<SubmitReview ws={fakeWorkspace({ isIncomplete: true })} />);
    expect(screen.getByText(/danh sách trên có thể thiếu/)).toBeInTheDocument();
  });
});
