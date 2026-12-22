import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type {
  MemberCustomer,
  MemberCustomerListItem,
  PermissionAction,
  U22Request,
  U22RequestInfo
} from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import type { ReactNode } from "react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";

export const API = "http://customers-page.test";
export const BASE = `${API}/api/pos/customers`;

export const listItem = (
  overrides: Partial<MemberCustomerListItem> = {}
): MemberCustomerListItem => ({
  id: 101,
  fullName: "Nguyễn Văn An",
  phone: "0912000001",
  email: "an@example.com",
  birthDay: "2005-06-15",
  idCardMasked: "0792••••1234",
  studentIdCardMasked: null,
  cardCode: "9000000000001",
  tier: "MEMBER",
  tierName: "Member",
  u22: { status: "NONE", validUntil: null },
  points: 1200,
  cardIssuedOn: "2026-12-01",
  active: true,
  locked: false,
  sync: {
    status: "SYNCED",
    errorCode: null,
    errorField: null,
    warning: null,
    conflictCustomerId: null,
    lastSyncedAt: "2026-12-16T03:00:00.000Z"
  },
  ...overrides
});

export const customerDetail = (overrides: Partial<MemberCustomer> = {}): MemberCustomer => ({
  ...listItem(),
  sex: true,
  idCard: "079205001234",
  studentIdCard: null,
  address: "Hà Nội",
  revision: "rev-1",
  lastActivityAt: null,
  cardIssuedAt: "2026-12-01T09:30:00",
  tierChangedAt: "2026-12-01T09:30:00",
  crmCardCode: null,
  legacyPointReward: 0,
  legacyPointCard: 0,
  u22Reviews: [],
  locks: [],
  u22Request: null,
  nextSyncAttemptAt: null,
  ...overrides
});

export const requestInfo = (overrides: Partial<U22RequestInfo> = {}): U22RequestInfo => ({
  age: 21,
  submittedAt: "2026-12-16T02:00:00.000Z",
  notices: [],
  sameIdCardCustomerId: null,
  ...overrides
});

export const u22Request = (overrides: Partial<U22Request> = {}): U22Request => ({
  ...listItem({ u22: { status: "PENDING", validUntil: null } }),
  sex: true,
  idCard: "079205001234",
  studentIdCard: "SV2024A15",
  address: "Hà Nội",
  revision: "rev-1",
  u22Request: requestInfo(),
  ...overrides
});

export const page = <T,>(data: T[], total = data.length) => ({
  data,
  total,
  current: 1,
  pageSize: 20,
  pageCount: Math.ceil(total / 20)
});

type Grants = Partial<
  Record<
    | "customers"
    | "customer_u22"
    | "customer_sync"
    | "customer_lock"
    | "customer_delete"
    | "customer_password"
    | "order_history",
    PermissionAction[]
  >
>;

export const ALL_GRANTS: Grants = {
  customers: ["access", "list", "view", "create", "update"],
  customer_u22: ["access", "list", "view", "approve"],
  customer_sync: ["access", "view", "update"],
  customer_lock: ["access", "update"]
};

export const grant = (grants: Grants) =>
  usePermissionStore.setState({
    assignments: Object.entries(grants).map(([permissionKey, actions]) => ({
      permissionKey,
      actions: Object.fromEntries(actions.map((action) => [action, true]))
    }))
  });

export type RecordedRequest = { method: string; url: URL; body?: unknown };

export const recordRequests = () => {
  const requests: RecordedRequest[] = [];
  server.events.on("request:start", async ({ request }) => {
    const isJson = request.headers.get("content-type")?.includes("application/json");
    const text = isJson ? await request.clone().text() : "";
    requests.push({
      method: request.method,
      url: new URL(request.url),
      body: text ? JSON.parse(text) : undefined
    });
  });
  return requests;
};

export const startCustomerApi = async () => {
  await initApi(API);
  useAuthStore.getState().login("staff-token", "staff-refresh", 12);
};

/** Đường dẫn đang mở: kiểm tra SĐT/CCCD không nằm trên đó. */
const LocationProbe = () => {
  const { pathname, search } = useLocation();
  return <div data-testid="location">{`${pathname}${search}`}</div>;
};

export const renderCustomerRoutes = (initialEntry: string, routes: ReactNode) =>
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

/** Chờ MSW và antd khi chạy song song nhiều file trên máy chậm. */
export const slow = { timeout: 10_000 };

export const findModal = async (title: string | RegExp) => {
  const titles = await screen.findAllByText(
    title,
    { selector: ".ant-modal-title, .ant-modal-confirm-title" },
    slow
  );
  return titles[titles.length - 1].closest<HTMLElement>(".ant-modal")!;
};

export const clickButton = (container: HTMLElement, name: string | RegExp) =>
  fireEvent.click(within(container).getByRole("button", { name }));

export const openRowMenu = async (name: string) => {
  fireEvent.click(screen.getByLabelText(`Thao tác ${name}`));
  return screen.findByRole("menu", undefined, slow);
};

export { Route };
