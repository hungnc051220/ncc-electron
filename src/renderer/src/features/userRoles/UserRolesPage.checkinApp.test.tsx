import { customerRolesApi } from "@renderer/api/customerRoles.api";
import { usePermissionStore } from "@renderer/store/permission.store";
import type { PermissionAssignment, RolePermissionResponse } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, waitFor } from "@testing-library/react";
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

const ROLE = { id: 5, name: "Soát vé" };
const GROUP_ROW = "group:Ứng dụng Check-in";
const SCHEDULE_ROW = "checkin_app_schedule";
const CHECKIN_ROW = "checkin_app_checkin";
/** Cột: Chọn tất, rồi Truy cập, Xem DS, Chi tiết… (mọi action đều có trong ma trận). */
const SELECT_ALL = 0;
const ACCESS = 1;
const slow = { timeout: 10_000 };

const roleWith = (permissions: PermissionAssignment[]): RolePermissionResponse[] => [
  { roleId: ROLE.id, roleName: ROLE.name, permissions }
];

const renderPage = () => {
  usePermissionStore.setState({
    assignments: [{ permissionKey: "user_roles", actions: { access: true, update: true } }],
    isFullAdmin: false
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

const rowOf = (container: HTMLElement, key: string) => {
  const row = container.querySelector<HTMLTableRowElement>(`tr[data-row-key="${key}"]`);
  if (!row) throw new Error(`Row ${key} not found`);
  return row;
};
const boxesOf = (row: HTMLElement) =>
  Array.from(row.querySelectorAll<HTMLInputElement>('input[type="checkbox"]'));
const isIndeterminate = (box: HTMLInputElement) =>
  box.closest(".ant-checkbox")?.classList.contains("ant-checkbox-indeterminate") === true;
const saveButton = (container: HTMLElement) => {
  const button = Array.from(container.querySelectorAll("button")).find((item) =>
    item.textContent?.includes("Lưu thay đổi")
  );
  if (!button) throw new Error("Save button not found");
  return button;
};
/** Ma trận của nhóm đã tải khi ô quyền "films" đã lưu được tích. */
const waitForMatrix = (container: HTMLElement) =>
  waitFor(() => expect(boxesOf(rowOf(container, "films"))[ACCESS].checked).toBe(true), slow);

const savedPermissions = async () => {
  await waitFor(
    () => expect(customerRolesApi.updateRolePermissions).toHaveBeenCalledTimes(1),
    slow
  );
  const [payload] = vi.mocked(customerRolesApi.updateRolePermissions).mock.calls[0];
  return payload[0].permissions;
};

describe("Phân nhóm quyền người dùng – nhóm Ứng dụng Check-in", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(customerRolesApi.getAll).mockResolvedValue([ROLE] as never);
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue(
      roleWith([{ permissionKey: "films", actions: { access: true, list: true } }])
    );
    vi.mocked(customerRolesApi.updateRolePermissions).mockResolvedValue([] as never);
  });

  it("hiển thị nhóm cha với đúng hai dòng con, chỉ ô Truy cập dùng được", async () => {
    const { container } = renderPage();
    await waitForMatrix(container);

    const group = rowOf(container, GROUP_ROW);
    expect(group.textContent).toContain("Ứng dụng Check-in");
    const children = Array.from(
      container.querySelectorAll<HTMLTableRowElement>("tr[data-row-key]")
    ).filter((row) => [SCHEDULE_ROW, CHECKIN_ROW].includes(row.dataset.rowKey ?? ""));
    expect(children.map((row) => row.textContent)).toEqual([
      expect.stringContaining("Lịch chiếu"),
      expect.stringContaining("Check-in")
    ]);
    for (const row of children) {
      const boxes = boxesOf(row);
      expect(boxes[SELECT_ALL].disabled).toBe(false);
      expect(boxes[ACCESS].disabled).toBe(false);
      expect(boxes.slice(ACCESS + 1).every((box) => box.disabled)).toBe(true);
    }
  });

  it("ô nhóm cha bật cả hai quyền; bỏ một quyền thì nhóm cha ở trạng thái indeterminate", async () => {
    const { container } = renderPage();
    await waitForMatrix(container);

    fireEvent.click(boxesOf(rowOf(container, GROUP_ROW))[SELECT_ALL]);
    await waitFor(() => expect(boxesOf(rowOf(container, SCHEDULE_ROW))[ACCESS].checked).toBe(true));
    expect(boxesOf(rowOf(container, CHECKIN_ROW))[ACCESS].checked).toBe(true);
    expect(boxesOf(rowOf(container, GROUP_ROW))[SELECT_ALL].checked).toBe(true);

    fireEvent.click(boxesOf(rowOf(container, CHECKIN_ROW))[ACCESS]);
    await waitFor(() => expect(boxesOf(rowOf(container, CHECKIN_ROW))[ACCESS].checked).toBe(false));
    const groupBoxes = boxesOf(rowOf(container, GROUP_ROW));
    expect(groupBoxes[SELECT_ALL].checked).toBe(false);
    // Cơ chế hiện có của mọi nhóm: trạng thái chọn một phần hiện ở ô action (Truy cập) của nhóm cha.
    expect(groupBoxes[ACCESS].checked).toBe(false);
    expect(isIndeterminate(groupBoxes[ACCESS])).toBe(true);

    fireEvent.click(groupBoxes[ACCESS]);
    await waitFor(() => expect(boxesOf(rowOf(container, CHECKIN_ROW))[ACCESS].checked).toBe(true));
    expect(boxesOf(rowOf(container, SCHEDULE_ROW))[ACCESS].checked).toBe(true);
  });

  it("lưu: gửi hai quyền chỉ với action access, giữ nguyên quyền cũ của nhóm", async () => {
    const { container } = renderPage();
    await waitForMatrix(container);

    fireEvent.click(boxesOf(rowOf(container, SCHEDULE_ROW))[ACCESS]);
    await waitFor(() => expect(boxesOf(rowOf(container, SCHEDULE_ROW))[ACCESS].checked).toBe(true));
    fireEvent.click(saveButton(container));

    const permissions = await savedPermissions();
    expect(permissions.find((item) => item.permissionKey === SCHEDULE_ROW)?.actions).toEqual({
      access: true
    });
    expect(permissions.find((item) => item.permissionKey === CHECKIN_ROW)?.actions).toEqual({
      access: false
    });
    expect(permissions.find((item) => item.permissionKey === "films")?.actions).toMatchObject({
      access: true,
      list: true
    });
  });

  it("tải lại: quyền đã lưu hiện đúng trên ô con và nhóm cha", async () => {
    vi.mocked(customerRolesApi.getRolePermissions).mockResolvedValue(
      roleWith([
        { permissionKey: "films", actions: { access: true, list: true } },
        { permissionKey: CHECKIN_ROW, actions: { access: true } }
      ])
    );
    const { container } = renderPage();
    await waitForMatrix(container);

    await waitFor(() => expect(boxesOf(rowOf(container, CHECKIN_ROW))[ACCESS].checked).toBe(true));
    expect(boxesOf(rowOf(container, SCHEDULE_ROW))[ACCESS].checked).toBe(false);
    expect(isIndeterminate(boxesOf(rowOf(container, GROUP_ROW))[ACCESS])).toBe(true);
  });
});
