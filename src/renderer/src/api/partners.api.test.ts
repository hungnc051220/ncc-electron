import { useAuthStore } from "@renderer/store/auth.store";
import { server } from "@renderer/test/msw/server";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initApi } from "./client";
import { partnersApi } from "./partners.api";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://partners.test";
const BASE = `${API}/api/pos/partners`;
const SECRET = "nccs_api-test-secret-value-0001";

const recordRequests = () => {
  const requests: { method: string; url: URL; body?: unknown; auth: string | null }[] = [];
  server.events.on("request:start", async ({ request }) => {
    const contentType = request.headers.get("content-type");
    const body = contentType?.includes("application/json")
      ? await request.clone().json()
      : undefined;
    requests.push({
      method: request.method,
      url: new URL(request.url),
      body,
      auth: request.headers.get("authorization")
    });
  });
  return requests;
};

const credential = { id: 31, environment: "SANDBOX", apiKey: "ncc_sbx_zalopay_3f9a12bc" };

describe("partnersApi", () => {
  let requests: ReturnType<typeof recordRequests>;

  beforeEach(async () => {
    await initApi(API);
    useAuthStore.getState().login("staff-token", "staff-refresh", 12);
    requests = recordRequests();
  });

  afterEach(() => {
    server.events.removeAllListeners();
  });

  it("lists partners with the staff token and omits empty filters", async () => {
    server.use(
      http.get(BASE, () => HttpResponse.json({ items: [], current: 2, pageSize: 50, total: 0 }))
    );

    const page = await partnersApi.getPage({
      keyword: "",
      status: "SUSPENDED",
      current: 2,
      pageSize: 50
    });

    expect(page.total).toBe(0);
    expect(requests[0].url.pathname).toBe("/api/pos/partners");
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
      status: "SUSPENDED",
      current: "2",
      pageSize: "50"
    });
    expect(requests[0].auth).toBe("Bearer staff-token");
  });

  it("reads connection info, detail, transactions and activity on their routes", async () => {
    server.use(
      http.get(`${BASE}/connection-info`, () => HttpResponse.json({ available: true })),
      http.get(`${BASE}/7`, () => HttpResponse.json({ id: 7 })),
      http.get(`${BASE}/7/transactions`, () =>
        HttpResponse.json({ items: [], page: 1, pageSize: 50, total: 0 })
      ),
      http.get(`${BASE}/7/activity`, () =>
        HttpResponse.json({ items: [], current: 1, pageSize: 20, total: 0 })
      )
    );

    await partnersApi.getConnectionInfo();
    await partnersApi.getById(7);
    await partnersApi.getTransactions({
      id: 7,
      query: {
        from: "2026-12-04T00:00:00+07:00",
        to: "2026-12-11T00:00:00+07:00",
        status: undefined,
        page: 1,
        pageSize: 50
      }
    });
    await partnersApi.getActivity({ id: 7, query: { current: 1, pageSize: 20 } });

    expect(requests.map((request) => request.url.pathname)).toEqual([
      "/api/pos/partners/connection-info",
      "/api/pos/partners/7",
      "/api/pos/partners/7/transactions",
      "/api/pos/partners/7/activity"
    ]);
    expect(Object.fromEntries(requests[2].url.searchParams)).toEqual({
      from: "2026-12-04T00:00:00+07:00",
      to: "2026-12-11T00:00:00+07:00",
      page: "1",
      pageSize: "50"
    });
  });

  it("creates with POST, updates with PUT + version and changes status with PATCH", async () => {
    server.use(
      http.post(BASE, () => HttpResponse.json({ id: 8 })),
      http.put(`${BASE}/8`, () => HttpResponse.json({ id: 8 })),
      http.patch(`${BASE}/8/status`, () => HttpResponse.json({ id: 8 }))
    );
    const info = {
      name: "ZaloPay",
      contactName: null,
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: null,
      note: null,
      licensedDomains: ["zalopay.vn", "ZaloPay iOS"],
      redistributionAllowed: true,
      redistributionNote: "Hợp đồng phụ lục 02/2026"
    };

    await partnersApi.create({ code: "ZALOPAY", ...info });
    await partnersApi.update({ id: 8, dto: { version: 3, ...info } });
    await partnersApi.changeStatus({
      id: 8,
      dto: { version: 4, status: "SUSPENDED", reason: "Đối soát lệch" }
    });

    expect(requests.map((request) => [request.method, request.url.pathname])).toEqual([
      ["POST", "/api/pos/partners"],
      ["PUT", "/api/pos/partners/8"],
      ["PATCH", "/api/pos/partners/8/status"]
    ]);
    expect(requests[0].body).toEqual({ code: "ZALOPAY", ...info });
    expect(requests[1].body).toEqual({ version: 3, ...info });
    expect(requests[2].body).toEqual({ version: 4, status: "SUSPENDED", reason: "Đối soát lệch" });
  });

  it("saves connection security with PUT and locks / unlocks with POST + version", async () => {
    server.use(
      http.put(`${BASE}/8/security`, () => HttpResponse.json({ id: 8 })),
      http.post(`${BASE}/8/lock`, () => HttpResponse.json({ id: 8 })),
      http.post(`${BASE}/8/unlock`, () => HttpResponse.json({ id: 8 }))
    );
    const security = {
      version: 5,
      ipWhitelistEnabled: true,
      allowedIps: ["203.0.113.10", "2001:db8::/48"],
      ipWhitelistNote: null,
      rateLimitPerMinute: 300
    };

    await partnersApi.updateSecurity({ id: 8, dto: security });
    await partnersApi.lockConnection({ id: 8, dto: { version: 6, reason: "Nghi lộ Secret Key" } });
    await partnersApi.unlockConnection({ id: 8, dto: { version: 7, reason: null } });

    expect(requests.map((request) => [request.method, request.url.pathname, request.body])).toEqual(
      [
        ["PUT", "/api/pos/partners/8/security", security],
        ["POST", "/api/pos/partners/8/lock", { version: 6, reason: "Nghi lộ Secret Key" }],
        ["POST", "/api/pos/partners/8/unlock", { version: 7, reason: null }]
      ]
    );
  });

  it("calls every credential route with its method and body", async () => {
    const credentials = `${BASE}/8/credentials`;
    server.use(
      http.get(credentials, () => HttpResponse.json({ serverEnvironment: "SANDBOX", items: [] })),
      http.post(credentials, () => HttpResponse.json({ credential, secretKey: SECRET })),
      http.post(`${credentials}/31/rotate`, () =>
        HttpResponse.json({ credential: { ...credential, id: 32 }, secretKey: SECRET })
      ),
      http.post(`${credentials}/32/revoke`, () => HttpResponse.json(credential))
    );

    await partnersApi.getCredentials(8);
    const issued = await partnersApi.issueCredential({
      partnerId: 8,
      dto: { expiresAt: "2027-06-30T23:59:59+07:00", note: null }
    });
    const rotated = await partnersApi.rotateCredential({
      partnerId: 8,
      credentialId: 31,
      dto: { graceHours: 24, note: "Thay định kỳ" }
    });
    await partnersApi.revokeCredential({
      partnerId: 8,
      credentialId: 32,
      dto: { reason: "Lộ Secret Key" }
    });

    expect(issued.secretKey).toBe(SECRET);
    expect(rotated.credential.id).toBe(32);
    expect(requests.map((request) => [request.method, request.url.pathname, request.body])).toEqual(
      [
        ["GET", "/api/pos/partners/8/credentials", undefined],
        [
          "POST",
          "/api/pos/partners/8/credentials",
          { expiresAt: "2027-06-30T23:59:59+07:00", note: null }
        ],
        [
          "POST",
          "/api/pos/partners/8/credentials/31/rotate",
          { graceHours: 24, note: "Thay định kỳ" }
        ],
        ["POST", "/api/pos/partners/8/credentials/32/revoke", { reason: "Lộ Secret Key" }]
      ]
    );
  });

  it("no longer exposes the removed revoke-all and per-credential allowed-ips routes", () => {
    expect(partnersApi).not.toHaveProperty("revokeAllCredentials");
    expect(partnersApi).not.toHaveProperty("updateAllowedIps");
  });
});
