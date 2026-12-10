import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { Partner } from "@shared/types";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PartnerDetailPage from "./PartnerDetailPage";
import { SECRET_AUTO_MASK_MS } from "./components/PartnerSecretModal";
import { partnerLockImpactText } from "./partner.utils";
import {
  ALL_CREDENTIAL_ACTIONS,
  ALL_PARTNER_ACTIONS,
  BASE,
  clickRoleButton,
  CONNECTION_INFO,
  credentialFixture,
  findModal,
  grantPermissions,
  partnerFixture,
  recordRequests,
  renderPartnerRoutes,
  Route,
  slow,
  startPartnerApi,
  type RecordedRequest
} from "./partnerTestUtils";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const SECRET = "nccs_TEST-ONLY-9f3c1a7e5b2d4c6e8a0b";
const NEW_API_KEY = "ncc_sbx_zalopay_77aa01ff";
const API_KEY = "ncc_sbx_zalopay_3f9a12bc";

let requests: RecordedRequest[];
let currentPartner: Partner;

const renderDetail = (tab?: string) =>
  renderPartnerRoutes(
    `/partners/8${tab ? `?tab=${tab}` : ""}`,
    <Route path="/partners/:id" element={<PartnerDetailPage />} />
  );

const issuedCredential = credentialFixture({
  id: 32,
  apiKey: NEW_API_KEY,
  secretHint: SECRET.slice(-4),
  lastUsedAt: null,
  lastUsedIp: null
});

const lockedPartner = (overrides: Partial<Partner> = {}) =>
  partnerFixture({
    connectionLocked: true,
    connectionLockReason: "Nghi lộ Secret Key",
    connectionLockedAt: "2026-12-10T11:00:00+07:00",
    connectionLockedBy: "secops",
    ...overrides
  });

beforeEach(async () => {
  await startPartnerApi();
  requests = recordRequests();
  currentPartner = partnerFixture();
  server.use(
    http.get(`${BASE}/connection-info`, () => HttpResponse.json(CONNECTION_INFO)),
    http.get(`${BASE}/8`, () => HttpResponse.json(currentPartner)),
    http.get(`${BASE}/8/credentials`, () =>
      HttpResponse.json({ serverEnvironment: "SANDBOX", items: [credentialFixture()] })
    ),
    http.post(`${BASE}/8/credentials`, () =>
      HttpResponse.json({ credential: issuedCredential, secretKey: SECRET }, { status: 201 })
    ),
    http.post(`${BASE}/8/credentials/31/rotate`, () =>
      HttpResponse.json({ credential: issuedCredential, secretKey: SECRET }, { status: 201 })
    ),
    http.get(`${BASE}/8/transactions`, () =>
      HttpResponse.json({
        items: [
          {
            orderId: 3051877,
            partnerOrderRef: "ZP-20261210-000123",
            status: "CONFIRMED",
            amount: 150000,
            paidAmount: 150000,
            currency: "VND",
            seatCount: 2,
            showtimeId: 410231,
            paymentRef: "ZPTX-7781234401",
            createdAt: "2026-12-10T19:02:11+07:00",
            expiresAt: "2026-12-10T19:17:11+07:00",
            confirmedAt: "2026-12-10T19:05:40+07:00",
            cancelledAt: null
          }
        ],
        page: 1,
        pageSize: 50,
        total: 1
      })
    ),
    http.get(`${BASE}/8/activity`, () =>
      HttpResponse.json({
        items: [
          {
            id: 501,
            action: "CREATE",
            timestamp: "2026-12-10T09:00:00+07:00",
            model: "PartnerCredential",
            userId: 1,
            username: "admin",
            changedFields: ["credentialId", "environment", "expiresAt", "note"],
            oldValues: null,
            newValues: { credentialId: 31, environment: "SANDBOX", expiresAt: null, note: null }
          },
          {
            id: 500,
            action: "UPDATE",
            timestamp: "2026-12-10T08:00:00+07:00",
            model: "Partner",
            userId: 1,
            username: "admin",
            changedFields: ["status", "statusReason"],
            oldValues: { status: "PENDING_INTEGRATION", statusReason: null },
            newValues: { status: "ACTIVE", statusReason: null }
          }
        ],
        current: 1,
        pageSize: 20,
        total: 2
      })
    )
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

const requested = (method: string, pathname: string) =>
  requests.filter((request) => request.method === method && request.url.pathname === pathname);

describe("PartnerDetailPage", { timeout: 60_000 }, () => {
  it("shows the general information with the licensed scope", async () => {
    grantPermissions(["access", "list", "view", "update"]);
    renderDetail();

    expect(await screen.findByRole("heading", { name: "ZaloPay" }, slow)).toBeInTheDocument();
    expect(
      screen.getByRole("tab", { name: "Thông tin chung", selected: true })
    ).toBeInTheDocument();
    expect(screen.getByText("Đại lý ZALOPAY")).toBeInTheDocument();
    expect(screen.getByText("Payments.Partner.ZALOPAY · partner_zalopay")).toBeInTheDocument();
    expect(screen.getByText("zalopay.vn")).toBeInTheDocument();
    expect(screen.getByText("Thông tin quản lý, không phải cơ chế xác thực.")).toBeInTheDocument();
    expect(screen.getByText("Không (mặc định)")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sửa thông tin" })).toBeInTheDocument();
    expect(screen.queryByText("Đã khoá kết nối")).not.toBeInTheDocument();
  });

  it("gates sales and lock actions behind “Duyệt” and the connection security “Sửa”", async () => {
    grantPermissions(["access", "list", "view", "update"], ["view"]);
    renderDetail("status");

    expect(await screen.findByRole("button", { name: "Tạm dừng bán vé mới" }, slow)).toBeDisabled();
    expect(screen.getByRole("button", { name: "Khoá kết nối" })).toBeDisabled();
    expect(screen.getByText("10:40 10/12/2026")).toBeInTheDocument();
    expect(screen.getByText("0 đơn chờ đại lý xác nhận")).toBeInTheDocument();
    expect(screen.getByText("Đang mở")).toBeInTheDocument();
  });

  it("suspends new sales only with a reason and the typed partner code, sending the version on screen", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.patch(`${BASE}/8/status`, () =>
        HttpResponse.json(partnerFixture({ status: "SUSPENDED", version: 4 }))
      )
    );
    renderDetail("status");
    await screen.findByRole("heading", { name: "ZaloPay" }, slow);

    clickRoleButton(document.body, "Tạm dừng bán vé mới");
    const modal = await findModal("Tạm dừng bán vé mới của đại lý ZaloPay?");
    expect(within(modal).getByText(/dừng có kiểm soát/)).toBeInTheDocument();
    expect(
      within(modal).getByText("Cần chặn ngay mọi request (nghi lộ Secret Key)?")
    ).toBeInTheDocument();

    clickRoleButton(modal, "Tạm dừng bán vé mới");
    expect(
      await within(modal).findByText("Vui lòng nhập lý do", undefined, slow)
    ).toBeInTheDocument();
    expect(within(modal).getByText("Mã xác nhận không khớp")).toBeInTheDocument();

    fireEvent.change(within(modal).getByLabelText("Lý do tạm dừng"), {
      target: { value: "Đối soát lệch" }
    });
    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "zalopay" }
    });
    clickRoleButton(modal, "Tạm dừng bán vé mới");

    await waitFor(
      () => expect(requested("PATCH", "/api/pos/partners/8/status")).toHaveLength(1),
      slow
    );
    expect(requested("PATCH", "/api/pos/partners/8/status")[0].body).toEqual({
      version: 3,
      status: "SUSPENDED",
      reason: "Đối soát lệch"
    });
  });

  it("locks the connection after stating the impact with the pending orders, then shows the banner", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view", "update"]);
    currentPartner = partnerFixture({ pendingOrderCount: 2 });
    server.use(
      http.post(`${BASE}/8/lock`, () => {
        currentPartner = lockedPartner({ pendingOrderCount: 2, version: 4 });
        return HttpResponse.json(currentPartner);
      })
    );
    renderDetail("status");
    await screen.findByRole("heading", { name: "ZaloPay" }, slow);

    clickRoleButton(document.body, "Khoá kết nối");
    const modal = await findModal("Khoá kết nối đại lý ZaloPay?");
    expect(within(modal).getByText(partnerLockImpactText(2))).toBeInTheDocument();
    clickRoleButton(modal, "Khoá kết nối");
    expect(
      await within(modal).findByText("Vui lòng nhập lý do khoá", undefined, slow)
    ).toBeInTheDocument();
    expect(requested("POST", "/api/pos/partners/8/lock")).toHaveLength(0);

    fireEvent.change(within(modal).getByLabelText("Lý do khoá"), {
      target: { value: "Nghi lộ Secret Key" }
    });
    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "ZALOPAY" }
    });
    clickRoleButton(modal, "Khoá kết nối");

    expect(
      await screen.findByText(
        "Đã khoá kết nối: mọi request Partner API của đại lý đang bị từ chối trên tất cả server.",
        undefined,
        slow
      )
    ).toBeInTheDocument();
    expect(requested("POST", "/api/pos/partners/8/lock")[0].body).toEqual({
      version: 3,
      reason: "Nghi lộ Secret Key"
    });
    expect(
      await screen.findByRole("button", { name: "Mở khoá kết nối" }, slow)
    ).toBeInTheDocument();
  });

  it("unlocks with an optional reason, sent as null when blank", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view", "update"]);
    currentPartner = lockedPartner();
    server.use(
      http.post(`${BASE}/8/unlock`, () => {
        currentPartner = partnerFixture({ version: 4 });
        return HttpResponse.json(currentPartner);
      })
    );
    renderDetail("status");

    expect(
      await screen.findByText(
        "Đã khoá kết nối: mọi request Partner API của đại lý đang bị từ chối trên tất cả server.",
        undefined,
        slow
      )
    ).toBeInTheDocument();
    expect(
      screen.getByText(/Lý do: Nghi lộ Secret Key\. Khoá lúc 11:00 10\/12\/2026 · secops/)
    ).toBeInTheDocument();

    clickRoleButton(document.body, "Mở khoá kết nối");
    const modal = await findModal("Mở khoá kết nối đại lý ZaloPay?");
    clickRoleButton(modal, "Mở khoá kết nối");

    await waitFor(
      () => expect(requested("POST", "/api/pos/partners/8/unlock")).toHaveLength(1),
      slow
    );
    expect(requested("POST", "/api/pos/partners/8/unlock")[0].body).toEqual({
      version: 3,
      reason: null
    });
  });

  it("asks to reload on a version conflict instead of overwriting", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    let putCount = 0;
    server.use(
      http.put(`${BASE}/8`, () => {
        putCount += 1;
        if (putCount === 1)
          return HttpResponse.json(
            { statusCode: 409, code: "PARTNER_VERSION_CONFLICT", message: "changed" },
            { status: 409 }
          );
        return HttpResponse.json(currentPartner);
      })
    );
    renderDetail();
    await screen.findByRole("heading", { name: "ZaloPay" }, slow);

    clickRoleButton(document.body, "Sửa thông tin");
    const modal = await findModal("Sửa thông tin đại lý ZALOPAY");
    expect(within(modal).getByLabelText("Mã đại lý")).toBeDisabled();
    fireEvent.change(within(modal).getByLabelText("Tên đại lý"), {
      target: { value: "ZaloPay VN" }
    });
    currentPartner = partnerFixture({ version: 4, contactName: "Trần Thị B" });
    clickRoleButton(modal, "Lưu");

    expect(
      await within(modal).findByText(/vừa được người khác thay đổi/, undefined, slow)
    ).toBeInTheDocument();
    expect(within(modal).getByRole("button", { name: "Lưu" })).toBeDisabled();

    clickRoleButton(modal, "Tải lại bản mới nhất");
    await waitFor(
      () => expect(within(modal).getByLabelText("Người liên hệ")).toHaveValue("Trần Thị B"),
      slow
    );
    clickRoleButton(modal, "Lưu");

    await waitFor(() => expect(requested("PUT", "/api/pos/partners/8")).toHaveLength(2), slow);
    expect(requested("PUT", "/api/pos/partners/8")[1].body).toMatchObject({
      version: 4,
      contactName: "Trần Thị B",
      licensedDomains: ["zalopay.vn"],
      redistributionAllowed: false,
      redistributionNote: null
    });
  });

  it("shows IP Whitelist and API keys read-only without connection security write rights", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view"]);
    renderDetail("security");

    expect(await screen.findByText(API_KEY, undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Credential #31")).toBeInTheDocument();
    expect(screen.getByText("IP 203.0.113.10")).toBeInTheDocument();
    expect(screen.getByText("Đang bật")).toBeInTheDocument();
    expect(screen.getByText(/Máy chủ đang kết nối:/)).toBeInTheDocument();
    expect(screen.getByText("(mặc định máy chủ)")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cấp API Key/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sửa IP Whitelist/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText(`Thao tác ${API_KEY}`)).not.toBeInTheDocument();
    // Không hiện bất kỳ phần nào của Secret Key, kể cả 4 ký tự cuối.
    expect(document.body.textContent).not.toContain("x9Qa");
  });

  it("never asks for API keys without the connection security view permission", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderDetail("security");

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem API Key của đại lý", undefined, slow)
    ).toBeInTheDocument();
    expect(screen.getByText("IP Whitelist và giới hạn request")).toBeInTheDocument();
    expect(requested("GET", "/api/pos/partners/8/credentials")).toHaveLength(0);
  });

  it("saves the IP Whitelist and rate limit with the version, showing rejected entries on the field", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view", "update"]);
    let puts = 0;
    server.use(
      http.put(`${BASE}/8/security`, () => {
        puts += 1;
        return puts === 1
          ? HttpResponse.json(
              {
                statusCode: 422,
                code: "PARTNER_IP_WHITELIST_INVALID",
                message: "invalid",
                details: { entries: ["2001:db8::/48"] }
              },
              { status: 422 }
            )
          : HttpResponse.json(partnerFixture({ version: 4 }));
      })
    );
    renderDetail("security");
    await screen.findByText(API_KEY, undefined, slow);

    clickRoleButton(document.body, "Sửa IP Whitelist / giới hạn");
    const modal = await findModal("IP Whitelist và giới hạn request: ZaloPay");
    const ips = within(modal).getByLabelText("Danh sách IP được phép");
    fireEvent.change(ips, { target: { value: "" } });
    expect(
      await within(modal).findByText(
        "IP Whitelist đang bật nhưng danh sách trống. Mọi request của đại lý sẽ bị từ chối.",
        undefined,
        slow
      )
    ).toBeInTheDocument();

    fireEvent.change(ips, { target: { value: "203.0.113.10\n10.0.0.0/8" } });
    clickRoleButton(modal, "Lưu");
    expect(
      await within(modal).findByText(/^Không hợp lệ: 10\.0\.0\.0\/8\./, undefined, slow)
    ).toBeInTheDocument();
    expect(requested("PUT", "/api/pos/partners/8/security")).toHaveLength(0);

    fireEvent.change(ips, { target: { value: "203.0.113.10\n2001:DB8::/48" } });
    const rateLimit = within(modal).getByRole("spinbutton", { name: "Giới hạn request/phút" });
    expect(rateLimit).toHaveAttribute("placeholder", "120");
    fireEvent.change(rateLimit, { target: { value: "300" } });
    fireEvent.blur(rateLimit);
    clickRoleButton(modal, "Lưu");
    expect(
      await within(modal).findByText(/^IP không hợp lệ: 2001:db8::\/48\./, undefined, slow)
    ).toBeInTheDocument();

    clickRoleButton(modal, "Lưu");
    await waitFor(
      () => expect(requested("PUT", "/api/pos/partners/8/security")).toHaveLength(2),
      slow
    );
    expect(requested("PUT", "/api/pos/partners/8/security")[1].body).toEqual({
      version: 3,
      ipWhitelistEnabled: true,
      allowedIps: ["203.0.113.10", "2001:db8::/48"],
      ipWhitelistNote: null,
      rateLimitPerMinute: 300
    });
  });

  it("requires the approved exception reason to turn the IP Whitelist off", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view", "update"]);
    server.use(
      http.put(`${BASE}/8/security`, () => HttpResponse.json(partnerFixture({ version: 4 })))
    );
    renderDetail("security");
    await screen.findByText(API_KEY, undefined, slow);

    clickRoleButton(document.body, "Sửa IP Whitelist / giới hạn");
    const modal = await findModal("IP Whitelist và giới hạn request: ZaloPay");
    fireEvent.click(within(modal).getByRole("switch", { name: "Bật IP Whitelist" }));
    const note = await within(modal).findByLabelText(
      "Lý do ngoại lệ IP Whitelist (NCC phê duyệt)",
      undefined,
      slow
    );
    clickRoleButton(modal, "Lưu");
    expect(
      await within(modal).findByText("Vui lòng nhập lý do ngoại lệ", undefined, slow)
    ).toBeInTheDocument();

    fireEvent.change(note, { target: { value: "Đại lý dùng IP động, NCC duyệt 10/12" } });
    clickRoleButton(modal, "Lưu");

    await waitFor(
      () => expect(requested("PUT", "/api/pos/partners/8/security")).toHaveLength(1),
      slow
    );
    expect(requested("PUT", "/api/pos/partners/8/security")[0].body).toEqual({
      version: 3,
      ipWhitelistEnabled: false,
      allowedIps: ["203.0.113.10"],
      ipWhitelistNote: "Đại lý dùng IP động, NCC duyệt 10/12",
      rateLimitPerMinute: null
    });
  });

  it("shows a new Secret Key once and keeps it out of storage, caches, logs and the URL", async () => {
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method)
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    renderDetail("security");
    await screen.findByText(API_KEY, undefined, slow);

    clickRoleButton(document.body, "Cấp API Key");
    const issueModal = await findModal("Cấp API Key cho ZaloPay");
    clickRoleButton(issueModal, "Cấp API Key");

    const secretModal = await findModal(/CHỈ HIỂN THỊ MỘT LẦN/);
    expect(requested("POST", "/api/pos/partners/8/credentials")[0].body).toEqual({
      expiresAt: null,
      note: null
    });
    expect(
      within(secretModal).getByText("Chỉ hiển thị một lần; NCC chỉ lưu bản mã hoá.")
    ).toBeInTheDocument();
    expect(within(secretModal).getByText(NEW_API_KEY)).toBeInTheDocument();
    expect(within(secretModal).getByText(CONNECTION_INFO.baseUrl!)).toBeInTheDocument();
    // Mặc định che: Secret Key chưa có trong DOM.
    expect(document.body.innerHTML).not.toContain(SECRET);

    clickRoleButton(secretModal, "Hiện");
    expect(within(secretModal).getByTestId("partner-secret-value")).toHaveTextContent(SECRET);
    fireEvent.click(within(secretModal).getByLabelText("Sao chép Secret Key"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SECRET), slow);
    fireEvent.click(within(secretModal).getByLabelText("Sao chép API Key"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(NEW_API_KEY), slow);

    // Không đóng bằng Esc; "Đóng" chỉ bật sau khi xác nhận đã lưu.
    fireEvent.keyDown(secretModal, { key: "Escape", code: "Escape", keyCode: 27 });
    expect(screen.getByText(/CHỈ HIỂN THỊ MỘT LẦN/)).toBeInTheDocument();
    const closeButton = within(secretModal).getByRole("button", { name: "Đóng" });
    expect(closeButton).toBeDisabled();
    fireEvent.click(within(secretModal).getByRole("checkbox"));
    fireEvent.click(closeButton);

    await waitFor(
      () => expect(screen.queryByText(/CHỈ HIỂN THỊ MỘT LẦN/)).not.toBeInTheDocument(),
      slow
    );
    await waitFor(
      () => expect(requested("GET", "/api/pos/partners/8/credentials")).toHaveLength(2),
      slow
    );

    expect(document.body.innerHTML).not.toContain(SECRET);
    const storages = [sessionStorage, localStorage].flatMap((storage) =>
      Object.keys(storage).map((key) => `${key}=${storage.getItem(key)}`)
    );
    expect(storages.join("\n")).not.toContain(SECRET);
    const queries = queryClient
      .getQueryCache()
      .getAll()
      .map((query) => JSON.stringify(query.state.data ?? null));
    expect(queries.join("\n")).not.toContain(SECRET);
    const mutations = queryClient
      .getMutationCache()
      .getAll()
      .map((mutation) =>
        JSON.stringify({ data: mutation.state.data, variables: mutation.state.variables })
      );
    expect(mutations.length).toBeGreaterThan(0);
    expect(mutations.join("\n")).not.toContain(SECRET);
    const logged = consoleSpies.flatMap((spy) => spy.mock.calls.flat().map((arg) => String(arg)));
    expect(logged.join("\n")).not.toContain(SECRET);
    expect(screen.getByTestId("location-probe").textContent).not.toContain(SECRET);
    expect(window.location.href).not.toContain(SECRET);
    expect(JSON.stringify(window.history.state ?? null)).not.toContain(SECRET);
  });

  it("rotates with a grace period and re-masks the revealed secret after 30 seconds", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    renderDetail("security");
    await screen.findByText(API_KEY, undefined, slow);

    fireEvent.click(screen.getByLabelText(`Thao tác ${API_KEY}`));
    fireEvent.click(await screen.findByText("Thay API Key", undefined, slow));
    const rotateModal = await findModal("Thay API Key");
    expect(within(rotateModal).getByText(/Credential #31/)).toBeInTheDocument();
    expect(
      within(rotateModal).getByText(/API Key cũ còn dùng được thêm 24 giờ/)
    ).toBeInTheDocument();
    clickRoleButton(rotateModal, "Thay API Key");

    const secretModal = await findModal(/CHỈ HIỂN THỊ MỘT LẦN/);
    expect(requested("POST", "/api/pos/partners/8/credentials/31/rotate")[0].body).toEqual({
      graceHours: 24,
      note: null
    });
    vi.useFakeTimers();
    try {
      fireEvent.click(within(secretModal).getByRole("button", { name: "Hiện" }));
      expect(within(secretModal).getByTestId("partner-secret-value")).toHaveTextContent(SECRET);
      act(() => {
        vi.advanceTimersByTime(SECRET_AUTO_MASK_MS);
      });
      expect(within(secretModal).getByTestId("partner-secret-value")).not.toHaveTextContent(SECRET);
    } finally {
      vi.useRealTimers();
    }
  });

  it("revokes an API key only after the reason and the typed code", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    server.use(
      http.post(`${BASE}/8/credentials/31/revoke`, () =>
        HttpResponse.json(credentialFixture({ status: "REVOKED", state: "REVOKED", usable: false }))
      )
    );
    renderDetail("security");
    await screen.findByText(API_KEY, undefined, slow);

    fireEvent.click(screen.getByLabelText(`Thao tác ${API_KEY}`));
    fireEvent.click(await screen.findByText("Thu hồi", undefined, slow));
    const modal = await findModal("Thu hồi API Key?");
    expect(
      within(modal).getByText(/Mọi server từ chối credential bị thu hồi chậm nhất sau 60 giây/)
    ).toBeInTheDocument();
    expect(
      within(modal).getByText(/không còn API Key hiệu lực nào ở môi trường này/)
    ).toBeInTheDocument();

    fireEvent.change(within(modal).getByLabelText("Lý do"), {
      target: { value: "Nghi lộ Secret Key" }
    });
    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "SAI_MA" }
    });
    clickRoleButton(modal, "Thu hồi");
    expect(
      await within(modal).findByText("Mã xác nhận không khớp", undefined, slow)
    ).toBeInTheDocument();
    expect(requested("POST", "/api/pos/partners/8/credentials/31/revoke")).toHaveLength(0);

    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "ZALOPAY" }
    });
    clickRoleButton(modal, "Thu hồi");

    await waitFor(
      () => expect(requested("POST", "/api/pos/partners/8/credentials/31/revoke")).toHaveLength(1),
      slow
    );
    expect(requested("POST", "/api/pos/partners/8/credentials/31/revoke")[0].body).toEqual({
      reason: "Nghi lộ Secret Key"
    });
  });

  it("shows the connection guide of this server", async () => {
    grantPermissions(["access"]);
    renderDetail("guide");

    expect(await screen.findByText(CONNECTION_INFO.baseUrl!, undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("NCC-HMAC-SHA256")).toBeInTheDocument();
    expect(screen.getByText("300 giây (5 phút)")).toBeInTheDocument();
    expect(screen.getByText("Phiên bản 1.0")).toBeInTheDocument();
    expect(
      screen.getByText("Mặc định 120 request/phút · ZaloPay: 120 request/phút")
    ).toBeInTheDocument();
    expect(screen.getByText("X-NCC-Signature")).toBeInTheDocument();
  });

  it("explains in Vietnamese why Partner API is unavailable on this server", async () => {
    grantPermissions(["access"]);
    server.use(
      http.get(`${BASE}/connection-info`, () =>
        HttpResponse.json({
          ...CONNECTION_INFO,
          available: false,
          unavailableReason: "ENCRYPTION_KEYS_INVALID"
        })
      )
    );
    renderDetail("guide");

    expect(
      await screen.findByText(
        "Máy chủ thiếu hoặc sai khoá mã hoá Secret Key (PARTNER_SECRET_ENCRYPTION_KEYS): chưa cấp được API Key, đại lý chưa gọi được API.",
        undefined,
        slow
      )
    ).toBeInTheDocument();
  });

  it("loads transactions for a Vietnam-time window", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderDetail("transactions");

    expect(await screen.findByText("ZP-20261210-000123", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Đã xác nhận")).toBeInTheDocument();
    const [transactionsRequest] = requested("GET", "/api/pos/partners/8/transactions");
    const params = Object.fromEntries(transactionsRequest.url.searchParams);
    expect(params.from).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+07:00$/);
    expect(params.to).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+07:00$/);
    expect(params).toMatchObject({ page: "1", pageSize: "50" });
  });

  it("shows the activity history under “Hoạt động & trạng thái”, naming API keys “Credential #Id”", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderDetail("status");

    expect(await screen.findByText("Tạo API Key đại lý", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Credential #31")).toBeInTheDocument();
    expect(screen.getByText("Cập nhật đại lý")).toBeInTheDocument();
    expect(document.body.textContent).not.toContain(API_KEY);
  });

  it("hides transactions and activity without “Chi tiết”", async () => {
    grantPermissions(["access", "list"]);
    renderDetail("transactions");

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem giao dịch của đại lý", undefined, slow)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Hoạt động & trạng thái" }));
    expect(
      await screen.findByText(
        "Bạn chưa được cấp quyền xem lịch sử hoạt động của đại lý",
        undefined,
        slow
      )
    ).toBeInTheDocument();
    expect(requested("GET", "/api/pos/partners/8/transactions")).toHaveLength(0);
    expect(requested("GET", "/api/pos/partners/8/activity")).toHaveLength(0);
  });
});
