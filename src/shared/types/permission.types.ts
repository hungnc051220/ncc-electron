export const permissionActions = [
  "access",
  "list",
  "view",
  "create",
  "update",
  "delete",
  "approve",
  "export",
  "print",
  "configure"
] as const;

export type PermissionAction = (typeof permissionActions)[number];

export interface PermissionDefinition {
  key: string;
  module: string;
  label: string;
  route?: string;
  description?: string;
  actions: PermissionAction[];
}

export type PermissionValueMap = Partial<Record<PermissionAction, boolean>>;

export interface PermissionAssignment {
  permissionKey: string;
  actions: PermissionValueMap;
}

export interface PermissionMatrixRow extends PermissionDefinition {
  id: string;
  values: Record<PermissionAction, boolean>;
}

export interface PermissionCatalogResponse {
  version: string;
  permissions: PermissionDefinition[];
}

export interface RolePermissionResponse {
  roleId: number;
  roleName: string;
  /**
   * Nhóm hệ thống Admin toàn quyền (backend #186): có mọi quyền hiện tại và tương lai, bất kể
   * `permissions`. Backend cũ không trả trường này: coi như `false`.
   */
  isFullAdmin?: boolean;
  permissions: PermissionAssignment[];
  updatedAt?: string;
  updatedBy?: string;
}

export interface StaffPermissionResponse {
  userId: number;
  roleIds: number[];
  /**
   * Tài khoản Admin toàn quyền (backend #186): backend cho phép mọi key và action, kể cả key chưa có
   * trong catalog. Backend cũ không trả trường này: coi như `false`.
   */
  isFullAdmin?: boolean;
  permissions: PermissionAssignment[];
}

export interface GetRolePermissionsRequest {
  roleIds: number[];
  includePermissionCatalog?: boolean;
}

export interface GetStaffPermissionsRequest {
  userId: number;
  includePermissionCatalog?: boolean;
}

export interface UpdateRolePermissionsRequest {
  roleId: number;
  permissions: PermissionAssignment[];
}

export type BulkUpdateRolePermissionsRequest = UpdateRolePermissionsRequest[];

export interface UpdateRolePermissionsResponse {
  roleId: number;
  updatedAt: string;
  updatedBy: string;
  permissions: PermissionAssignment[];
}

export type BulkUpdateRolePermissionsResponse = UpdateRolePermissionsResponse[];

export interface UpdateUserPermissionsRequest {
  userId: number;
  permissions: PermissionAssignment[];
}

export type BulkUpdateUserPermissionsRequest = UpdateUserPermissionsRequest[];

export const permissionApiEndpoints = {
  getCatalog: "/api/pos/permissions/catalog",
  getRolePermissions: "/api/pos/permissions/roles",
  getStaffPermissions: "/api/pos/permissions/staff",
  updateRolePermissions: "/api/pos/permissions/roles/update",
  updateUserPermissions: "/api/pos/permissions/users/update"
} as const;
