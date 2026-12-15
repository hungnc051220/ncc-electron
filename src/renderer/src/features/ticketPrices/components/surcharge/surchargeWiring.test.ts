import { navConfig } from "@renderer/components/navConfig";
import { PERMISSION_CATALOG } from "@renderer/permissions/definitions";
import routerSource from "@renderer/router.tsx?raw";
import { describe, expect, it } from "vitest";

const REMOVED_ROUTE = "/ticket-surcharge-config";
const REMOVED_PERMISSION_KEY = "ticket_surcharge_config";

const allNavItems = () => navConfig.flatMap((group) => [group, ...(group.children ?? [])]);

/**
 * 15/12/2026: the former "Cấu hình phân chia doanh thu" module (RevenueSplitConfig) is removed. The only surcharge
 * configuration is the "Cấu hình phụ thu vé" tab of Danh sách giá vé (permission ticket_prices).
 */
describe("ticket surcharge wiring after the removal of the revenue split configuration", () => {
  it("no menu, breadcrumb or route of the former page is left", () => {
    expect(allNavItems().some((item) => item.to === REMOVED_ROUTE)).toBe(false);
    expect(allNavItems().some((item) => item.permissionKey === REMOVED_PERMISSION_KEY)).toBe(false);
    expect(allNavItems().some((item) => item.label === "Cấu hình phân chia doanh thu")).toBe(false);
    expect(routerSource).not.toContain(REMOVED_ROUTE);
    expect(routerSource).not.toContain("TicketSurchargeConfigPage");
  });

  it("the permission catalog no longer declares ticket_surcharge_config; ticket_prices stays", () => {
    expect(PERMISSION_CATALOG.find((item) => item.key === REMOVED_PERMISSION_KEY)).toBeUndefined();
    expect(PERMISSION_CATALOG.find((item) => item.key === "ticket_prices")).toMatchObject({
      route: "/ticket-prices"
    });
  });

  it("the source tree has no client, hook or page of the former module", () => {
    const modules = import.meta.glob("/src/renderer/src/**/*.{ts,tsx}");
    const paths = Object.keys(modules);

    expect(paths.some((path) => path.endsWith("surcharge/TicketSurchargeTab.tsx"))).toBe(true);

    expect(
      paths.some((path) =>
        /revenueSplitConfig\.api|useRevenueSplitConfig|features\/ticketSurchargeConfig\//.test(path)
      )
    ).toBe(false);
  });
});
