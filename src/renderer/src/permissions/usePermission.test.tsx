import { usePermissionStore } from "@renderer/store/permission.store";
import type { PermissionAssignment } from "@shared/types";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePermission } from "./usePermission";

const inputCashierAssignments: PermissionAssignment[] = [
  { permissionKey: "users", actions: { access: true } }
];

describe("usePermission (Admin toàn quyền, backend #186)", () => {
  it("full admin: can() allows every key and action, also keys missing from the catalog", () => {
    usePermissionStore.getState().setAssignments(inputCashierAssignments, true);

    const { result } = renderHook(() => usePermission());

    expect(result.current.can("user_roles", "update")).toBe(true);
    expect(result.current.can("films", "delete")).toBe(true);
    expect(result.current.can("future_module", "configure")).toBe(true);
  });

  it("follows the flag: a response without isFullAdmin keeps only the granted actions", () => {
    usePermissionStore.getState().setAssignments(inputCashierAssignments, true);
    const { result } = renderHook(() => usePermission());
    expect(result.current.can("films", "access")).toBe(true);

    act(() => usePermissionStore.getState().setAssignments(inputCashierAssignments));

    expect(result.current.can("users", "access")).toBe(true);
    expect(result.current.can("users", "update")).toBe(false);
    expect(result.current.can("films", "access")).toBe(false);
  });
});
