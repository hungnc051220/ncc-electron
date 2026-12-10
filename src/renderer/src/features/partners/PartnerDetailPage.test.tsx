import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { Partner } from "@shared/types";
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PartnerDetailPage from "./PartnerDetailPage";
import { SECRET_AUTO_MASK_MS } from "./components/PartnerSecretModal";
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
const NEW_CLIENT_ID = "ncc_sbx_zalopay_77aa01ff";

let requests: RecordedRequest[];
let currentPartner: Partner;

const renderDetail = (tab?: string) =>
  renderPartnerRoutes(
    `/partners/8${tab ? `?tab=${tab}` : ""}`,
    <Route path="/partners/:id" element={<PartnerDetailPage />} />
  );

const issuedCredential = credentialFixture({
  id: 32,
  clientId: NEW_CLIENT_ID,
  secretHint: SECRET.slice(-4),
  lastTokenIssuedAt: null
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
      HttpResponse.json({ credential: issuedCredential, clientSecret: SECRET })
    ),
    http.post(`${BASE}/8/credentials/31/rotate`, () =>
      HttpResponse.json({ credential: issuedCredential, clientSecret: SECRET })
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
            changedFields: ["credentialId", "environment", "allowedIps", "note"],
            oldValues: null,
            newValues: {
              credentialId: 31,
              environment: "SANDBOX",
              allowedIps: "203.0.113.10",
              note: null
            }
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
  it("shows the partner information and gates status actions behind “Duyệt”", async () => {
    grantPermissions(["access", "list", "view", "update"]);
    renderDetail();

    expect(await screen.findByRole("heading", { name: "ZaloPay" }, slow)).toBeInTheDocument();
    expect(screen.getByText("Đại lý ZALOPAY")).toBeInTheDocument();
    expect(screen.getByText("Payments.Partner.ZALOPAY · partner_zalopay")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Sửa thông tin" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Tạm dừng" })).toBeDisabled();
  });

  it("suspends only with a reason and the typed partner code, sending the version on screen", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.patch(`${BASE}/8/status`, () =>
        HttpResponse.json(partnerFixture({ status: "SUSPENDED", version: 4 }))
      )
    );
    renderDetail();
    await screen.findByRole("heading", { name: "ZaloPay" }, slow);

    clickRoleButton(document.body, "Tạm dừng");
    const modal = await findModal("Tạm dừng đại lý ZaloPay?");
    expect(within(modal).getByText(/dừng có kiểm soát/)).toBeInTheDocument();
    expect(within(modal).getByText(/Dừng khẩn cấp/)).toBeInTheDocument();

    clickRoleButton(modal, "Tạm dừng");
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
    clickRoleButton(modal, "Tạm dừng");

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
      contactName: "Trần Thị B"
    });
  });

  it("shows the connection guide and credentials read-only without credential write rights", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ["view"]);
    renderDetail("connection");

    expect(
      await screen.findByText("ncc_sbx_zalopay_3f9a12bc", undefined, slow)
    ).toBeInTheDocument();
    expect(screen.getByText("#31 · Secret ••••x9Qa")).toBeInTheDocument();
    expect(screen.getByText(CONNECTION_INFO.tokenUrl!)).toBeInTheDocument();
    expect(screen.getByText(/Máy chủ đang kết nối:/)).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Cấp thông tin kết nối/ })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Dừng khẩn cấp/ })).not.toBeInTheDocument();
    expect(screen.queryByLabelText("Thao tác ncc_sbx_zalopay_3f9a12bc")).not.toBeInTheDocument();
  });

  it("never asks for credentials without the credential view permission", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderDetail("connection");

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem thông tin kết nối", undefined, slow)
    ).toBeInTheDocument();
    expect(requested("GET", "/api/pos/partners/8/credentials")).toHaveLength(0);
  });

  it("shows a new client secret once and keeps it out of storage, caches, logs and the URL", async () => {
    const consoleSpies = (["log", "info", "warn", "error", "debug"] as const).map((method) =>
      vi.spyOn(console, method)
    );
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    renderDetail("connection");
    await screen.findByText("ncc_sbx_zalopay_3f9a12bc", undefined, slow);

    clickRoleButton(document.body, "Cấp thông tin kết nối");
    const issueModal = await findModal("Cấp thông tin kết nối cho ZaloPay");
    fireEvent.change(within(issueModal).getByLabelText("Danh sách IP được phép"), {
      target: { value: "203.0.113.10\n198.51.100.0/24" }
    });
    clickRoleButton(issueModal, "Cấp thông tin kết nối");

    const secretModal = await findModal(/CHỈ HIỂN THỊ MỘT LẦN/);
    expect(requested("POST", "/api/pos/partners/8/credentials")[0].body).toEqual({
      allowedIps: ["203.0.113.10", "198.51.100.0/24"],
      note: null
    });
    expect(within(secretModal).getByText(NEW_CLIENT_ID)).toBeInTheDocument();
    // Mặc định che: secret chưa có trong DOM.
    expect(document.body.innerHTML).not.toContain(SECRET);

    clickRoleButton(secretModal, "Hiện");
    expect(within(secretModal).getByTestId("partner-secret-value")).toHaveTextContent(SECRET);
    fireEvent.click(within(secretModal).getByLabelText("Sao chép Client secret"));
    await waitFor(() => expect(writeText).toHaveBeenCalledWith(SECRET), slow);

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

  it("re-masks the revealed secret after 30 seconds", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    renderDetail("connection");
    await screen.findByText("ncc_sbx_zalopay_3f9a12bc", undefined, slow);

    fireEvent.click(screen.getByLabelText("Thao tác ncc_sbx_zalopay_3f9a12bc"));
    fireEvent.click(await screen.findByText("Thay (secret mới)", undefined, slow));
    const rotateModal = await findModal("Thay thông tin kết nối");
    expect(within(rotateModal).getByText(/Bản cũ còn dùng được thêm 24 giờ/)).toBeInTheDocument();
    clickRoleButton(rotateModal, "Thay thông tin kết nối");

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

  it("stops a partner in an emergency only after the reason and typed code", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS, ALL_CREDENTIAL_ACTIONS);
    server.use(
      http.post(`${BASE}/8/credentials/revoke-all`, () =>
        HttpResponse.json({ serverEnvironment: "SANDBOX", items: [] })
      )
    );
    renderDetail("connection");
    await screen.findByText("ncc_sbx_zalopay_3f9a12bc", undefined, slow);

    clickRoleButton(document.body, "Dừng khẩn cấp");
    const modal = await findModal("Dừng khẩn cấp đại lý ZaloPay?");
    expect(within(modal).getByText(/Thu hồi NGAY mọi thông tin kết nối/)).toBeInTheDocument();
    expect(within(modal).getByText(/Dùng “Tạm dừng” ở tab Thông tin/)).toBeInTheDocument();

    fireEvent.change(within(modal).getByLabelText("Lý do"), {
      target: { value: "Nghi lộ client secret" }
    });
    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "SAI_MA" }
    });
    clickRoleButton(modal, "Dừng khẩn cấp");
    expect(
      await within(modal).findByText("Mã xác nhận không khớp", undefined, slow)
    ).toBeInTheDocument();
    expect(requested("POST", "/api/pos/partners/8/credentials/revoke-all")).toHaveLength(0);

    fireEvent.change(within(modal).getByLabelText("Mã đại lý xác nhận"), {
      target: { value: "ZALOPAY" }
    });
    clickRoleButton(modal, "Dừng khẩn cấp");

    await waitFor(
      () => expect(requested("POST", "/api/pos/partners/8/credentials/revoke-all")).toHaveLength(1),
      slow
    );
    expect(requested("POST", "/api/pos/partners/8/credentials/revoke-all")[0].body).toEqual({
      reason: "Nghi lộ client secret"
    });
  });

  it("loads transactions for a Vietnam-time window and the activity history", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderDetail("transactions");

    expect(await screen.findByText("ZP-20261210-000123", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Đã xác nhận")).toBeInTheDocument();
    const [transactionsRequest] = requested("GET", "/api/pos/partners/8/transactions");
    const params = Object.fromEntries(transactionsRequest.url.searchParams);
    expect(params.from).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+07:00$/);
    expect(params.to).toMatch(/^\d{4}-\d{2}-\d{2}T00:00:00\+07:00$/);
    expect(params).toMatchObject({ page: "1", pageSize: "50" });

    fireEvent.click(screen.getByRole("tab", { name: "Lịch sử hoạt động" }));
    expect(
      await screen.findByText("Tạo thông tin kết nối đại lý", undefined, slow)
    ).toBeInTheDocument();
    expect(screen.getByText("Cập nhật đại lý")).toBeInTheDocument();
  });

  it("hides transactions and activity without “Chi tiết”", async () => {
    grantPermissions(["access", "list"]);
    renderDetail("transactions");

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem giao dịch của đại lý", undefined, slow)
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole("tab", { name: "Lịch sử hoạt động" }));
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
