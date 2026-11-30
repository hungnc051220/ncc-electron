import { auditLogApi } from "@renderer/api/auditLog.api";
import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import AccessHistoryPage from "./AccessHistoryPage";

vi.mock("@renderer/api/auditLog.api", () => ({ auditLogApi: { getAll: vi.fn() } }));
vi.mock("@renderer/api/planScreenings.api", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@renderer/api/planScreenings.api")>();
  return { ...actual, planScreeningsApi: { ...actual.planScreeningsApi, getDetail: vi.fn() } };
});

// Bản ghi thật khi tạo suất trong Lập kế hoạch chiếu phim (StaffAuditLog 9891).
const pricingRecord = {
  id: 9891,
  userId: 39193040,
  username: "admin",
  model: "PlanScreeningPricing",
  entityId: "420438",
  action: "CREATE",
  oldValues: null,
  newValues: JSON.stringify({ priceSource: "LIST", effectiveDateTypeId: 1, daypartId: 7 }),
  changedFields: '["priceSource"]',
  timestamp: "2026-11-30T11:53:00+07:00"
};

const renderPage = () => {
  usePermissionStore.setState({
    assignments: [
      { permissionKey: "access_history", actions: { access: true, view: true, list: true } }
    ]
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>
            <AccessHistoryPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

describe("AccessHistoryPage screening identity", () => {
  beforeEach(() => {
    // Tên khung giờ của nguồn giá và danh sách nhân viên của Bộ lọc.
    server.use(
      http.get("*/api/pos/day-part/:id", () =>
        HttpResponse.json({ id: 7, name: "Từ sau 23:00", dateTypeId: 1 })
      ),
      http.get("*/api/pos/staff", () =>
        HttpResponse.json({ data: [], total: 0, current: 1, pageSize: 20, pageCount: 0 })
      )
    );
    vi.mocked(auditLogApi.getAll).mockResolvedValue({
      data: [pricingRecord],
      total: 1,
      current: 1,
      pageSize: 20,
      pageCount: 1
    } as never);
    vi.mocked(planScreeningsApi.getDetail).mockResolvedValue({
      id: 420438,
      projectDate: "2026-11-30T00:00:00",
      projectTime: "2026-11-30T23:00:00",
      filmInfo: { filmName: "AVENGERS: NGÀY TẬN THẾ" },
      roomInfo: { name: "P1" }
    } as never);
  });

  it("names the screening in the list and in the details drawer of a CREATE price row", async () => {
    renderPage();

    expect(await screen.findByText(/AVENGERS: NGÀY TẬN THẾ/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Xem chi tiết hoạt động 9891" }));

    const drawer = await screen.findByRole("dialog");
    await waitFor(() =>
      expect(within(drawer).getByText(/AVENGERS: NGÀY TẬN THẾ/)).toBeInTheDocument()
    );
    expect(within(drawer).getByText("Suất chiếu")).toBeInTheDocument();
  });
});
