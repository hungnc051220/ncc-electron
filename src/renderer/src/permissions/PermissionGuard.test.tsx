import { render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { afterEach, describe, expect, it, vi } from "vitest";
import PermissionGuard from "./PermissionGuard";

const canMock = vi.fn();

vi.mock("./usePermission", () => ({
  usePermission: () => ({
    can: canMock
  })
}));

const ForbiddenScreen = () => {
  const location = useLocation();

  return (
    <div>
      <div>forbidden screen</div>
      <div data-testid="pathname">{location.pathname}</div>
      <div data-testid="from">{location.state?.from}</div>
    </div>
  );
};

describe("PermissionGuard", () => {
  const originalHash = window.location.hash;

  afterEach(() => {
    canMock.mockReset();
    window.location.hash = originalHash;
  });

  it("renders children in customer mode when bypass is enabled", () => {
    canMock.mockReturnValue(false);
    window.location.hash = "#/plan-screening/1?view=customer";

    render(
      <MemoryRouter initialEntries={["/plan-screening/1?view=customer"]}>
        <PermissionGuard permissionKey="plan_screening" allowInCustomerMode>
          <div>customer screen</div>
        </PermissionGuard>
      </MemoryRouter>
    );

    expect(screen.getByText("customer screen")).toBeInTheDocument();
  });

  it("redirects to fallback when permission is missing outside customer mode", () => {
    canMock.mockReturnValue(false);
    window.location.hash = "#/plan-screening/1";

    render(
      <MemoryRouter initialEntries={["/plan-screening/1"]}>
        <Routes>
          <Route
            path="/plan-screening/:id"
            element={
              <PermissionGuard permissionKey="plan_screening" fallbackPath="/403">
                <div>staff screen</div>
              </PermissionGuard>
            }
          />
          <Route path="/403" element={<ForbiddenScreen />} />
        </Routes>
      </MemoryRouter>
    );

    expect(screen.getByText("forbidden screen")).toBeInTheDocument();
    expect(screen.getByTestId("pathname")).toHaveTextContent("/403");
    expect(screen.getByTestId("from")).toHaveTextContent("/plan-screening/1");
    expect(screen.queryByText("staff screen")).not.toBeInTheDocument();
  });

  it("renders children when an alternate permission is granted", () => {
    canMock.mockImplementation((permissionKey: string) => permissionKey === "showtimes");
    window.location.hash = "#/plan-screening/1";

    render(
      <MemoryRouter initialEntries={["/plan-screening/1"]}>
        <PermissionGuard
          permissionKey="plan_screening"
          alternatePermissions={[{ permissionKey: "showtimes" }]}
          fallbackPath="/403"
        >
          <div>staff screen</div>
        </PermissionGuard>
      </MemoryRouter>
    );

    expect(screen.getByText("staff screen")).toBeInTheDocument();
  });
});
