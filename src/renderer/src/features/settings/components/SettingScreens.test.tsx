import { usePermissionStore } from "@renderer/store/permission.store";
import { usePrinterStore } from "@renderer/store/printer.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { queryClient } from "@renderer/lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { getEndpointMode } from "../endpointPresets";
import SettingEndpoint from "./SettingEndpoint";
import SettingPos from "./SettingPos";
import SettingPrinter from "./SettingPrinter";

const renderWithProviders = (ui: ReactNode) =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>{ui}</App>
      </ConfigProvider>
    </QueryClientProvider>
  );

const grant = (permissionKey: string, actions: Record<string, boolean>) => {
  usePermissionStore.setState({ assignments: [{ permissionKey, actions }] });
};

describe("SettingPos", () => {
  beforeEach(() => {
    useSettingPosStore.setState({ posName: "POS Quầy 01", posShortName: "QV01" });
  });

  it("lưu tên và mã máy POS đã trim", async () => {
    grant("settings_pos", { access: true, update: true });
    renderWithProviders(<SettingPos />);

    const save = screen.getByRole("button", { name: "Lưu cấu hình" });
    expect(save).toBeDisabled();

    fireEvent.change(screen.getByLabelText("Mã máy POS"), { target: { value: " QV02 " } });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);

    await waitFor(() => expect(useSettingPosStore.getState().posShortName).toBe("QV02"));
    expect(useSettingPosStore.getState().posName).toBe("POS Quầy 01");
  });

  it("khóa form khi không có quyền cập nhật", () => {
    grant("settings_pos", { access: true, update: false });
    renderWithProviders(<SettingPos />);

    expect(screen.getByLabelText("Tên máy POS")).toBeDisabled();
    expect(screen.getByLabelText("Mã máy POS")).toBeDisabled();
  });
});

describe("SettingPrinter", () => {
  beforeEach(() => {
    usePrinterStore.setState({ printers: [], selectedPrinter: undefined, loading: false });
  });

  it("hiển thị số máy in đọc được từ máy", async () => {
    window.api = {
      getPrinters: vi.fn().mockResolvedValue([
        { name: "XP-80", displayName: "Máy in quầy 1" },
        { name: "XP-58", displayName: "Máy in quầy 2" }
      ])
    } as unknown as typeof window.api;

    renderWithProviders(<SettingPrinter />);

    expect(await screen.findByText("2 máy in")).toBeInTheDocument();
  });

  it("báo khi không tìm thấy máy in", async () => {
    window.api = {
      getPrinters: vi.fn().mockResolvedValue([])
    } as unknown as typeof window.api;

    renderWithProviders(<SettingPrinter />);

    expect(await screen.findByText("Chưa tìm thấy máy in nào")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lưu cấu hình" })).toBeDisabled();
  });
});

describe("getEndpointMode", () => {
  it("nhận diện preset, bỏ qua dấu / cuối và hoa thường", () => {
    expect(getEndpointMode("https://testapiv3.chieuphimquocgia.com.vn/")).toBe("develop");
    expect(getEndpointMode("https://APIV3-BETA.chieuphimquocgia.com.vn")).toBe("production");
    expect(getEndpointMode("http://192.168.1.10:8080")).toBe("custom");
    expect(getEndpointMode(undefined)).toBe("custom");
  });
});

describe("SettingEndpoint", () => {
  it("chọn preset điền sẵn URL, Tùy chỉnh cho phép nhập tay", async () => {
    window.api = {
      getConfig: vi.fn().mockResolvedValue({
        apiBaseUrl: "https://testapiv3.chieuphimquocgia.com.vn",
        socketUrl: "wss://testapiv3.chieuphimquocgia.com.vn",
        theme: "light"
      })
    } as unknown as typeof window.api;
    grant("settings_endpoint", { access: true, configure: true });

    renderWithProviders(<SettingEndpoint />);

    const input = await screen.findByLabelText("API Base URL");
    expect(screen.getByRole("radio", { name: "Develop" })).toBeChecked();
    expect(input).toHaveAttribute("readonly");

    fireEvent.click(screen.getByText("Production"));
    await waitFor(() => expect(input).toHaveValue("https://apiv3-beta.chieuphimquocgia.com.vn"));
    expect(screen.getByText("wss://apiv3-beta.chieuphimquocgia.com.vn/socket")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lưu cấu hình" })).toBeEnabled();

    fireEvent.click(screen.getByText("Tùy chỉnh"));
    await waitFor(() => expect(input).not.toHaveAttribute("readonly"));
    fireEvent.change(input, { target: { value: "http://192.168.1.10:8080" } });
    expect(await screen.findByText("ws://192.168.1.10:8080/socket")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hủy thay đổi" }));
    await waitFor(() => expect(input).toHaveValue("https://testapiv3.chieuphimquocgia.com.vn"));
    expect(screen.getByRole("radio", { name: "Develop" })).toBeChecked();
  });

  it("hiển thị socket URL suy ra từ API Base URL đang nhập", async () => {
    window.api = {
      getConfig: vi.fn().mockResolvedValue({
        apiBaseUrl: "https://api.ncc.test",
        socketUrl: "wss://api.ncc.test",
        theme: "light"
      })
    } as unknown as typeof window.api;
    grant("settings_endpoint", { access: true, configure: true });

    renderWithProviders(<SettingEndpoint />);

    const input = await screen.findByLabelText("API Base URL");
    expect(input).toHaveValue("https://api.ncc.test");
    expect(screen.getByText("wss://api.ncc.test/socket")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lưu cấu hình" })).toBeDisabled();

    fireEvent.change(input, { target: { value: "http://10.0.0.5:8080" } });

    expect(await screen.findByText("ws://10.0.0.5:8080/socket")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Lưu cấu hình" })).toBeEnabled();
  });
});
