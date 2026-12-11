import type { PermissionAction } from "@shared/types";
import { useMemo } from "react";
import { usePermissionStore } from "@renderer/store/permission.store";
import { hasPermission } from "./utils";

export const usePermission = () => {
  const assignments = usePermissionStore((state) => state.assignments);
  const isFullAdmin = usePermissionStore((state) => state.isFullAdmin);

  return useMemo(
    () => ({
      // Admin toàn quyền (backend #186): mọi menu và chức năng, kể cả key chưa có trong catalog.
      can: (permissionKey: string, action: PermissionAction) =>
        isFullAdmin || hasPermission(assignments, permissionKey, action)
    }),
    [assignments, isFullAdmin]
  );
};
