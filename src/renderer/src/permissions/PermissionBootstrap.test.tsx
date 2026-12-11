import { customerRolesApi } from "@renderer/api/customerRoles.api";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import type { StaffPermissionResponse } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import PermissionBootstrap from "./PermissionBootstrap";

vi.mock("@renderer/api/customerRoles.api", () => ({
  customerRolesApi: {
    getStaffPermissions: vi.fn()
  }
}));

const mockUserId = 7;

const renderBootstrap = (mockResponse: StaffPermissionResponse) => {
  vi.mocked(customerRolesApi.getStaffPermissions).mockResolvedValue(mockResponse);
  useAuthStore.setState({ userId: mockUserId });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });

  return render(
    <QueryClientProvider client={client}>
      <PermissionBootstrap>
        <div />
      </PermissionBootstrap>
    </QueryClientProvider>
  );
};

describe("PermissionBootstrap (POST /api/pos/permissions/staff)", () => {
  it("stores isFullAdmin from the staff permissions of the signed-in user", async () => {
    renderBootstrap({ userId: mockUserId, roleIds: [1], isFullAdmin: true, permissions: [] });

    await waitFor(() => expect(usePermissionStore.getState().isFullAdmin).toBe(true));
    expect(customerRolesApi.getStaffPermissions).toHaveBeenCalledWith({ userId: mockUserId });
    expect(usePermissionStore.getState().can("future_module", "delete")).toBe(true);
  });

  it("old backend response without isFullAdmin: assignments only, as before", async () => {
    const inputPermissions = [{ permissionKey: "users", actions: { access: true } }];
    usePermissionStore.setState({ isFullAdmin: true });

    renderBootstrap({ userId: mockUserId, roleIds: [5], permissions: inputPermissions });

    await waitFor(() =>
      expect(usePermissionStore.getState().assignments).toEqual(inputPermissions)
    );
    const actual = usePermissionStore.getState();
    expect(actual.isFullAdmin).toBe(false);
    expect(actual.can("users", "access")).toBe(true);
    expect(actual.can("films", "access")).toBe(false);
  });
});
