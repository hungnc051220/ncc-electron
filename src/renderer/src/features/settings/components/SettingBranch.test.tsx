import {
  DEFAULT_BRANCH_SETTINGS,
  useSettingBranchStore
} from "@renderer/store/settingBranch.store";
import { usePermissionStore } from "@renderer/store/permission.store";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { beforeEach, describe, expect, it } from "vitest";
import SettingBranch from "./SettingBranch";

const renderSettingBranch = (canUpdate = true) => {
  usePermissionStore.setState({
    assignments: [
      { permissionKey: "settings_branch", actions: { access: true, update: canUpdate } }
    ]
  });

  return render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <SettingBranch />
      </App>
    </ConfigProvider>
  );
};

const nameInput = () => screen.getByLabelText("Tên chi nhánh") as HTMLInputElement;
const addressInput = () => screen.getByLabelText("Địa chỉ") as HTMLTextAreaElement;
const saveButton = () => screen.getByRole("button", { name: "Lưu cấu hình" });
const cancelButton = () => screen.getByRole("button", { name: "Hủy thay đổi" });

describe("SettingBranch", () => {
  beforeEach(() => {
    useSettingBranchStore.setState({
      cinemaName: "RẠP CHI NHÁNH A",
      address: "1 Tràng Tiền, Hà Nội"
    });
  });

  it("hiển thị giá trị đang lưu và khóa nút khi chưa thay đổi", () => {
    renderSettingBranch();

    expect(nameInput()).toHaveValue("RẠP CHI NHÁNH A");
    expect(addressInput()).toHaveValue("1 Tràng Tiền, Hà Nội");
    expect(saveButton()).toBeDisabled();
    expect(cancelButton()).toBeDisabled();
  });

  it("lưu giá trị đã trim vào store", async () => {
    renderSettingBranch();

    fireEvent.change(nameInput(), { target: { value: "  RẠP CHI NHÁNH B  " } });
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    await waitFor(() =>
      expect(useSettingBranchStore.getState().cinemaName).toBe("RẠP CHI NHÁNH B")
    );
    expect(useSettingBranchStore.getState().address).toBe("1 Tràng Tiền, Hà Nội");
    expect(await screen.findByText("Cấu hình chi nhánh thành công")).toBeInTheDocument();
    await waitFor(() => expect(saveButton()).toBeDisabled());
  });

  it("hủy thay đổi trả form về giá trị đang lưu", async () => {
    renderSettingBranch();

    fireEvent.change(addressInput(), { target: { value: "Địa chỉ mới" } });
    await waitFor(() => expect(cancelButton()).toBeEnabled());
    fireEvent.click(cancelButton());

    await waitFor(() => expect(addressInput()).toHaveValue("1 Tràng Tiền, Hà Nội"));
    expect(useSettingBranchStore.getState().address).toBe("1 Tràng Tiền, Hà Nội");
  });

  it("khôi phục điền giá trị mặc định vào form nhưng chưa lưu", async () => {
    renderSettingBranch();

    fireEvent.click(screen.getByRole("button", { name: /Khôi phục/ }));

    await waitFor(() => expect(nameInput()).toHaveValue(DEFAULT_BRANCH_SETTINGS.cinemaName));
    expect(addressInput()).toHaveValue(DEFAULT_BRANCH_SETTINGS.address);
    expect(useSettingBranchStore.getState().cinemaName).toBe("RẠP CHI NHÁNH A");
    expect(saveButton()).toBeEnabled();
  });

  it("báo lỗi khi để trống tên chi nhánh", async () => {
    renderSettingBranch();

    fireEvent.change(nameInput(), { target: { value: "   " } });
    await waitFor(() => expect(saveButton()).toBeEnabled());
    fireEvent.click(saveButton());

    expect(await screen.findByText("Nhập tên chi nhánh")).toBeInTheDocument();
    expect(useSettingBranchStore.getState().cinemaName).toBe("RẠP CHI NHÁNH A");
  });

  it("khóa toàn bộ form khi không có quyền cập nhật", () => {
    renderSettingBranch(false);

    expect(nameInput()).toBeDisabled();
    expect(addressInput()).toBeDisabled();
    expect(screen.getByRole("button", { name: /Khôi phục/ })).toBeDisabled();
    expect(saveButton()).toBeDisabled();
  });
});
