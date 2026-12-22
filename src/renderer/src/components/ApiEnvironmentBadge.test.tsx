import { initApi } from "@renderer/api/client";
import { useHideApiEnvironmentBadge } from "@renderer/lib/apiEnvironmentBadgeVisibility";
import { render, screen } from "@testing-library/react";
import { StrictMode } from "react";
import { describe, expect, it } from "vitest";
import ApiEnvironmentBadge from "./ApiEnvironmentBadge";

/** Màn chọn ghế bán vé giả: chỉ gọi đúng hook của màn thật. */
const SeatScreen = () => {
  useHideApiEnvironmentBadge();
  return <div>Màn chọn ghế</div>;
};

const App = ({ isSeatScreenOpen }: { isSeatScreenOpen: boolean }) => (
  <StrictMode>
    {isSeatScreenOpen ? <SeatScreen /> : <div>Màn khác</div>}
    <ApiEnvironmentBadge />
  </StrictMode>
);

const badge = () => screen.queryByTestId("api-environment-badge");

describe("ApiEnvironmentBadge trên màn chọn ghế bán vé", () => {
  it.each([
    ["develop", "https://testapiv3.chieuphimquocgia.com.vn"],
    ["production", "http://192.168.3.253:4000"],
    ["custom", "http://10.0.0.9:4000"]
  ])("%s: hidden while the seat screen is open, back once it closes", async (environment, url) => {
    await initApi(url);
    const { rerender } = render(<App isSeatScreenOpen={false} />);
    expect(badge()).toHaveAttribute("data-environment", environment);

    rerender(<App isSeatScreenOpen />);
    expect(screen.getByText("Màn chọn ghế")).toBeInTheDocument();
    expect(badge()).not.toBeInTheDocument();

    rerender(<App isSeatScreenOpen={false} />);
    expect(badge()).toHaveAttribute("data-environment", environment);
  });
});
