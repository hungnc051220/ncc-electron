import { render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { SEED_U22_CONFIG, U22TestProviders } from "../../u22Price.testUtils";
import U22PriceTab from "./U22PriceTab";

describe("U22PriceTab", { timeout: 30000 }, () => {
  it("states in one line that the configured U22 price does not include the surcharge (no description)", () => {
    render(
      <U22TestProviders>
        <U22PriceTab config={SEED_U22_CONFIG} isLoading={false} error={null} onRetry={vi.fn()} />
      </U22TestProviders>
    );
    const note = screen.getByTestId("u22-long-film-note");
    expect(note).toHaveTextContent("Giá U22 trên chưa bao gồm phụ thu.");
    expect(note).not.toHaveTextContent("phim dài");
    expect(note.querySelector(".ant-alert-description")).toBeNull();
  });
});
