import type { PermissionAction, PermissionAssignment } from "@shared/types";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { canAccessRoute, hasPermission } from "@renderer/permissions/utils";

type PermissionState = {
  assignments: PermissionAssignment[];
  /**
   * Admin toàn quyền theo `POST /api/pos/permissions/staff` (backend #186): backend cho phép mọi key
   * và action, nên `can`/`canRoute` luôn `true`. Chỉ đồng bộ hiển thị; backend vẫn kiểm từng request.
   */
  isFullAdmin: boolean;
  /** `isFullAdmin` mặc định `false`: response của backend cũ không có trường này. */
  setAssignments: (assignments: PermissionAssignment[], isFullAdmin?: boolean) => void;
  clearAssignments: () => void;
  can: (permissionKey: string, action: PermissionAction) => boolean;
  canRoute: (route: string) => boolean;
};

export const usePermissionStore = create<PermissionState>()(
  persist(
    (set, get) => ({
      assignments: [],
      isFullAdmin: false,
      setAssignments: (assignments, isFullAdmin = false) => set({ assignments, isFullAdmin }),
      clearAssignments: () => set({ assignments: [], isFullAdmin: false }),
      can: (permissionKey, action) =>
        get().isFullAdmin || hasPermission(get().assignments, permissionKey, action),
      canRoute: (route) => get().isFullAdmin || canAccessRoute(get().assignments, route)
    }),
    {
      name: "pos-permissions",
      storage: createJSONStorage(() => sessionStorage)
    }
  )
);
