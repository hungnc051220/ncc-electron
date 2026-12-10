import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type {
  Partner,
  PartnerConnectionInfo,
  PartnerCredential,
  PermissionAction
} from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { PARTNER_CREDENTIAL_PERMISSION_KEY, PARTNER_PERMISSION_KEY } from "./partner.utils";

export const API = "http://partners-page.test";
export const BASE = `${API}/api/pos/partners`;

export const partnerFixture = (overrides: Partial<Partner> = {}): Partner => ({
  id: 8,
  code: "ZALOPAY",
  name: "ZaloPay",
  status: "ACTIVE",
  contactName: "Nguyễn Văn A",
  contactEmail: "tech@zalopay.example.vn",
  contactPhone: "0901234567",
  note: null,
  statusReason: null,
  statusChangedAt: "2026-12-10T09:00:00+07:00",
  licensedDomains: ["zalopay.vn"],
  redistributionAllowed: false,
  redistributionNote: null,
  ipWhitelistEnabled: true,
  allowedIps: ["203.0.113.10"],
  ipWhitelistNote: null,
  connectionLocked: false,
  connectionLockReason: null,
  connectionLockedAt: null,
  connectionLockedBy: null,
  rateLimitPerMinute: null,
  effectiveRateLimitPerMinute: 120,
  lastAccessAt: "2026-12-10T10:40:00+07:00",
  pendingOrderCount: 0,
  version: 3,
  createdAt: "2026-12-09T08:00:00+07:00",
  createdBy: "admin",
  updatedAt: null,
  updatedBy: null,
  activeCredentialCount: 1,
  channel: {
    platformDetail: "partner_zalopay",
    paymentMethodSystemName: "Payments.Partner.ZALOPAY",
    reportLabel: "Đại lý ZaloPay"
  },
  ...overrides
});

export const credentialFixture = (
  overrides: Partial<PartnerCredential> = {}
): PartnerCredential => ({
  id: 31,
  environment: "SANDBOX",
  apiKey: "ncc_sbx_zalopay_3f9a12bc",
  secretHint: "x9Qa",
  status: "ACTIVE",
  state: "ACTIVE",
  usable: true,
  expiresAt: null,
  replacedById: null,
  note: null,
  lastUsedAt: "2026-12-10T10:40:00+07:00",
  lastUsedIp: "203.0.113.10",
  createdAt: "2026-12-09T09:00:00+07:00",
  createdBy: "admin",
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  ...overrides
});

export const CONNECTION_INFO: PartnerConnectionInfo = {
  available: true,
  unavailableReason: null,
  environment: "SANDBOX",
  baseUrl: "https://partner-sandbox.example.com/api/partner-booking/v2",
  specVersion: "2.0",
  signatureAlgorithm: "NCC-HMAC-SHA256",
  maxClockSkewSeconds: 300,
  defaultRateLimitPerMinute: 120
};

export const ALL_PARTNER_ACTIONS: PermissionAction[] = [
  "access",
  "list",
  "view",
  "create",
  "update",
  "approve"
];
export const ALL_CREDENTIAL_ACTIONS: PermissionAction[] = ["view", "create", "update", "delete"];

export const grantPermissions = (
  partners: PermissionAction[],
  credentials: PermissionAction[] = []
) =>
  usePermissionStore.setState({
    assignments: [
      { permissionKey: PARTNER_PERMISSION_KEY, actions: partners },
      { permissionKey: PARTNER_CREDENTIAL_PERMISSION_KEY, actions: credentials }
    ]
      .filter((item) => item.actions.length)
      .map((item) => ({
        permissionKey: item.permissionKey,
        actions: Object.fromEntries(item.actions.map((action) => [action, true])) as Record<
          PermissionAction,
          boolean
        >
      }))
  });

export type RecordedRequest = { method: string; url: URL; body?: unknown };

/** Ghi lại mọi request (method, URL, body JSON) gửi tới MSW. */
export const recordRequests = () => {
  const requests: RecordedRequest[] = [];
  server.events.on("request:start", async ({ request }) => {
    const contentType = request.headers.get("content-type");
    const body = contentType?.includes("application/json")
      ? await request.clone().json()
      : undefined;
    requests.push({ method: request.method, url: new URL(request.url), body });
  });
  return requests;
};

export const startPartnerApi = async () => {
  await initApi(API);
  useAuthStore.getState().login("staff-token", "staff-refresh", 12);
};

/** Hiện đường dẫn + query + state của router để kiểm tra không có dữ liệu nhạy cảm. */
const LocationProbe = () => {
  const location = useLocation();
  return (
    <div data-testid="location-probe" hidden>
      {`${location.pathname}${location.search}${location.hash}|${JSON.stringify(location.state ?? null)}`}
    </div>
  );
};

export const renderPartnerRoutes = (initialEntry: string, routes: ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter initialEntries={[initialEntry]}>
            <Routes>{routes}</Routes>
            <LocationProbe />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );

/**
 * Chờ dữ liệu từ MSW / render antd: mặc định 1 giây của Testing Library không đủ khi
 * chạy song song nhiều file trên máy chậm (cùng cách FestivalsPage/HolidaysPage test).
 */
export const slow = { timeout: 10_000 };

/** Modal antd đang mở có tiêu đề khớp. */
export const findModal = async (title: string | RegExp) => {
  const titles = await screen.findAllByText(
    title,
    { selector: ".ant-modal-title, .ant-modal-confirm-title" },
    slow
  );
  return titles[titles.length - 1].closest<HTMLElement>(".ant-modal")!;
};

export const clickButton = (container: HTMLElement, text: string | RegExp) =>
  fireEvent.click(within(container).getByText(text).closest("button")!);

/** Bấm nút theo tên truy cập (tránh trùng chữ với tiêu đề modal). */
export const clickRoleButton = (container: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(container).getByRole("button", { name }));

export { Route };
