import { customerRolesApi } from "@renderer/api/customerRoles.api";
import { usePermissionStore } from "@renderer/store/permission.store";
import type { RolePermissionResponse } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { AxiosError, AxiosHeaders, type AxiosResponse } from "axios";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UserRolesPage from "./UserRolesPage";

vi.mock("@renderer/api/customerRoles.api", () => ({
  customerRolesApi: {
    getAll: vi.fn(),
    getRolePermissions: vi.fn(),
    updateRolePermissions: vi.fn()
  }
}));

const READ_ONLY_HINT = "Chỉ xem: cần quyền Sửa để lưu thay đổi";
const FULL_ADMIN_NOTICE =
  "Nhóm Admin toàn quyền có mọi quyền hiện tại và tương lai. Ma trận chỉ để tham khảo, không sửa hoặc lưu được.";

const mockRole = { id: 5, name: "Thu ngân" };
const mockAdminRole = { id: 1, name: "Administrator" };

/** POST /api/pos/permissions/roles: backend cũ không có `isFullAdmin`, backend #186 có. */
const rolePermissionsOf = (
  role: { id: number; name: string },
  isFullAdmin?: boolean
): RolePermissionResponse[] => [
  {
    roleId: role.id,
    roleName: role.name,
    ...(isFullAdmin === undefined ? {} : { isFullAdmin }),
    permissions: [{ permissionKey: "films", actions: { access: true, list: true } }]
  }
];

const createApiError = (status: number, data: unknown) => {
  const config = { headers: new AxiosHeaders() };
  const response = { status, statusText: "", headers: {}, config, data } as AxiosResponse;
  return new AxiosError("Request failed", AxiosError.ERR_BAD_REQUEST, config, undefined, response);
};

const renderPage = (userRolesActions: Record<string, boolean>, isFullAdmin = false) => {
  usePermissionStore.setState({
    assignments: [{ permissionKey: "user_roles", actions: userRolesActions }],
    isFullAdmin
  });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  return render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <MemoryRouter>
            <UserRolesPage />
          </MemoryRouter>
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
};

// The matrix has several hundred checkboxes: role queries over all of them are too slow in jsdom.
const checkboxesOf = (container: HTMLElement) =>
  Array.from(container.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));

/** Each render of the matrix takes up to a second in jsdom on a busy machine. */
const slow = { timeout: 10_000 };

/** The matrix of the selected role is loaded once a box of its granted "films" actions is ticked. */
const waitForRoleMatrix = (container: HTMLElement) =>
  waitFor(() => expect(checkboxesOf(container).some((box) => box.checked)).toBe(true), slow);

const saveButton = () => {
  const button = screen.getByText("Lưu thay đổi").closest("button");
  if (!button) throw new Error("Save button not found");
  return button;
};

describe("UserRolesPage save permission (user_roles.update)", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockRole] as never);
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue(rolePermissionsOf(mockRole));
    vi.mocked(customerRolesApi.updateRolePermissions).mockResolvedValue([] as never);
  });

  it("is read-only with user_roles.access only: save and checkboxes are disabled, nothing is sent", async () => {
    const { container } = renderPage({ access: true, list: true, view: true });
    await waitForRoleMatrix(container);

    expect(saveButton()).toBeDisabled();
    expect(screen.getByText(READ_ONLY_HINT)).toBeInTheDocument();
    const boxes = checkboxesOf(container);
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.filter((box) => !box.disabled)).toHaveLength(0);

    fireEvent.click(saveButton());
    expect(customerRolesApi.updateRolePermissions).not.toHaveBeenCalled();
  });

  it("saves the role matrix with user_roles.update", async () => {
    const { container } = renderPage({ access: true, list: true, view: true, update: true });
    await waitForRoleMatrix(container);

    expect(saveButton()).toBeEnabled();
    expect(screen.queryByText(READ_ONLY_HINT)).not.toBeInTheDocument();
    expect(screen.queryByText(FULL_ADMIN_NOTICE)).not.toBeInTheDocument();
    expect(checkboxesOf(container).some((box) => !box.disabled)).toBe(true);

    fireEvent.click(saveButton());

    await waitFor(() => expect(customerRolesApi.updateRolePermissions).toHaveBeenCalledTimes(1));
    const [payload] = vi.mocked(customerRolesApi.updateRolePermissions).mock.calls[0];
    expect(payload).toHaveLength(1);
    expect(payload[0].roleId).toBe(mockRole.id);
    const films = payload[0].permissions.find((item) => item.permissionKey === "films");
    expect(films?.actions).toMatchObject({ access: true, list: true, view: false });
  });
});

describe("UserRolesPage Admin toàn quyền (backend #186)", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockRole] as never);
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue(rolePermissionsOf(mockRole));
    vi.mocked(customerRolesApi.updateRolePermissions).mockResolvedValue([] as never);
  });

  it("Admin role: shows the notice, a fully granted read-only matrix, and cannot be saved", async () => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockAdminRole] as never);
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue(
      rolePermissionsOf(mockAdminRole, true)
    );
    const { container } = renderPage({ access: true, list: true, view: true, update: true });

    expect(await screen.findByText(FULL_ADMIN_NOTICE, {}, slow)).toBeInTheDocument();
    // Nhóm chỉ lưu quyền "films" nhưng ma trận hiện đủ mọi quyền, không có ô chưa tích.
    await waitFor(
      () => expect(checkboxesOf(container).every((box) => box.checked)).toBe(true),
      slow
    );
    const boxes = checkboxesOf(container);
    expect(boxes.length).toBeGreaterThan(0);
    expect(boxes.filter((box) => !box.disabled)).toHaveLength(0);
    expect(saveButton()).toBeDisabled();
    expect(screen.queryByText(READ_ONLY_HINT)).not.toBeInTheDocument();

    fireEvent.click(saveButton());
    expect(customerRolesApi.updateRolePermissions).not.toHaveBeenCalled();
  });

  it("switching to the Admin role: no save while its permissions load, then the notice", async () => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockRole, mockAdminRole] as never);
    let resolveAdminRole: (value: RolePermissionResponse[]) => void = () => undefined;
    vi.mocked(customerRolesApi.getRolePermissions).mockImplementation(({ roleIds }) =>
      roleIds[0] === mockAdminRole.id
        ? new Promise<RolePermissionResponse[]>((resolve) => {
            resolveAdminRole = resolve;
          })
        : Promise.resolve(rolePermissionsOf(mockRole))
    );
    const { container } = renderPage({ access: true, list: true, view: true, update: true });
    await waitForRoleMatrix(container);
    expect(saveButton()).toBeEnabled();

    fireEvent.click(screen.getByText(mockAdminRole.name, { selector: ".ant-menu-title-content" }));

    // Ma trận nhóm trước còn hiện khi đang tải: không được gửi nó sang nhóm Admin.
    await waitFor(() => expect(saveButton()).toBeDisabled(), slow);
    expect(screen.queryByText(FULL_ADMIN_NOTICE)).not.toBeInTheDocument();
    fireEvent.click(saveButton());
    expect(customerRolesApi.updateRolePermissions).not.toHaveBeenCalled();

    resolveAdminRole(rolePermissionsOf(mockAdminRole, true));

    expect(await screen.findByText(FULL_ADMIN_NOTICE, {}, slow)).toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("full admin user: saves another role without any user_roles assignment", async () => {
    const { container } = renderPage({}, true);
    await waitForRoleMatrix(container);

    expect(saveButton()).toBeEnabled();
    expect(screen.queryByText(READ_ONLY_HINT)).not.toBeInTheDocument();
    expect(screen.queryByText(FULL_ADMIN_NOTICE)).not.toBeInTheDocument();

    fireEvent.click(saveButton());

    await waitFor(
      () => expect(customerRolesApi.updateRolePermissions).toHaveBeenCalledTimes(1),
      slow
    );
    const [payload] = vi.mocked(customerRolesApi.updateRolePermissions).mock.calls[0];
    expect(payload[0].roleId).toBe(mockRole.id);
  });

  it("403 PERMISSION_ADMIN_PROTECTED: shows the backend message", async () => {
    const expectedMessage = "Chỉ Admin toàn quyền mới được sửa quyền của nhóm Admin toàn quyền.";
    vi.mocked(customerRolesApi.updateRolePermissions).mockRejectedValue(
      createApiError(403, {
        statusCode: 403,
        code: "PERMISSION_ADMIN_PROTECTED",
        message: expectedMessage,
        details: { roleIds: [mockRole.id] }
      })
    );
    const { container } = renderPage({ access: true, list: true, view: true, update: true });
    await waitForRoleMatrix(container);

    fireEvent.click(saveButton());

    expect(await screen.findByText(expectedMessage, {}, slow)).toBeInTheDocument();
  });
});
