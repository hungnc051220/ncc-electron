import { customerRolesApi } from "@renderer/api/customerRoles.api";
import { usePermissionStore } from "@renderer/store/permission.store";
import type { CustomerRoleProps } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import type { ReactNode } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import CustomerRolesPage from "./CustomerRolesPage";
import CustomerRoleDialog from "./components/CustomerRoleDialog";
import DeleteCustomerRoleDialog from "./components/DeleteCustomerRoleDialog";

vi.mock("@renderer/api/customerRoles.api", () => ({
  customerRolesApi: {
    getAll: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    delete: vi.fn()
  }
}));

const createRole = (id: number, name: string, systemName: string): CustomerRoleProps => ({
  id,
  name,
  systemName,
  active: true,
  freeShipping: false,
  taxExempt: false,
  isSystemRole: true
});

const mockAdminRole = createRole(1, "Administrator", "Admin");
const mockCashierRole = createRole(5, "Thu ngân", "Cashier");

const ADD_BUTTON_NAME = /Thêm nhóm người dùng/;

const createApiError = (status: number, code: string, message: string) => {
  const config = { headers: new AxiosHeaders() };
  const data = { statusCode: status, code, message };
  const response = { status, statusText: "", headers: {}, config, data } as AxiosResponse;
  return new AxiosError("Request failed", AxiosError.ERR_BAD_REQUEST, config, undefined, response);
};

const setPermissions = (userRolesActions: Record<string, boolean>, isFullAdmin = false) =>
  usePermissionStore.setState({
    assignments: [{ permissionKey: "user_roles", actions: userRolesActions }],
    isFullAdmin
  });

const renderWithProviders = (ui: ReactNode) => {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>{ui}</MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

// Bảng, dropdown và hộp thoại antd chậm trong jsdom khi máy bận.
const slow = { timeout: 10_000 };

const renderPage = async (userRolesActions: Record<string, boolean>, isFullAdmin = false) => {
  setPermissions(userRolesActions, isFullAdmin);
  renderWithProviders(<CustomerRolesPage />);
  await screen.findByText(mockCashierRole.name, {}, slow);
};

const getRow = (name: string) => {
  const row = screen.getByText(name).closest("tr");
  if (!row) throw new Error(`Không tìm thấy dòng ${name}`);
  return row;
};

const openRowMenu = async (name: string) => {
  fireEvent.click(within(getRow(name)).getByRole("img", { name: "more" }));
  // Popup Dropdown cũ vẫn có thể nằm trong DOM; popup vừa mở luôn gắn cuối body.
  return waitFor(() => {
    const menus = document.querySelectorAll<HTMLElement>(
      ".ant-dropdown:not(.ant-dropdown-hidden) [role='menu']"
    );
    if (!menus.length) throw new Error("Menu thao tác chưa mở");
    return menus[menus.length - 1];
  }, slow);
};

const findModal = async (title: string) => {
  const titles = await screen.findAllByText(title, { selector: ".ant-modal-title" }, slow);
  const modal = titles[titles.length - 1].closest<HTMLElement>(".ant-modal");
  if (!modal) throw new Error(`Không tìm thấy hộp thoại ${title}`);
  return modal;
};

// getByRole trên hộp thoại antd chậm trong jsdom: tìm theo chữ của nút.
const okButtonOf = (modal: HTMLElement) => {
  const button = within(modal).getByText("OK").closest("button");
  if (!button) throw new Error("Không tìm thấy nút OK");
  return button;
};

// Backend #189: POST/PATCH/DELETE /api/pos/customer-role cần user_roles.update hoặc Admin toàn quyền.
describe("CustomerRolesPage writes (user_roles.update)", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockAdminRole, mockCashierRole]);
  });

  it("without user_roles.update: no Add, Edit or Delete", async () => {
    await renderPage({ access: true, list: true, view: true });

    expect(screen.queryByRole("button", { name: ADD_BUTTON_NAME })).not.toBeInTheDocument();
    expect(screen.queryAllByRole("img", { name: "more" })).toHaveLength(0);
  });

  it.each([
    ["user_roles.update", { access: true, update: true }, false],
    ["Admin toàn quyền", {}, true]
  ])("with %s: Add, Edit and Delete are available", async (_label, actions, isFullAdmin) => {
    await renderPage(actions, isFullAdmin);

    expect(screen.getByRole("button", { name: ADD_BUTTON_NAME })).toBeEnabled();
    const menu = await openRowMenu(mockCashierRole.name);
    expect(within(menu).getByText("Cập nhật")).toBeInTheDocument();
    expect(within(menu).getByText("Xóa")).toBeInTheDocument();
  });

  it("403 STAFF_PERMISSION_DENIED on create: shows the backend message", async () => {
    const mockMessage = "Bạn không có quyền phân quyền người dùng (user_roles.update).";
    vi.mocked(customerRolesApi.create).mockRejectedValue(
      createApiError(403, "STAFF_PERMISSION_DENIED", mockMessage)
    );
    await renderPage({ access: true, update: true });

    fireEvent.click(screen.getByRole("button", { name: ADD_BUTTON_NAME }));
    const modal = await findModal("Thêm nhóm người dùng");
    fireEvent.change(within(modal).getByLabelText("Tên nhóm người dùng"), {
      target: { value: "Kế toán" }
    });
    fireEvent.change(within(modal).getByLabelText("Tên hệ thống"), {
      target: { value: "Accountant" }
    });
    fireEvent.click(okButtonOf(modal));

    expect(await screen.findByText(mockMessage, {}, slow)).toBeInTheDocument();
    expect(customerRolesApi.create).toHaveBeenCalledTimes(1);
  });

  it("403 ROLE_ADMIN_PROTECTED on update: shows the backend message, the dialog stays open", async () => {
    const mockMessage = "Chỉ Admin toàn quyền mới được sửa nhóm Admin toàn quyền.";
    vi.mocked(customerRolesApi.update).mockRejectedValue(
      createApiError(403, "ROLE_ADMIN_PROTECTED", mockMessage)
    );
    await renderPage({ access: true, update: true });

    fireEvent.click(within(await openRowMenu(mockAdminRole.name)).getByText("Cập nhật"));
    const modal = await findModal("Cập nhật nhóm người dùng");
    fireEvent.click(okButtonOf(modal));

    expect(await screen.findByText(mockMessage, {}, slow)).toBeInTheDocument();
    expect(customerRolesApi.update).toHaveBeenCalledWith(mockAdminRole.id, {
      name: mockAdminRole.name,
      systemName: mockAdminRole.systemName,
      active: true
    });
    expect(modal).toBeInTheDocument();
  });

  it("409 FULL_ADMIN_LAST_ACTIVE on delete: shows the backend message", async () => {
    const mockMessage =
      "Không được thu hồi, khóa hoặc xóa Admin toàn quyền cuối cùng còn hoạt động.";
    vi.mocked(customerRolesApi.delete).mockRejectedValue(
      createApiError(409, "FULL_ADMIN_LAST_ACTIVE", mockMessage)
    );
    await renderPage({ access: true, update: true });

    fireEvent.click(within(await openRowMenu(mockAdminRole.name)).getByText("Xóa"));
    const modal = await findModal("Xác nhận xóa nhóm người dùng");
    fireEvent.click(okButtonOf(modal));

    expect(await screen.findByText(mockMessage, {}, slow)).toBeInTheDocument();
    // React Query truyền thêm context của mutation làm tham số thứ hai.
    expect(vi.mocked(customerRolesApi.delete).mock.calls[0][0]).toBe(mockAdminRole.id);
  });

  it("dialogs send nothing without user_roles.update", async () => {
    setPermissions({ access: true, list: true, view: true });
    renderWithProviders(
      <>
        <CustomerRoleDialog open onOpenChange={vi.fn()} editingCustomerRole={mockCashierRole} />
        <DeleteCustomerRoleDialog
          open
          onOpenChange={vi.fn()}
          id={mockCashierRole.id}
          name={mockCashierRole.name}
        />
      </>
    );

    const editModal = await findModal("Cập nhật nhóm người dùng");
    const deleteModal = await findModal("Xác nhận xóa nhóm người dùng");
    expect(okButtonOf(editModal)).toBeDisabled();
    expect(okButtonOf(deleteModal)).toBeDisabled();

    fireEvent.click(okButtonOf(editModal));
    fireEvent.click(okButtonOf(deleteModal));
    // Enter trong ô nhập vẫn submit form dù nút OK bị vô hiệu.
    const editForm = editModal.querySelector("form");
    if (!editForm) throw new Error("Không tìm thấy form cập nhật nhóm người dùng");
    fireEvent.submit(editForm);
    await new Promise((resolve) => setTimeout(resolve, 100));

    expect(customerRolesApi.update).not.toHaveBeenCalled();
    expect(customerRolesApi.delete).not.toHaveBeenCalled();
  });
});
