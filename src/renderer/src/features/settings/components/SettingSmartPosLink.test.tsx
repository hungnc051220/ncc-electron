import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import SettingSmartPosLink, { maskVnpayCode } from "./SettingSmartPosLink";

const SPOS = "*/api/pos/vnpay/spos";
const terminal = {
  terminalCode: "SPOS-Q3",
  terminalName: "SmartPOS Quầy 3",
  enabled: true,
  supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"]
};
const config = (patch: Record<string, unknown> = {}) => ({
  featureEnabled: true,
  providerReady: true,
  available: true,
  posShortName: "M3",
  terminal,
  unavailableReason: null,
  pollIntervalSeconds: 3,
  serverTime: "2026-12-01T10:00:00.000Z",
  ...patch
});
const adminTerminal = {
  terminalCode: "SPOS-Q3",
  terminalName: "SmartPOS Quầy 3",
  posShortName: "M3",
  merchantId: "NCC0145",
  terminalId: "SQ0003",
  supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
  isActive: true,
  createdAt: "2026-12-01T00:00:00.000Z",
  updatedAt: null,
  deviceKeyIssuedAt: null
};

const renderLink = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <SettingSmartPosLink />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );

const serve = (posConfig: Record<string, unknown>, terminals: Record<string, unknown>[] | null) =>
  server.use(
    http.get(`${SPOS}/pos-config`, () => HttpResponse.json(posConfig)),
    http.get(`${SPOS}/terminals`, () =>
      terminals
        ? HttpResponse.json(terminals)
        : HttpResponse.json({ code: "FORBIDDEN" }, { status: 403 })
    )
  );

describe("SettingSmartPosLink", () => {
  beforeEach(() => {
    useSettingPosStore.setState({ posName: "Quầy 3", posShortName: "M3" });
  });

  it("backend cũ (404): không hiện mục SmartPOS", async () => {
    renderLink();
    await waitFor(() => expect(screen.queryByTestId("smartpos-link")).toBeNull());
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(screen.queryByText("Liên kết SmartPOS")).toBeNull();
  });

  it("thu ngân: đã liên kết, chỉ xem, không có nút sửa", async () => {
    serve(config(), null);
    renderLink();
    expect(await screen.findByText("Đã liên kết")).toBeInTheDocument();
    expect(screen.getByText("SPOS-Q3")).toBeInTheDocument();
    expect(screen.getByText("Quét mã QR")).toBeInTheDocument();
    expect(screen.getByText("Chỉ quản trị viên xem được")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Sửa liên kết/ })).toBeNull();
  });

  it("chưa cấu hình + mã máy mặc định M11: cảnh báo sửa mã máy", async () => {
    useSettingPosStore.setState({ posName: "POS Machine 1", posShortName: "M11" });
    serve(
      config({
        available: false,
        terminal: null,
        posShortName: "M11",
        unavailableReason: "POS_NOT_MAPPED"
      }),
      null
    );
    renderLink();
    expect(await screen.findByText("Chưa cấu hình")).toBeInTheDocument();
    expect(screen.getByText("Mã máy POS đang là giá trị mặc định M11")).toBeInTheDocument();
  });

  it("chưa sẵn sàng thanh toán (rạp chưa cấu hình VNPay): tag cảnh báo + lý do", async () => {
    serve(config({ available: false, unavailableReason: "PROVIDER_NOT_CONFIGURED" }), null);
    renderLink();
    expect(await screen.findByText("Chưa sẵn sàng thanh toán")).toBeInTheDocument();
    expect(screen.getByText("Chưa thể thanh toán qua SmartPOS")).toBeInTheDocument();
  });

  it("quản trị viên: máy bị tắt hiện Đã vô hiệu hóa; sửa liên kết giữ mã VNPay khi để trống", async () => {
    const puts: { code: string; body: Record<string, unknown> }[] = [];
    serve(config({ available: false, terminal: null, unavailableReason: "POS_NOT_MAPPED" }), [
      { ...adminTerminal, isActive: false }
    ]);
    server.use(
      http.put(`${SPOS}/terminals/:code`, async ({ params, request }) => {
        puts.push({
          code: String(params.code),
          body: (await request.json()) as Record<string, unknown>
        });
        return HttpResponse.json({ ...adminTerminal, isActive: true });
      })
    );
    renderLink();
    expect(await screen.findByText("Đã vô hiệu hóa")).toBeInTheDocument();
    expect(screen.getByText("NC***45")).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: /Sửa liên kết/ }));
    fireEvent.click(await screen.findByRole("switch", { name: "Kích hoạt SmartPOS" }));
    fireEvent.click(screen.getByRole("button", { name: "Lưu liên kết" }));

    await waitFor(() => expect(puts).toHaveLength(1));
    expect(puts[0]).toEqual({
      code: "SPOS-Q3",
      body: {
        terminalName: "SmartPOS Quầy 3",
        posShortName: "M3",
        merchantId: "NCC0145",
        terminalId: "SQ0003",
        supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"],
        isActive: true
      }
    });
  });

  it("che một phần mã VNPay", () => {
    expect(maskVnpayCode("NCC0145")).toBe("NC***45");
    expect(maskVnpayCode("AB")).toBe("A***");
    expect(maskVnpayCode(null)).toBe("—");
  });
});
