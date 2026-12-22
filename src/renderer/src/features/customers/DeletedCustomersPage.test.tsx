import { server } from "@renderer/test/msw/server";
import type { DeletedCustomer } from "@shared/types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import DeletedCustomersPage from "./DeletedCustomersPage";
import {
  BASE,
  customerDetail,
  findModal,
  grant,
  page,
  recordRequests,
  renderCustomerRoutes,
  Route,
  slow,
  startCustomerApi,
  type RecordedRequest
} from "./customerTestUtils";

vi.mock("@renderer/socket/socket", () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));

const deleted = (overrides: Partial<DeletedCustomer> = {}): DeletedCustomer => ({
  deletionId: 41,
  customerId: 201,
  fullName: "Phạm Văn Khôi",
  cardCode: "2200555001",
  oldPhone: "0912555001",
  oldEmail: "khoi@example.com",
  oldUsername: "khoi@example.com",
  reason: "Khách yêu cầu xóa",
  warnings: [{ code: "POINTS", message: "Khách còn 1.200 điểm trên CRM" }],
  deletedAt: "2026-12-22T03:00:00.000Z",
  deletedByName: "quanly01",
  restoredAt: null,
  restoredByName: null,
  restoreReason: null,
  restorable: true,
  ...overrides
});

const renderPage = () =>
  renderCustomerRoutes(
    "/customers/deleted",
    <Route path="/customers/deleted" element={<DeletedCustomersPage />} />
  );

let requests: RecordedRequest[];
const listQueries = () =>
  requests
    .filter(({ url }) => url.pathname === "/api/pos/customers/deleted")
    .map(({ url }) => Object.fromEntries(url.searchParams));
const restorePosts = () =>
  requests.filter(
    ({ method, url }) => method === "POST" && url.pathname === "/api/pos/customers/201/restore"
  );

beforeEach(async () => {
  await startCustomerApi();
  requests = recordRequests();
  server.use(
    http.get(`${BASE}/deleted`, () =>
      HttpResponse.json(
        page([
          deleted(),
          deleted({
            deletionId: 40,
            customerId: 202,
            fullName: "Lê Đã Khôi Phục",
            restoredAt: "2026-12-22T04:00:00.000Z",
            restoredByName: "quanly02",
            restorable: false
          })
        ])
      )
    )
  );
});

describe("Khách hàng đã xóa", { timeout: 60_000 }, () => {
  it("lists deletions with their contacts, reason and warnings; restore only for a still deleted one", async () => {
    grant({ customer_delete: ["access", "list", "update"] });
    renderPage();

    expect(await screen.findByText("Phạm Văn Khôi", undefined, slow)).toBeInTheDocument();
    expect(screen.getAllByText("0912555001").length).toBeGreaterThan(0);
    expect(
      screen.getAllByText("Khách còn 1.200 điểm trên CRM", { selector: "li" }).length
    ).toBeGreaterThan(0);
    expect(screen.getAllByText("Đã khôi phục").length).toBeGreaterThan(0);
    expect(screen.getByLabelText("Khôi phục Phạm Văn Khôi")).toBeInTheDocument();
    expect(screen.queryByLabelText("Khôi phục Lê Đã Khôi Phục")).not.toBeInTheDocument();
    expect(listQueries()[0]).toMatchObject({ status: "DELETED" });
  });

  it("has no restore button without the restore permission, and nothing without the list permission", async () => {
    grant({ customer_delete: ["access", "list"] });
    const { unmount } = renderPage();
    await screen.findByText("Phạm Văn Khôi", undefined, slow);
    expect(screen.queryByLabelText("Khôi phục Phạm Văn Khôi")).not.toBeInTheDocument();
    unmount();

    grant({ customer_delete: ["access", "delete"] });
    renderPage();
    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem khách hàng đã xóa", undefined, slow)
    ).toBeInTheDocument();
  });

  it("shows what another account already holds and does not restore", async () => {
    grant({ customer_delete: ["access", "list", "update"] });
    server.use(
      http.get(`${BASE}/201/restore-check`, () =>
        HttpResponse.json({
          ...deleted(),
          canRestore: false,
          conflicts: [
            {
              field: "phone",
              customerId: 77,
              message: "Số điện thoại 0912555001 đã được khách #77 đăng ký"
            }
          ]
        })
      )
    );
    renderPage();
    fireEvent.click(await screen.findByLabelText("Khôi phục Phạm Văn Khôi", undefined, slow));

    const modal = await findModal("Khôi phục khách hàng");
    expect(
      await within(modal).findByText(
        "Số điện thoại 0912555001 đã được khách #77 đăng ký",
        undefined,
        slow
      )
    ).toBeInTheDocument();
    expect(within(modal).queryByRole("button", { name: "Khôi phục" })).not.toBeInTheDocument();
    expect(restorePosts()).toHaveLength(0);
  });

  it("restores with a reason and the deletion that was checked", async () => {
    grant({ customer_delete: ["access", "list", "update"] });
    server.use(
      http.get(`${BASE}/201/restore-check`, () =>
        HttpResponse.json({ ...deleted(), canRestore: true, conflicts: [] })
      ),
      http.post(`${BASE}/201/restore`, () => HttpResponse.json(customerDetail({ id: 201 })))
    );
    renderPage();
    fireEvent.click(await screen.findByLabelText("Khôi phục Phạm Văn Khôi", undefined, slow));

    const modal = await findModal("Khôi phục khách hàng");
    expect(
      await within(modal).findByText(/khách đăng nhập lại bằng mật khẩu cũ/, undefined, slow)
    ).toBeInTheDocument();
    const submit = within(modal).getByRole("button", { name: "Khôi phục" });
    expect(submit).toBeDisabled();
    fireEvent.change(within(modal).getByLabelText(/Lý do khôi phục/), {
      target: { value: "  Xóa nhầm khách  " }
    });
    fireEvent.click(submit);

    expect(
      await screen.findByText("Đã khôi phục khách hàng Phạm Văn Khôi", undefined, slow)
    ).toBeInTheDocument();
    await waitFor(() =>
      expect(restorePosts().map(({ body }) => body)).toEqual([
        { deletionId: 41, reason: "Xóa nhầm khách" }
      ])
    );
  });

  it("filters by status and keyword on the server", async () => {
    grant({ customer_delete: ["access", "list"] });
    renderPage();
    await screen.findByText("Phạm Văn Khôi", undefined, slow);

    fireEvent.change(screen.getByLabelText("Tìm khách hàng đã xóa"), {
      target: { value: "0912555" }
    });
    await waitFor(
      () => expect(listQueries().at(-1)).toMatchObject({ keyword: "0912555", status: "DELETED" }),
      slow
    );
  });
});
