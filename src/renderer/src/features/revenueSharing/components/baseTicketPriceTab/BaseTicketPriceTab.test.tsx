import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { RevenueSplitConfig, UpdateRevenueSplitConfigDto } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import BaseTicketPriceTab from "./index";

const TEST_API = "http://revenue-split.test";
const CONFIG_URL = `${TEST_API}/api/pos/revenue-split-config`;
const permission = vi.hoisted(() => ({ canUpdate: true }));

vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({
    can: (_key: string, action: string) => action !== "update" || permission.canUpdate
  })
}));

const EMPTY_CONFIG: RevenueSplitConfig = {
  schemaReady: true,
  enabled: false,
  baseTicketPrice: null,
  current: null,
  history: [],
  limits: { min: 1000, max: 1000000, step: 1000 }
};

const SAVED_VERSION = {
  id: 1,
  enabled: true,
  baseTicketPrice: 70000,
  effectiveFrom: "2026-11-30T14:05:00.000+07:00",
  createdOnUtc: "2026-11-30T07:05:00.000Z",
  createdUser: "admin",
  previousEnabled: null,
  previousBaseTicketPrice: null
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
      const body = (await request.json()) as UpdateRevenueSplitConfigDto;
      state.putBodies.push(body);
      if (pendingError) {
        const reply = pendingError;
        pendingError = undefined;
        return HttpResponse.json(reply.body, { status: reply.status });
      }
      const version = {
        ...SAVED_VERSION,
        enabled: body.enabled,
        baseTicketPrice: body.baseTicketPrice ?? null
      };
      state.config = {
        ...state.config,
        enabled: version.enabled,
        baseTicketPrice: version.baseTicketPrice,
        current: version,
        history: [version]
      };
      return HttpResponse.json(state.config);
    })
  );
  return state;
};

const renderTab = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>
            <BaseTicketPriceTab />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );

const getSaveButton = () => screen.getByRole("button", { name: /Lưu cấu hình/ });

describe("BaseTicketPriceTab", { timeout: 30000 }, () => {
  beforeEach(() => {
    queryClient.clear();
    permission.canUpdate = true;
  });

  it("is off by default and refuses to switch on without a base price", async () => {
    await setupServer(EMPTY_CONFIG);
    renderTab();
    expect(await screen.findByTestId("revenue-split-current")).toHaveTextContent("Chưa cấu hình");
    fireEvent.click(screen.getByRole("switch", { name: "Tách phụ thu khỏi doanh thu chia" }));
    expect(screen.getByTestId("base-price-error")).toHaveTextContent(
      "Nhập giá vé gốc trước khi bật."
    );
    expect(getSaveButton()).toBeDisabled();
  });

  it("shows the example of the task, confirms and saves the version with expectedVersionId", async () => {
    const state = await setupServer(EMPTY_CONFIG);
    renderTab();
    await screen.findByTestId("revenue-split-current");
    fireEvent.click(screen.getByRole("switch", { name: "Tách phụ thu khỏi doanh thu chia" }));
    fireEvent.change(screen.getByLabelText("Giá vé gốc"), { target: { value: "70000" } });
    expect(screen.getByTestId("example-ncc-normal").textContent?.replace(/\D/g, "")).toBe("60000");
    expect(screen.getByTestId("example-ncc-vip").textContent?.replace(/\D/g, "")).toBe("65000");
    expect(screen.getByTestId("example-owner-vip").textContent?.replace(/\D/g, "")).toBe("35000");
    fireEvent.click(getSaveButton());
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() =>
      expect(state.putBodies).toEqual([
        { enabled: true, baseTicketPrice: 70000, expectedVersionId: null }
      ])
    );
    expect(await screen.findByText(/Đã lưu cấu hình giá vé gốc/)).toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByTestId("revenue-split-current")).toHaveTextContent("Bật")
    );
  });

  it("reloads on 409 REVENUE_SPLIT_CONFIG_CHANGED", async () => {
    const state = await setupServer(
      {
        ...EMPTY_CONFIG,
        enabled: true,
        baseTicketPrice: 70000,
        current: SAVED_VERSION,
        history: [SAVED_VERSION]
      },
      { status: 409, body: { code: "REVENUE_SPLIT_CONFIG_CHANGED", message: "changed" } }
    );
    renderTab();
    await screen.findByTestId("revenue-split-current");
    fireEvent.click(screen.getByRole("switch", { name: "Tách phụ thu khỏi doanh thu chia" }));
    fireEvent.click(getSaveButton());
    fireEvent.click(within(await screen.findByRole("dialog")).getByRole("button", { name: "Lưu" }));
    expect(await screen.findByText(/vừa được người khác thay đổi/)).toBeInTheDocument();
    expect(state.putBodies).toEqual([
      { enabled: false, baseTicketPrice: 70000, expectedVersionId: 1 }
    ]);
  });

  it("is read-only without revenue_sharing.update", async () => {
    permission.canUpdate = false;
    await setupServer({
      ...EMPTY_CONFIG,
      enabled: true,
      baseTicketPrice: 70000,
      current: SAVED_VERSION,
      history: [SAVED_VERSION]
    });
    renderTab();
    await screen.findByTestId("revenue-split-current");
    expect(screen.getByRole("switch", { name: "Tách phụ thu khỏi doanh thu chia" })).toBeDisabled();
    expect(screen.getByLabelText("Giá vé gốc")).toBeDisabled();
    expect(getSaveButton()).toBeDisabled();
    expect(screen.getAllByText("admin").length).toBeGreaterThan(0);
  });

  it("warns and stays read-only while the migration is missing", async () => {
    await setupServer({ ...EMPTY_CONFIG, schemaReady: false });
    renderTab();
    expect(await screen.findByText(/chưa có bảng cấu hình giá vé gốc/)).toBeInTheDocument();
    expect(screen.getByRole("switch", { name: "Tách phụ thu khỏi doanh thu chia" })).toBeDisabled();
  });
});
