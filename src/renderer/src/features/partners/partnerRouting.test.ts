import { navConfig } from "@renderer/components/navConfig";
import { PERMISSION_CATALOG } from "@renderer/permissions/definitions";
import routerSource from "@renderer/router.tsx?raw";
import { describe, expect, it } from "vitest";
import {
  PARTNER_CREDENTIAL_PERMISSION_KEY,
  PARTNER_PERMISSION_KEY,
  PARTNERS_ROUTE
} from "./partner.utils";

/** Ba nơi phải khớp nhau: router, menu và PermissionCatalog tĩnh (dùng cho màn phân quyền). */
describe("partner management wiring", () => {
  it("puts Quản lý đại lý under Hệ thống with the partners permission", () => {
    const system = navConfig.find((group) => group.label === "Hệ thống");
    const item = system?.children?.find((child) => child.key === "partners");

    expect(item).toMatchObject({
      label: "Quản lý đại lý",
      permissionKey: PARTNER_PERMISSION_KEY,
      to: PARTNERS_ROUTE,
      matchPaths: ["/partners", "/partners/:id"]
    });
  });

  it("declares both permission keys in the catalog like the backend migration", () => {
    expect(PERMISSION_CATALOG.find((item) => item.key === PARTNER_PERMISSION_KEY)).toMatchObject({
      module: "Hệ thống",
      label: "Quản lý đại lý",
      route: "/partners",
      actions: ["access", "list", "view", "create", "update", "approve"]
    });
    expect(
      PERMISSION_CATALOG.find((item) => item.key === PARTNER_CREDENTIAL_PERMISSION_KEY)
    ).toMatchObject({
      module: "Hệ thống",
      label: "Thông tin kết nối đại lý",
      route: "/partners/credentials",
      actions: ["view", "create", "update", "delete"]
    });
  });

  it("guards both routes with the partners access permission", () => {
    expect(routerSource).toMatch(
      /path:\s*"\/partners",\s*element:\s*withAccess\("partners",\s*<PartnersPage \/>\)/
    );
    expect(routerSource).toMatch(
      /path:\s*"\/partners\/:id",\s*element:\s*withAccess\("partners",\s*<PartnerDetailPage \/>\)/
    );
  });
});
