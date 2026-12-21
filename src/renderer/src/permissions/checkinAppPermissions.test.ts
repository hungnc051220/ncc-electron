import { navConfig, type NavConfigItem } from "@renderer/components/navConfig";
import { describe, expect, it } from "vitest";
import { CHECKIN_APP_PERMISSION_KEYS, PERMISSION_CATALOG } from "./definitions";
import { buildPermissionMatrix, canAccessRoute, hasPermission } from "./utils";

const flatten = (items: NavConfigItem[]): NavConfigItem[] =>
  items.flatMap((item) => [item, ...flatten(item.children ?? [])]);

describe("Quyền ứng dụng NCC Check-in", () => {
  it("khai báo đúng hai quyền của nhóm Ứng dụng Check-in, chỉ action Truy cập, không route", () => {
    const declared = PERMISSION_CATALOG.filter((item) => item.module === "Ứng dụng Check-in");

    expect(
      declared.map(({ key, label, actions, route }) => ({ key, label, actions, route }))
    ).toEqual([
      { key: "checkin_app_schedule", label: "Lịch chiếu", actions: ["access"], route: undefined },
      { key: "checkin_app_checkin", label: "Check-in", actions: ["access"], route: undefined }
    ]);
    expect(CHECKIN_APP_PERMISSION_KEYS).toEqual(declared.map((item) => item.key));
  });

  it("không sinh menu POS (không mục điều hướng nào dùng hai quyền này)", () => {
    const keys = flatten(navConfig).map((item) => item.permissionKey);

    CHECKIN_APP_PERMISSION_KEYS.forEach((key) => expect(keys).not.toContain(key));
  });

  it("không mở thêm route POS nào và không đổi quyền POS hiện có", () => {
    const assignments = CHECKIN_APP_PERMISSION_KEYS.map((permissionKey) => ({
      permissionKey,
      actions: { access: true }
    }));
    const posRoutes = PERMISSION_CATALOG.flatMap((item) => (item.route ? [item.route] : []));

    posRoutes.forEach((route) => expect(canAccessRoute(assignments, route)).toBe(false));
    expect(hasPermission(assignments, "plan_cinema", "access")).toBe(false);
    expect(hasPermission(assignments, "checkin_app_schedule", "access")).toBe(true);
  });

  it("ma trận quyền đọc lại giá trị đã lưu, action không áp dụng luôn tắt", () => {
    const matrix = buildPermissionMatrix([
      { permissionKey: "checkin_app_schedule", actions: { access: true, update: true } }
    ]);
    const schedule = matrix.find((row) => row.key === "checkin_app_schedule");
    const checkin = matrix.find((row) => row.key === "checkin_app_checkin");

    expect(schedule?.values).toMatchObject({ access: true, update: false });
    expect(checkin?.values.access).toBe(false);
  });
});
