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
    expect(screen.getByTestId("u22-long-film-note")).toHaveTextContent(
      "Giá trên chưa bao gồm phụ thu phim dài"
    );
  });
});
