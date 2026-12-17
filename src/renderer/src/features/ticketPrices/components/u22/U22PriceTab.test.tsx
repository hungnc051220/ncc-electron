import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SEED_U22_CONFIG, U22TestProviders } from "../../u22Price.testUtils";
import U22PriceTab from "./U22PriceTab";

describe("U22PriceTab", { timeout: 30000 }, () => {
  it("states in one line that the configured U22 price excludes the 3D and long film surcharges and which seats take it", () => {
    render(
      <U22TestProviders>
        <U22PriceTab config={SEED_U22_CONFIG} isLoading={false} error={null} onRetry={vi.fn()} />
      </U22TestProviders>
    );
    const note = screen.getByTestId("u22-long-film-note");
    expect(note).toHaveTextContent(
      "Giá U22 trên chưa bao gồm phụ thu 3D và phụ thu phim dài. Mỗi đơn 1 ghế thường hoặc ghế VIP, không áp dụng ghế đôi."
    );
    expect(note).not.toHaveTextContent("2D");
    expect(note.querySelector(".ant-alert-description")).toBeNull();
  });
});
