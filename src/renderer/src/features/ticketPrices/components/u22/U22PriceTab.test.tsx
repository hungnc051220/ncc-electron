import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SEED_U22_CONFIG, U22TestProviders } from "../../u22Price.testUtils";
import U22PriceTab from "./U22PriceTab";

describe("U22PriceTab", { timeout: 30000 }, () => {
  it("states that the configured U22 price does not include the long film surcharge", () => {
    render(
      <U22TestProviders>
        <U22PriceTab config={SEED_U22_CONFIG} isLoading={false} error={null} onRetry={vi.fn()} />
      </U22TestProviders>
    );
    const note = screen.getByTestId("u22-long-film-note");
    expect(note).toHaveTextContent("chưa bao gồm phụ thu phim dài");
    expect(note).toHaveTextContent("55.000đ + 10.000đ = 65.000đ");
    expect(note).toHaveTextContent("70.000đ + 10.000đ = 80.000đ");
    expect(note.querySelectorAll("strong").length).toBeGreaterThanOrEqual(3);
  });
});
