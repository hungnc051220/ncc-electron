import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type {
  RevenueSplitConfig,
  RevenueSplitConfigVersion,
  UpdateRevenueSplitConfigDto
} from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import TicketSurchargeConfigPage from "./TicketSurchargeConfigPage";

const TEST_API = "http://revenue-split.test";
const CONFIG_URL = `${TEST_API}/api/pos/revenue-split-config`;
const TODAY = "2026-11-30";
const permission = vi.hoisted(() => ({ canUpdate: true }));

vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({
    can: (_key: string, action: string) => action !== "update" || permission.canUpdate
  })
}));

const EMPTY_CONFIG: RevenueSplitConfig = {
  schemaReady: true,
  status: "OFF",
  enabled: false,
  baseTicketPrice: null,
  effectiveFrom: null,
  u22SurchargeEnabled: false,
  active: null,
  pending: null,
  today: TODAY,
  current: null,
  history: [],
  limits: { min: 1000, max: 1000000, step: 1000 }
};

const version = (patch: Partial<RevenueSplitConfigVersion>): RevenueSplitConfigVersion => ({
  id: 1,
  enabled: true,
  baseTicketPrice: 70000,
  u22SurchargeEnabled: false,
  savedAt: "2026-11-30T10:00:00.000+07:00",
  effectiveFrom: "2027-01-01T00:00:00.000+07:00",
  state: "PENDING",
  createdOnUtc: "2026-11-30T03:00:00.000Z",
  createdUser: "admin",
  previousEnabled: null,
  previousBaseTicketPrice: null,
  previousU22SurchargeEnabled: null,
  ...patch
});

/** Bật 70.000 từ 01/01/2027, chưa có cấu hình đang áp dụng. */
const PENDING_CONFIG: RevenueSplitConfig = {
  ...EMPTY_CONFIG,
  status: "PENDING",
  enabled: true,
  baseTicketPrice: 70000,
  effectiveFrom: "2027-01-01T00:00:00.000+07:00",
  pending: {
    versionId: 1,
    enabled: true,
    baseTicketPrice: 70000,
    effectiveFrom: "2027-01-01T00:00:00.000+07:00"
  },
  current: version({}),
  history: [version({})]
};

const setupServer = async (
  config: RevenueSplitConfig,
  putError?: { status: number; body: object }
) => {
  await initApi(TEST_API);
  const state = { config, putBodies: [] as UpdateRevenueSplitConfigDto[] };
  let pendingError = putError;
  server.use(
    http.get(CONFIG_URL, () => HttpResponse.json(state.config)),
    http.put(CONFIG_URL, async ({ request }) => {
      state.putBodies.push((await request.json()) as UpdateRevenueSplitConfigDto);
      if (pendingError) {
        const reply = pendingError;
        pendingError = undefined;
        return HttpResponse.json(reply.body, { status: reply.status });
      }
      return HttpResponse.json(state.config);
    })
  );
  return state;
};

const renderPage = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>
            <TicketSurchargeConfigPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );

const getSaveButton = () => screen.getByRole("button", { name: /Lưu cấu hình/ });
const confirmInDialog = async () => {
  const dialog = await screen.findByRole("dialog");
  fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
  return dialog;
};

describe("TicketSurchargeConfigPage", { timeout: 30000 }, () => {
  beforeEach(() => {
    queryClient.clear();
    permission.canUpdate = true;
  });

  it("shows both groups at once, off by default, and refuses to switch on without a base price", async () => {
    await setupServer(EMPTY_CONFIG);
    renderPage();
    expect(await screen.findByTestId("revenue-split-status")).toHaveTextContent("Đang tắt");
    expect(screen.getByTestId("u22-surcharge-status")).toHaveTextContent("Đang tắt");
    fireEvent.click(screen.getByRole("switch", { name: "Phân chia doanh thu phụ thu" }));
    expect(screen.getByTestId("base-price-error")).toHaveTextContent(
      "Nhập giá vé gốc trước khi bật."
    );
    expect(getSaveButton()).toBeDisabled();
  });

  it("applies today by default and sends the day with expectedVersionId", async () => {
    const state = await setupServer(EMPTY_CONFIG);
    renderPage();
    await screen.findByTestId("revenue-split-status");
    fireEvent.click(screen.getByRole("switch", { name: "Phân chia doanh thu phụ thu" }));
    fireEvent.change(screen.getByLabelText("Giá vé gốc"), { target: { value: "70000" } });
    fireEvent.click(getSaveButton());
    const dialog = await confirmInDialog();
    expect(within(dialog).getByTestId("surcharge-config-changes")).toHaveTextContent(
      "Thao tác: Áp dụng ngay"
    );
    await waitFor(() =>
      expect(state.putBodies).toEqual([
        {
          enabled: true,
          baseTicketPrice: 70000,
          effectiveDate: TODAY,
          u22SurchargeEnabled: false,
          expectedVersionId: null
        }
      ])
    );
  });

  it("shows a pending plan and cancels it by switching off (back to off, applied now)", async () => {
    const state = await setupServer(PENDING_CONFIG);
    renderPage();
    expect(await screen.findByTestId("revenue-split-status")).toHaveTextContent(
      "Chờ áp dụng từ 01/01/2027"
    );
    fireEvent.click(screen.getByRole("switch", { name: "Phân chia doanh thu phụ thu" }));
    fireEvent.click(getSaveButton());
    const dialog = await confirmInDialog();
    expect(within(dialog).getByTestId("surcharge-config-changes")).toHaveTextContent(
      "Hủy lịch chờ áp dụng"
    );
    // Switching off keeps the pending day in the draft; off while the plan in force is off is applied now and
    // cancels the plan on both sides (planSplitDraft here, planSplitSave in the backend), whatever day is sent.
    await waitFor(() =>
      expect(state.putBodies).toEqual([
        {
          enabled: false,
          baseTicketPrice: 70000,
          effectiveDate: "2027-01-01",
          u22SurchargeEnabled: false,
          expectedVersionId: 1
        }
      ])
    );
  });

  it("switches only the U22 surcharge (pending day kept) and confirms the selling price change", async () => {
    const state = await setupServer(PENDING_CONFIG);
    renderPage();
    await screen.findByTestId("revenue-split-status");
    fireEvent.click(screen.getByRole("switch", { name: "Phụ thu cho vé U22" }));
    fireEvent.click(getSaveButton());
    const dialog = await confirmInDialog();
    expect(within(dialog).getByTestId("surcharge-config-changes")).toHaveTextContent(
      "Phụ thu cho vé U22: Tắt → Bật"
    );
    await waitFor(() =>
      expect(state.putBodies).toEqual([
        {
          enabled: true,
          baseTicketPrice: 70000,
          effectiveDate: "2027-01-01",
          u22SurchargeEnabled: true,
          expectedVersionId: 1
        }
      ])
    );
  });

  it("reloads on 409 REVENUE_SPLIT_CONFIG_CHANGED", async () => {
    await setupServer(PENDING_CONFIG, {
      status: 409,
      body: { code: "REVENUE_SPLIT_CONFIG_CHANGED", message: "changed" }
    });
    renderPage();
    await screen.findByTestId("revenue-split-status");
    fireEvent.click(screen.getByRole("switch", { name: "Phụ thu cho vé U22" }));
    fireEvent.click(getSaveButton());
    await confirmInDialog();
    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeInTheDocument();
  });

  it("is read-only without ticket_surcharge_config.update", async () => {
    permission.canUpdate = false;
    await setupServer(PENDING_CONFIG);
    renderPage();
    await screen.findByTestId("revenue-split-status");
    expect(screen.getByRole("switch", { name: "Phân chia doanh thu phụ thu" })).toBeDisabled();
    expect(screen.getByRole("switch", { name: "Phụ thu cho vé U22" })).toBeDisabled();
    expect(screen.getByLabelText("Giá vé gốc")).toBeDisabled();
    expect(getSaveButton()).toBeDisabled();
  });

  it("warns and stays read-only while the migration is missing", async () => {
    await setupServer({ ...EMPTY_CONFIG, schemaReady: false });
    renderPage();
    expect(await screen.findByText(/Chưa chạy migration/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Phân chia doanh thu phụ thu" })).toBeDisabled();
  });
});
