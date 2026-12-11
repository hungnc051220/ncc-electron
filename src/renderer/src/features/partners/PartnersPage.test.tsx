import { server } from "@renderer/test/msw/server";
import type { Partner } from "@shared/types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import PartnersPage from "./PartnersPage";
import {
  ALL_PARTNER_ACTIONS,
  BASE,
  clickRoleButton,
  CONNECTION_INFO,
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

const DetailProbe = () => <div>Trang chi tiết đại lý {useParams().id}</div>;

const renderPage = () =>
  renderPartnerRoutes(
    "/partners",
    <>
      <Route path="/partners" element={<PartnersPage />} />
      <Route path="/partners/:id" element={<DetailProbe />} />
    </>
  );

let requests: RecordedRequest[];

const listResponse = (items: Partner[]) =>
  HttpResponse.json({ items, current: 1, pageSize: 20, total: items.length });

beforeEach(async () => {
  await startPartnerApi();
  requests = recordRequests();
  server.use(
    http.get(BASE, () =>
      listResponse([
        partnerFixture(),
        partnerFixture({
          id: 9,
          code: "SAMPLE_AGENT",
          name: "Sample Agent",
          status: "PENDING_INTEGRATION",
          contactName: null,
          contactEmail: null,
          contactPhone: null,
          activeCredentialCount: 0,
          lastAccessAt: null
        })
      ])
    ),
    http.get(`${BASE}/connection-info`, () => HttpResponse.json(CONNECTION_INFO))
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("PartnersPage", { timeout: 60_000 }, () => {
  it("lists partners with status, contact, API keys, last access and the server environment", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderPage();

    expect(await screen.findByText("ZaloPay", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("SAMPLE_AGENT")).toBeInTheDocument();
    expect(screen.getByText("Hoạt động")).toBeInTheDocument();
    expect(screen.getByText("Chờ tích hợp")).toBeInTheDocument();
    expect(screen.getByText("1 hiệu lực")).toBeInTheDocument();
    expect(screen.getByText("Truy cập 10:40 10/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Chưa có API Key")).toBeInTheDocument();
    expect(screen.getByText("Chưa có request")).toBeInTheDocument();
    expect(screen.getByText("0901234567 · tech@zalopay.example.vn")).toBeInTheDocument();
    expect(screen.getByText("Tổng 2 đại lý")).toBeInTheDocument();
    expect(screen.queryByText("Đã khoá kết nối")).not.toBeInTheDocument();
    expect(await screen.findByText("Sandbox (thử nghiệm)", undefined, slow)).toBeInTheDocument();
  });

  it("marks a locked partner and says why Partner API is unavailable on this server", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.get(BASE, () =>
        listResponse([
          partnerFixture({
            status: "SUSPENDED",
            statusReason: "Đối soát lệch",
            connectionLocked: true,
            connectionLockReason: "Nghi lộ Secret Key"
          })
        ])
      ),
      http.get(`${BASE}/connection-info`, () =>
        HttpResponse.json({
          ...CONNECTION_INFO,
          available: false,
          unavailableReason: "ENVIRONMENT_NOT_SET",
          baseUrl: null
        })
      )
    );
    renderPage();

    expect(await screen.findByText("Đã khoá kết nối", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Tạm dừng bán vé mới")).toBeInTheDocument();
    expect(
      await screen.findByText(
        "Máy chủ chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT): chưa cấp được API Key, đại lý chưa gọi được API.",
        undefined,
        slow
      )
    ).toBeInTheDocument();
  });

  it("sends keyword and status filters to the server", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    fireEvent.change(screen.getByLabelText("Tìm đại lý"), { target: { value: "zalo" } });

    await waitFor(
      () =>
        expect(
          requests.some(
            (request) =>
              request.url.pathname === "/api/pos/partners" &&
              request.url.searchParams.get("keyword") === "zalo" &&
              request.url.searchParams.get("current") === "1"
          )
        ).toBe(true),
      slow
    );
  });

  it("does not load anything without read permission", async () => {
    grantPermissions(["create"]);
    renderPage();

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem đại lý", undefined, slow)
    ).toBeInTheDocument();
    expect(screen.queryByText("Thêm đại lý")).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("hides create and edit without the matching permission", async () => {
    grantPermissions(["access", "list"]);
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    expect(screen.queryByText("Thêm đại lý")).not.toBeInTheDocument();
    fireEvent.click(screen.getByLabelText("Thao tác ZaloPay"));
    const menu = await waitFor(() => {
      const menus = document.querySelectorAll<HTMLElement>(
        ".ant-dropdown:not(.ant-dropdown-hidden) [role='menu']"
      );
      if (!menus.length) throw new Error("Menu thao tác chưa mở");
      return menus[menus.length - 1];
    }, slow);
    expect(within(menu).getByText("Xem chi tiết")).toBeInTheDocument();
    expect(within(menu).queryByText("Sửa thông tin")).not.toBeInTheDocument();
  });

  it("creates a partner with an uppercase code and opens its detail page", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.post(BASE, () =>
        HttpResponse.json(partnerFixture({ id: 12, code: "SAMPLE_2", name: "Sample 2" }))
      )
    );
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    clickRoleButton(document.body, "Thêm đại lý");
    const modal = await findModal("Thêm đại lý");
    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "2go" } });
    fireEvent.change(within(modal).getByLabelText("Tên đại lý"), { target: { value: "Sample 2" } });
    clickRoleButton(modal, "Thêm đại lý");
    expect(
      await within(modal).findByText("Mã đại lý phải bắt đầu bằng chữ cái (A–Z)", undefined, slow)
    ).toBeInTheDocument();

    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "sample 2" } });
    expect(within(modal).getByLabelText("Mã đại lý")).toHaveValue("SAMPLE2");
    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "sample_2" } });
    expect(within(modal).getByText("Báo cáo hiển thị: Đại lý Sample 2")).toBeInTheDocument();
    clickRoleButton(modal, "Thêm đại lý");

    expect(
      await screen.findByText("Trang chi tiết đại lý 12", undefined, slow)
    ).toBeInTheDocument();
    const create = requests.find((request) => request.method === "POST");
    expect(create?.body).toEqual({
      code: "SAMPLE_2",
      name: "Sample 2",
      contactName: null,
      contactEmail: null,
      contactPhone: null,
      note: null,
      licensedDomains: [],
      redistributionAllowed: false,
      redistributionNote: null
    });
  });

  it("sends licensed domains and requires an approval basis when redistribution is allowed", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.post(BASE, () =>
        HttpResponse.json(partnerFixture({ id: 13, code: "SAMPLE_3", name: "Sample 3" }))
      )
    );
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    clickRoleButton(document.body, "Thêm đại lý");
    const modal = await findModal("Thêm đại lý");
    expect(
      within(modal).getByText("Thông tin quản lý, không phải cơ chế xác thực")
    ).toBeInTheDocument();
    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "SAMPLE_3" } });
    fireEvent.change(within(modal).getByLabelText("Tên đại lý"), { target: { value: "Sample 3" } });
    const domains = within(modal).getByLabelText("Tên miền / ứng dụng được cấp phép");
    for (const domain of ["sample3.example.vn", "Sample 3 App", "SAMPLE3.EXAMPLE.VN"]) {
      fireEvent.change(domains, { target: { value: domain } });
      fireEvent.keyDown(domains, { key: "Enter", code: "Enter", keyCode: 13 });
    }
    const redistribution = within(modal).getByRole("switch", { name: "Cho phép phân phối lại" });
    expect(redistribution).not.toBeChecked();
    fireEvent.click(redistribution);
    const basis = await within(modal).findByLabelText(
      "Căn cứ phê duyệt phân phối lại",
      undefined,
      slow
    );
    clickRoleButton(modal, "Thêm đại lý");
    expect(
      await within(modal).findByText("Vui lòng nhập căn cứ phê duyệt", undefined, slow)
    ).toBeInTheDocument();
    expect(requests.some((request) => request.method === "POST")).toBe(false);

    fireEvent.change(basis, { target: { value: "Phụ lục hợp đồng 02/2026" } });
    clickRoleButton(modal, "Thêm đại lý");

    expect(
      await screen.findByText("Trang chi tiết đại lý 13", undefined, slow)
    ).toBeInTheDocument();
    expect(requests.find((request) => request.method === "POST")?.body).toEqual({
      code: "SAMPLE_3",
      name: "Sample 3",
      contactName: null,
      contactEmail: null,
      contactPhone: null,
      note: null,
      licensedDomains: ["sample3.example.vn", "Sample 3 App"],
      redistributionAllowed: true,
      redistributionNote: "Phụ lục hợp đồng 02/2026"
    });
  });

  it("shows a duplicate code on the code field", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    server.use(
      http.post(BASE, () =>
        HttpResponse.json(
          { statusCode: 409, code: "PARTNER_CODE_EXISTS", message: "exists" },
          { status: 409 }
        )
      )
    );
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    clickRoleButton(document.body, "Thêm đại lý");
    const modal = await findModal("Thêm đại lý");
    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "ZALOPAY" } });
    fireEvent.change(within(modal).getByLabelText("Tên đại lý"), { target: { value: "Zalo 2" } });
    clickRoleButton(modal, "Thêm đại lý");

    expect(
      await within(modal).findByText("Mã đại lý đã tồn tại.", undefined, slow)
    ).toBeInTheDocument();
  });

  it("creates with a new code after a duplicate-code error (same dialog, same button)", async () => {
    grantPermissions(ALL_PARTNER_ACTIONS);
    let posts = 0;
    server.use(
      http.post(BASE, () => {
        posts += 1;
        return posts === 1
          ? HttpResponse.json(
              { statusCode: 409, code: "PARTNER_CODE_EXISTS", message: "exists" },
              { status: 409 }
            )
          : HttpResponse.json(partnerFixture({ id: 14, code: "ZALOPAY_2", name: "Zalo 2" }), {
              status: 201
            });
      })
    );
    renderPage();
    await screen.findByText("ZaloPay", undefined, slow);

    clickRoleButton(document.body, "Thêm đại lý");
    const modal = await findModal("Thêm đại lý");
    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), { target: { value: "ZALOPAY" } });
    fireEvent.change(within(modal).getByLabelText("Tên đại lý"), { target: { value: "Zalo 2" } });
    clickRoleButton(modal, "Thêm đại lý");
    await within(modal).findByText("Mã đại lý đã tồn tại.", undefined, slow);

    fireEvent.change(within(modal).getByLabelText("Mã đại lý"), {
      target: { value: "zalopay_2" }
    });
    const submit = within(modal).getByRole("button", { name: "Thêm đại lý" });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);

    expect(
      await screen.findByText("Trang chi tiết đại lý 14", undefined, slow)
    ).toBeInTheDocument();
    expect(
      requests
        .filter((request) => request.method === "POST")
        .map((request) => (request.body as { code: string }).code)
    ).toEqual(["ZALOPAY", "ZALOPAY_2"]);
  });
});
