import { manufacturersApi } from "@renderer/api/manufacturers.api";
import { usersApi } from "@renderer/api/users.api";
import type { CustomerRoleProps, UserProps } from "@shared/types";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import UserDialog from "./UserDialog";

vi.mock("@renderer/api/users.api", () => ({
  usersApi: { getDetail: vi.fn(), update: vi.fn(), create: vi.fn() }
}));
vi.mock("@renderer/api/manufacturers.api", () => ({ manufacturersApi: { getAll: vi.fn() } }));

const role = (id: number, name: string) => ({ id, name }) as CustomerRoleProps;
const inputRoles = [role(1, "Quản trị"), role(3, "Thu ngân"), role(7, "Kế toán")];

// Dòng danh sách khi đang lọc theo nhóm 3: `roleIds` chỉ còn nhóm đang lọc, người dùng thật có nhóm 1 và 3.
const inputFilteredRow: UserProps = {
  id: 42,
  username: "thungan01",
  email: "thungan01@example.com",
  manufacturerId: 0,
  customerFirstName: "Nguyễn",
  customerLastName: "An",
  address: "",
  mobile: "0900000000",
  roleIds: "3",
  isHidden: false,
  fullname: "Nguyễn An"
};
const mockDetail = { ...inputFilteredRow, roleIds: "1,3" };

const renderDialog = (editingUser: UserProps | null, client = newClient()) => {
  const onOpenChange = vi.fn();
  render(
    <QueryClientProvider client={client}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <UserDialog
            open
            onOpenChange={onOpenChange}
            editingUser={editingUser}
            customerRoles={inputRoles}
            isFetchingCustomerRoles={false}
          />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { onOpenChange };
};

function newClient() {
  return new QueryClient({ defaultOptions: { queries: { retry: false } } });
}

const okButton = () => screen.getByRole("button", { name: /OK/ });
const roleSelect = () =>
  screen.getByText("Nhóm người dùng").closest(".ant-form-item") as HTMLElement;
const waitForForm = () => screen.findByDisplayValue("thungan01");

// Form antd + Select nhiều lựa chọn: một ca có thể quá 5 giây mặc định khi máy tải cao (giống PartnerDetailPage).
describe("UserDialog — sửa người dùng", { timeout: 30_000 }, () => {
  beforeEach(() => {
    vi.mocked(usersApi.getDetail).mockReset();
    vi.mocked(usersApi.update).mockReset().mockResolvedValue({});
    vi.mocked(manufacturersApi.getAll).mockResolvedValue({
      data: [],
      total: 0,
      current: 1,
      pageCount: 0,
      pageSize: 20
    });
  });

  it("lấy nhóm từ chi tiết, không từ dòng danh sách đã lọc; không đổi nhóm thì không gửi roleIds", async () => {
    vi.mocked(usersApi.getDetail).mockResolvedValue(mockDetail);
    const { onOpenChange } = renderDialog(inputFilteredRow);

    await waitForForm();
    expect(within(roleSelect()).getByText("Quản trị")).toBeInTheDocument();
    expect(within(roleSelect()).getByText("Thu ngân")).toBeInTheDocument();

    fireEvent.click(okButton());

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    expect(usersApi.getDetail).toHaveBeenCalledWith(42);
    const [actualId, actualDto] = vi.mocked(usersApi.update).mock.calls[0];
    expect(actualId).toBe(42);
    expect(actualDto).not.toHaveProperty("roleIds");
    expect(actualDto).toMatchObject({ username: "thungan01", email: "thungan01@example.com" });
  });

  it("đổi nhóm thì gửi đủ danh sách nhóm mới (gồm cả nhóm không có trong bộ lọc)", async () => {
    vi.mocked(usersApi.getDetail).mockResolvedValue(mockDetail);
    const { onOpenChange } = renderDialog(inputFilteredRow);
    await waitForForm();

    fireEvent.mouseDown(within(roleSelect()).getByRole("combobox"));
    const option = await screen.findByText("Kế toán", {
      selector: ".ant-select-item-option-content"
    });
    fireEvent.click(option);
    fireEvent.click(okButton());

    await waitFor(() => expect(onOpenChange).toHaveBeenCalledWith(false));
    const [, actualDto] = vi.mocked(usersApi.update).mock.calls[0];
    expect([...(actualDto.roleIds ?? [])].sort()).toEqual([1, 3, 7]);
  });

  it("luôn tải lại chi tiết khi mở, không dùng bản cache cũ", async () => {
    const client = newClient();
    client.setQueryData(["user", 42], { ...mockDetail, roleIds: "3" });
    vi.mocked(usersApi.getDetail).mockResolvedValue(mockDetail);
    renderDialog(inputFilteredRow, client);

    await waitForForm();
    expect(usersApi.getDetail).toHaveBeenCalledTimes(1);
    expect(within(roleSelect()).getByText("Quản trị")).toBeInTheDocument();
  });

  it("chưa tải được chi tiết: không hiện form, khóa OK; Thử lại tải lại rồi mới cho sửa", async () => {
    vi.mocked(usersApi.getDetail)
      .mockRejectedValueOnce(new Error("Network Error"))
      .mockResolvedValueOnce(mockDetail);
    renderDialog(inputFilteredRow);

    const retry = await screen.findByRole("button", { name: "Thử lại" });
    expect(screen.queryByDisplayValue("thungan01")).not.toBeInTheDocument();
    expect(okButton()).toBeDisabled();

    fireEvent.click(retry);

    await waitForForm();
    expect(okButton()).toBeEnabled();
    expect(usersApi.update).not.toHaveBeenCalled();
  });

  it("chi tiết rỗng (người dùng đã bị xóa): báo không còn tồn tại, khóa OK", async () => {
    vi.mocked(usersApi.getDetail).mockResolvedValue(null as unknown as UserProps);
    renderDialog(inputFilteredRow);

    expect(await screen.findByText("Người dùng không còn tồn tại")).toBeInTheDocument();
    expect(okButton()).toBeDisabled();
  });
});

describe("UserDialog — thêm người dùng", { timeout: 30_000 }, () => {
  it("không tải chi tiết, hiện form ngay", async () => {
    vi.mocked(usersApi.getDetail).mockReset();
    vi.mocked(manufacturersApi.getAll).mockResolvedValue({
      data: [],
      total: 0,
      current: 1,
      pageCount: 0,
      pageSize: 20
    });
    renderDialog(null);

    expect(await screen.findByText("Thêm mới người dùng")).toBeInTheDocument();
    expect(screen.getByPlaceholderText("Nhập tên đăng nhập")).toBeInTheDocument();
    expect(okButton()).toBeEnabled();
    expect(usersApi.getDetail).not.toHaveBeenCalled();
  });
});
