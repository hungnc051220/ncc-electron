import type { PermissionAssignment } from "@shared/types";
import { describe, expect, it } from "vitest";
import { useAuthStore } from "./auth.store";
import { usePermissionStore } from "./permission.store";

const inputCashierAssignments: PermissionAssignment[] = [
  { permissionKey: "users", actions: { access: true, list: true } }
];

describe("permission.store (Admin toàn quyền, backend #186)", () => {
  it("full admin: can() and canRoute() allow every key, action and route", () => {
    usePermissionStore.getState().setAssignments([], true);

    const actual = usePermissionStore.getState();
    expect(actual.isFullAdmin).toBe(true);
    expect(actual.can("user_roles", "update")).toBe(true);
    expect(actual.can("films", "delete")).toBe(true);
    // Backend cho Admin mọi key, kể cả key chưa có trong catalog của app.
    expect(actual.can("future_module", "configure")).toBe(true);
    expect(actual.canRoute("/user-roles")).toBe(true);
    expect(actual.canRoute("/films")).toBe(true);
  });

  it("old backend response without isFullAdmin: only the granted actions, as before", () => {
    usePermissionStore.getState().setAssignments(inputCashierAssignments);

    const actual = usePermissionStore.getState();
    expect(actual.isFullAdmin).toBe(false);
    expect(actual.can("users", "list")).toBe(true);
    expect(actual.can("users", "delete")).toBe(false);
    expect(actual.can("films", "access")).toBe(false);
    expect(actual.canRoute("/users")).toBe(true);
    expect(actual.canRoute("/films")).toBe(false);
  });

  it("a later response without the flag ends the full admin access", () => {
    usePermissionStore.getState().setAssignments([], true);
    usePermissionStore.getState().setAssignments(inputCashierAssignments);

    expect(usePermissionStore.getState().isFullAdmin).toBe(false);
    expect(usePermissionStore.getState().can("films", "access")).toBe(false);
  });

  it("clearAssignments and logout clear the full admin flag", () => {
    usePermissionStore.getState().setAssignments([], true);
    usePermissionStore.getState().clearAssignments();

    expect(usePermissionStore.getState().isFullAdmin).toBe(false);
    expect(usePermissionStore.getState().can("films", "access")).toBe(false);

    useAuthStore.getState().login("access-token", "refresh-token", 1);
    usePermissionStore.getState().setAssignments([], true);
    useAuthStore.getState().logout();

    expect(usePermissionStore.getState().isFullAdmin).toBe(false);
    expect(usePermissionStore.getState().canRoute("/films")).toBe(false);
  });
});
