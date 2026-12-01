import { usePrinterStore } from "@renderer/store/printer.store";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { beforeEach, describe, expect, it, vi } from "vitest";
import LoginSettingsPopup from "./LoginSettingsPopup";

vi.mock("@renderer/api/client", () => ({ initApi: vi.fn().mockResolvedValue(undefined) }));
vi.mock("@renderer/socket/socket", () => ({ initSocket: vi.fn() }));

const renderPopup = () =>
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>
        <LoginSettingsPopup />
      </App>
    </ConfigProvider>
  );

describe("LoginSettingsPopup - Endpoint", () => {
  const setConfig = vi.fn().mockResolvedValue(undefined);

  beforeEach(() => {
    setConfig.mockClear();
    usePrinterStore.setState({ printers: [], selectedPrinter: undefined, loading: false });
    window.api = {
      getPrinters: vi.fn().mockResolvedValue([]),
      getConfig: vi.fn().mockResolvedValue({
        apiBaseUrl: "https://testapiv3.chieuphimquocgia.com.vn",
        socketUrl: "wss://testapiv3.chieuphimquocgia.com.vn",
        theme: "light"
      }),
      setConfig
    } as unknown as typeof window.api;
  });

  it("chọn môi trường bằng segment, Tùy chỉnh cho phép nhập tay và lưu", async () => {
    renderPopup();

    fireEvent.click(screen.getByRole("button", { name: "Mở cài đặt" }));
    fireEvent.click(await screen.findByRole("tab", { name: "Endpoint" }));
    fireEvent.change(screen.getByPlaceholderText("Nhập mã khóa quản trị"), {
      target: { value: "admin123" }
    });
    fireEvent.click(screen.getByRole("button", { name: "Mở khóa cấu hình" }));

    const input = await screen.findByLabelText("API Base URL");
    await waitFor(() => expect(screen.getByRole("radio", { name: "Develop" })).toBeChecked());
    expect(input).toHaveAttribute("readonly");

    fireEvent.click(screen.getByText("Production"));
    await waitFor(() => expect(input).toHaveValue("https://apiv3-beta.chieuphimquocgia.com.vn"));
    expect(screen.getByText("wss://apiv3-beta.chieuphimquocgia.com.vn/socket")).toBeInTheDocument();

    fireEvent.click(screen.getByText("Tùy chỉnh"));
    await waitFor(() => expect(input).not.toHaveAttribute("readonly"));
    fireEvent.change(input, { target: { value: " http://192.168.1.10:8080 " } });

    fireEvent.click(screen.getByRole("button", { name: "Lưu endpoint" }));
    await waitFor(() =>
      expect(setConfig).toHaveBeenCalledWith({
        apiBaseUrl: "http://192.168.1.10:8080",
        socketUrl: "ws://192.168.1.10:8080",
        theme: "light"
      })
    );
  }, 15000);
});
