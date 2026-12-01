import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import { useAuthStore } from "@renderer/store/auth.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { VnpaySposPaymentUpdatedPayload } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { act, render, waitFor } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SmartPosPaymentNotifications from "./SmartPosPaymentNotifications";
import {
  VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY,
  VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY
} from "./smartPosPaymentStorage";

const mocks = vi.hoisted(() => ({
  notification: { success: vi.fn(), warning: vi.fn(), destroy: vi.fn() },
  message: { open: vi.fn(), error: vi.fn(), success: vi.fn() },
  getDetail: vi.fn(),
  handlers: new Set<(payload: VnpaySposPaymentUpdatedPayload) => void>()
}));

vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({ notification: mocks.notification, message: mocks.message })
}));
vi.mock("@renderer/hooks/users/useUserDetail", () => ({
  useUserDetail: () => ({ data: { fullname: "Cashier" } })
}));
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({ can: () => true })
}));
vi.mock("@renderer/features/orderHistory/components/OrderDetailDialog", () => ({
  default: () => null
}));
vi.mock("@renderer/api/orders.api", () => ({
  ordersApi: { getDetail: mocks.getDetail, markPrinted: vi.fn() }
}));
vi.mock("@renderer/socket/socket", () => ({
  onVnpaySposPaymentUpdated: (handler: (payload: VnpaySposPaymentUpdatedPayload) => void) => {
    mocks.handlers.add(handler);
    return () => mocks.handlers.delete(handler);
  }
}));

const SPOS = "*/api/pos/vnpay/spos";
const paidStatus = {
  orderId: 412345,
  orderStatusId: 30,
  paymentStatusId: 30,
  isPaid: true,
  paymentState: "PAID",
  reconcileRequired: false,
  request: {
    requestId: "r",
    terminalCode: "SPOS-Q3",
    terminalName: "SmartPOS Quầy 3",
    posShortName: "M3",
    requestStatus: "COMPLETED",
    paymentType: "VNPAY_QRCODE",
    createdAt: "2026-12-01T10:00:00.000Z",
    expiresAt: "2026-12-01T10:15:00.000Z"
  },
  bill: null,
  serverTime: "2026-12-01T10:01:00.000Z"
};

const emit = () =>
  act(() =>
    mocks.handlers.forEach((handler) =>
      handler({
        orderId: 412345,
        requestId: "r",
        terminalCode: "SPOS-Q3",
        posShortName: "M3",
        requestStatus: "COMPLETED",
        billNumber: "SP1",
        billStatus: "PAID",
        changedAt: "2026-12-01T10:01:00.000Z"
      })
    )
  );

const renderHost = () =>
  render(
    <QueryClientProvider client={queryClient}>
      <SmartPosPaymentNotifications />
    </QueryClientProvider>
  );

describe("SmartPosPaymentNotifications", () => {
  beforeEach(() => {
    localStorage.clear();
    mocks.handlers.clear();
    useAuthStore.setState({ isAuth: true, token: "t", userId: 1 });
    useSettingPosStore.setState({ posName: "Quầy 3", posShortName: "M3" });
    server.use(
      http.get(`${SPOS}/pos-config`, () =>
        HttpResponse.json({
          featureEnabled: true,
          providerReady: true,
          available: true,
          posShortName: "M3",
          terminal: {
            terminalCode: "SPOS-Q3",
            terminalName: "SmartPOS Quầy 3",
            enabled: true,
            supportedPaymentTypes: ["VNPAY_QRCODE"]
          },
          unavailableReason: null,
          pollIntervalSeconds: 3,
          serverTime: "2026-12-01T10:00:00.000Z"
        })
      ),
      http.get(`${SPOS}/orders/:orderId/status`, () => HttpResponse.json(paidStatus))
    );
  });

  it("đơn ở màn khác đã thanh toán: một notification (dù socket trùng), ghi nhớ vé chưa in", async () => {
    renderHost();
    await waitFor(() => expect(mocks.handlers.size).toBe(1));
    emit();
    emit();
    await waitFor(() => expect(mocks.notification.success).toHaveBeenCalledTimes(1));
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mocks.notification.success).toHaveBeenCalledTimes(1);
    expect(mocks.notification.success.mock.calls[0][0]).toMatchObject({
      key: "vnpay-spos-paid-412345",
      duration: 0,
      title: "Thanh toán thành công"
    });
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY) ?? "[]")).toEqual([
      412345
    ]);
    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY) ?? "[]")).toEqual([
      412345
    ]);
  });

  it("khởi động lại: vé đã thanh toán nhưng chưa in được nhắc in; vé đã in thì bỏ", async () => {
    localStorage.setItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY, JSON.stringify([501, 502]));
    mocks.getDetail.mockImplementation(async (orderId: number) => ({
      order: {
        id: orderId,
        orderStatusId: 30,
        paymentStatusId: 30,
        printedOnUtc: orderId === 502 ? "2026-12-01T10:02:00.000Z" : null
      }
    }));
    renderHost();
    await waitFor(() => expect(mocks.notification.warning).toHaveBeenCalledTimes(1));
    expect(mocks.notification.warning.mock.calls[0][0]).toMatchObject({
      key: "vnpay-spos-print-pending-501",
      title: "Vé SmartPOS chưa được in"
    });
    await waitFor(() =>
      expect(
        JSON.parse(localStorage.getItem(VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY) ?? "[]")
      ).toEqual([501])
    );
  });

  it("feature flag tắt: không nghe socket", async () => {
    server.use(
      http.get(`${SPOS}/pos-config`, () =>
        HttpResponse.json({
          featureEnabled: false,
          providerReady: false,
          available: false,
          posShortName: "M3",
          terminal: null,
          unavailableReason: "FEATURE_DISABLED",
          pollIntervalSeconds: 3,
          serverTime: "2026-12-01T10:00:00.000Z"
        })
      )
    );
    renderHost();
    await new Promise((resolve) => setTimeout(resolve, 100));
    expect(mocks.handlers.size).toBe(0);
  });
});
