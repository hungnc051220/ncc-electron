import { customerRolesApi } from "@renderer/api/customerRoles.api";
import { usePermissionStore } from "@renderer/store/permission.store";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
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

const mockRole = { id: 5, name: "Thu ngân" };

const renderPage = (userRolesActions: Record<string, boolean>) => {
  usePermissionStore.setState({
    assignments: [{ permissionKey: "user_roles", actions: userRolesActions }]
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

/** The matrix of the selected role is loaded once a box of its granted "films" actions is ticked. */
const waitForRoleMatrix = (container: HTMLElement) =>
  waitFor(() => expect(checkboxesOf(container).some((box) => box.checked)).toBe(true));

const saveButton = () => screen.getByRole("button", { name: "Lưu thay đổi" });

describe("UserRolesPage save permission (user_roles.update)", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([mockRole] as never);
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue([
      {
        roleId: mockRole.id,
        roleName: mockRole.name,
        permissions: [{ permissionKey: "films", actions: { access: true, list: true } }]
      }
    ] as never);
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
