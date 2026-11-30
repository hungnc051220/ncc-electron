import { queryClient } from "@renderer/lib/queryClient";
import type { ReportRevenueSharingProps } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { describe, expect, it, vi } from "vitest";
import RevenueSharingTab from "./index";

const report = vi.hoisted(() => ({ rows: [] as unknown[] }));

vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
vi.mock("@renderer/hooks/reports/useReportRevenueSharing", () => ({
  useReportRevenueSharing: () => ({ data: report.rows, isFetching: false, refetch: vi.fn() })
}));
vi.mock("../Filter", () => ({ default: () => null }));
vi.mock("./RevenueSharingDialog", () => ({ default: () => null }));

const baseRow = {
  id: 1,
  sharingRateId: 1,
  manufacturerId: 1,
  filmId: 1,
  fromDate: "2026-11-01",
  toDate: "2026-11-07",
  rate: 0.5,
  totalTickets: 4,
  createdOnUtc: "",
  updatedOnUtc: "",
  manufacturerName: "Hãng A",
  filmName: "Phim A",
  VersionCode: "2D",
  premieredDay: "2026-11-01"
} as ReportRevenueSharingProps;

const renderTab = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <RevenueSharingTab />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );

describe("RevenueSharingTab", { timeout: 30000 }, () => {
  it("warns when tickets kept the former split and shows the split columns", async () => {
    report.rows = [
      {
        ...baseRow,
        totalRevenue: 340000,
        sharedRevenue: 142500,
        shareableRevenue: 285000,
        seatSurcharge: 35000,
        filmSurcharge: 20000,
        unallocatedRevenue: 55000,
        unallocatedTickets: 1
      }
    ];
    renderTab();
    expect(await screen.findByTestId("unallocated-warning")).toHaveTextContent("1 vé");
    expect(screen.getByRole("columnheader", { name: /Doanh thu tính chia/ })).toBeInTheDocument();
    expect(screen.getByRole("columnheader", { name: /^Tổng phụ thu/ })).toBeInTheDocument();
    expect(screen.queryByRole("columnheader", { name: /Phụ thu ghế/ })).toBeNull();
  });

  it("shows no warning for a report without unallocated tickets (former backend rows included)", () => {
    report.rows = [{ ...baseRow, totalRevenue: 200000, sharedRevenue: 100000 }];
    renderTab();
    expect(screen.queryByTestId("unallocated-warning")).toBeNull();
  });
});
