import { server } from "@renderer/test/msw/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomersPage from "./CustomersPage";
import {
  BASE,
  customerDetail,
  findModal,
  grant,
  listItem,
  openRowMenu,
  page,
  recordRequests,
  renderCustomerRoutes,
  Route,
  slow,
  startCustomerApi,
  type RecordedRequest
} from "./customerTestUtils";
import { passwordStrength } from "./customer.utils";

vi.mock("@renderer/socket/socket", () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));

const ACTIONS: Parameters<typeof grant>[0] = {
  customers: ["access", "list", "view"],
  customer_delete: ["access", "delete"],
  customer_password: ["access", "update"]
};

const renderPage = () =>
  renderCustomerRoutes("/customers", <Route path="/customers" element={<CustomersPage />} />);

let requests: RecordedRequest[];
const posts = (path: string) =>
  requests.filter(
    ({ method, url }) => method === "POST" && url.pathname === `/api/pos/customers${path}`
  );
const checkCount = () =>
  requests.filter(({ url }) => url.pathname === "/api/pos/customers/101/delete-check").length;

const deleteCheck = (overrides: object = {}) => ({
  customerId: 101,
  fullName: "Nguyễn Văn An",
  cardCode: "9000000000001",
  revision: "rev-check",
  warnings: [],
  checkedAt: "2026-12-22T03:00:00.000Z",
  ...overrides
});

const openAction = async (label: string) => {
  renderPage();
  await screen.findByText("Nguyễn Văn An", undefined, slow);
  const menu = await openRowMenu("Nguyễn Văn An");
  fireEvent.click(within(menu).getByText(label));
};

beforeEach(async () => {
  await startCustomerApi();
  requests = recordRequests();
  server.use(
    http.get(BASE, () => HttpResponse.json(page([listItem()]))),
    http.get(`${BASE}/101`, () => HttpResponse.json(customerDetail({ revision: "rev-detail" })))
  );
});

describe("Xóa khách hàng và Đặt lại mật khẩu", { timeout: 60_000 }, () => {
  it("puts Đặt lại mật khẩu, then Xóa khách hàng in red at the end of the menu, only with each permission", async () => {
    grant(ACTIONS);
    const { unmount } = renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    let menu = await openRowMenu("Nguyễn Văn An");
    const labels = within(menu)
      .getAllByRole("menuitem")
      .map((item) => item.textContent);
    expect(labels).toEqual(["Xem chi tiết", "Đặt lại mật khẩu", "Xóa khách hàng"]);
    expect(within(menu).getByText("Xóa khách hàng").closest("li")).toHaveClass(
      "ant-dropdown-menu-item-danger"
    );
    unmount();

    // Independent: one without the other; the password needs the detail too
    grant({
      customers: ["access", "list"],
      customer_password: ["access", "update"],
      customer_delete: ["access", "delete"]
    });
    renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    menu = await openRowMenu("Nguyễn Văn An");
    expect(within(menu).queryByText("Đặt lại mật khẩu")).not.toBeInTheDocument();
    expect(within(menu).getByText("Xóa khách hàng")).toBeInTheDocument();
  });

  describe("Xóa khách hàng", () => {
    it("shows what still ties the customer as warnings, and deletes anyway once a reason is typed", async () => {
      grant(ACTIONS);
      server.use(
        http.get(`${BASE}/101/delete-check`, () =>
          HttpResponse.json(
            deleteCheck({
              warnings: [
                { code: "REFUND_PENDING", message: "Khách có 1 đơn đã hủy đang chờ hoàn tiền" },
                { code: "POINTS", message: "Khách còn 1.200 điểm trên CRM" }
              ]
            })
          )
        ),
        http.post(`${BASE}/101/delete`, () =>
          HttpResponse.json({ id: 101, deletedAt: "2026-12-22T03:01:00.000Z", warnings: [] })
        )
      );
      await openAction("Xóa khách hàng");

      const modal = await findModal("Xóa khách hàng");
      const warnings = await within(modal).findByTestId(
        "customer-delete-warnings",
        undefined,
        slow
      );
      expect(
        within(warnings).getByText("Khách có 1 đơn đã hủy đang chờ hoàn tiền")
      ).toBeInTheDocument();
      expect(within(warnings).getByText("Khách còn 1.200 điểm trên CRM")).toBeInTheDocument();
      const submit = within(modal).getByRole("button", { name: "Xóa khách hàng" });
      expect(submit).toBeDisabled();
      fireEvent.change(within(modal).getByLabelText(/Lý do xóa/), {
        target: { value: "Khách yêu cầu dù còn điểm" }
      });
      expect(submit).toBeEnabled();
      fireEvent.click(submit);

      expect(
        await screen.findByText("Đã xóa khách hàng Nguyễn Văn An", undefined, slow)
      ).toBeInTheDocument();
      expect(posts("/101/delete").map(({ body }) => body)).toEqual([
        { reason: "Khách yêu cầu dù còn điểm", revision: "rev-check" }
      ]);
    });

    it("shows who and what is affected, needs a reason, and sends the revision of the check", async () => {
      grant(ACTIONS);
      server.use(
        http.get(`${BASE}/101/delete-check`, () => HttpResponse.json(deleteCheck())),
        http.post(`${BASE}/101/delete`, () =>
          HttpResponse.json({ id: 101, deletedAt: "2026-12-22T03:01:00.000Z", warnings: [] })
        )
      );
      await openAction("Xóa khách hàng");

      const modal = await findModal("Xóa khách hàng");
      expect(within(modal).getByText(/0912000001 · an@example.com/)).toBeInTheDocument();
      expect(
        await within(modal).findByText(
          /Email, số điện thoại và tên đăng nhập được giải phóng/,
          undefined,
          slow
        )
      ).toBeInTheDocument();
      expect(within(modal).queryByTestId("customer-delete-warnings")).not.toBeInTheDocument();
      const submit = within(modal).getByRole("button", { name: "Xóa khách hàng" });
      expect(submit).toBeDisabled();
      fireEvent.change(within(modal).getByLabelText(/Lý do xóa/), {
        target: { value: "  Khách yêu cầu xóa  " }
      });
      expect(submit).toBeEnabled();
      fireEvent.click(submit);

      expect(
        await screen.findByText("Đã xóa khách hàng Nguyễn Văn An", undefined, slow)
      ).toBeInTheDocument();
      expect(posts("/101/delete").map(({ body }) => body)).toEqual([
        { reason: "Khách yêu cầu xóa", revision: "rev-check" }
      ]);
    });

    it("cannot delete before the check answered, and offers to check again when it failed", async () => {
      grant(ACTIONS);
      server.use(
        http.get(`${BASE}/101/delete-check`, () =>
          HttpResponse.json(
            {
              code: "CUSTOMER_ACTION_NOT_READY",
              message:
                "Chức năng này chưa được cài đặt trên máy chủ. Vui lòng báo bộ phận kỹ thuật."
            },
            { status: 409 }
          )
        )
      );
      await openAction("Xóa khách hàng");

      const modal = await findModal("Xóa khách hàng");
      expect(
        await within(modal).findByText(/chưa được cài đặt trên máy chủ/, undefined, slow)
      ).toBeInTheDocument();
      expect(within(modal).getByRole("button", { name: "Xóa khách hàng" })).toBeDisabled();
      const before = checkCount();
      fireEvent.click(within(modal).getByRole("button", { name: "Kiểm tra lại" }));
      await waitFor(() => expect(checkCount()).toBe(before + 1), slow);
      expect(posts("/101/delete")).toHaveLength(0);
    });
  });

  describe("Đặt lại mật khẩu", () => {
    const fill = (modal: HTMLElement, label: RegExp, value: string) => {
      const input = within(modal).getByLabelText(label);
      fireEvent.change(input, { target: { value } });
      fireEvent.blur(input);
      return input;
    };

    it("checks length and confirmation as staff type, shows strength, and shows or hides the password", async () => {
      grant(ACTIONS);
      await openAction("Đặt lại mật khẩu");
      const modal = await findModal("Đặt lại mật khẩu");
      const submit = within(modal).getByRole("button", { name: "Đặt lại mật khẩu" });

      const password = fill(modal, /Mật khẩu mới/, "12345");
      expect(within(modal).getByText("Mật khẩu phải có ít nhất 6 ký tự.")).toBeInTheDocument();
      expect(within(modal).getByTestId("password-strength")).toHaveTextContent("Yếu");
      fill(modal, /Mật khẩu mới/, "MatKhau@2027");
      expect(within(modal).getByTestId("password-strength")).toHaveTextContent("Mạnh");
      fill(modal, /Xác nhận mật khẩu/, "MatKhau@2028");
      expect(within(modal).getByText("Mật khẩu xác nhận không khớp.")).toBeInTheDocument();
      fill(modal, /Xác nhận mật khẩu/, "MatKhau@2027");
      expect(submit).toBeDisabled(); // the reason is missing
      fill(modal, /^Lý do/, "Khách quên mật khẩu");
      await waitFor(() => expect(submit).toBeEnabled(), slow);

      expect(password).toHaveAttribute("type", "password");
      fireEvent.click(within(password.closest(".ant-input-affix-wrapper")!).getByRole("img"));
      expect(password).toHaveAttribute("type", "text");
    });

    it("sends the new password with the revision of the detail, never keeps it, and says it is done", async () => {
      grant(ACTIONS);
      server.use(
        http.post(`${BASE}/101/password`, () =>
          HttpResponse.json(customerDetail({ revision: "rev-after" }))
        )
      );
      await openAction("Đặt lại mật khẩu");
      const modal = await findModal("Đặt lại mật khẩu");
      await waitFor(
        () =>
          expect(requests.some(({ url }) => url.pathname === "/api/pos/customers/101")).toBe(true),
        slow
      );

      fill(modal, /Mật khẩu mới/, "MatKhau@2027");
      fill(modal, /Xác nhận mật khẩu/, "MatKhau@2027");
      fill(modal, /^Lý do/, "  Khách quên mật khẩu  ");
      const submit = within(modal).getByRole("button", { name: "Đặt lại mật khẩu" });
      await waitFor(() => expect(submit).toBeEnabled(), slow);
      fireEvent.click(submit);

      expect(
        await screen.findByText("Đã đặt lại mật khẩu cho Nguyễn Văn An", undefined, slow)
      ).toBeInTheDocument();
      expect(posts("/101/password").map(({ body }) => body)).toEqual([
        {
          password: "MatKhau@2027",
          confirmPassword: "MatKhau@2027",
          reason: "Khách quên mật khẩu",
          revision: "rev-detail"
        }
      ]);
      await waitFor(
        () => expect(screen.queryByLabelText(/Mật khẩu mới/)).not.toBeInTheDocument(),
        slow
      );
    });

    it("shows a refusal of the server under its field", async () => {
      grant(ACTIONS);
      server.use(
        http.post(`${BASE}/101/password`, () =>
          HttpResponse.json(
            {
              code: "CUSTOMER_INVALID",
              message: "Mật khẩu tối đa 128 ký tự.",
              details: { field: "password" }
            },
            { status: 422 }
          )
        )
      );
      await openAction("Đặt lại mật khẩu");
      const modal = await findModal("Đặt lại mật khẩu");
      await waitFor(
        () =>
          expect(requests.some(({ url }) => url.pathname === "/api/pos/customers/101")).toBe(true),
        slow
      );
      fill(modal, /Mật khẩu mới/, "MatKhau@2027");
      fill(modal, /Xác nhận mật khẩu/, "MatKhau@2027");
      fill(modal, /^Lý do/, "Khách quên");
      fireEvent.click(within(modal).getByRole("button", { name: "Đặt lại mật khẩu" }));

      expect(
        await within(modal).findByText("Mật khẩu tối đa 128 ký tự.", undefined, slow)
      ).toBeInTheDocument();
    });
  });

  it("rates password strength as a hint only", () => {
    expect(passwordStrength("123456")).toBe("weak");
    expect(passwordStrength("matkhau12")).toBe("medium");
    expect(passwordStrength("MatKhau2027")).toBe("strong");
  });
});
