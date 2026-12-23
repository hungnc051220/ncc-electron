import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import SoldTicketsPage from "./SoldTicketsPage";

const mocks = vi.hoisted(() => ({
  canExport: true,
  getOrders: vi.fn(),
  saveExcelFile: vi.fn(),
  messageOpen: vi.fn()
}));

const rows = [
  {
    paymentMethodSystemName: "Payments.VNPay.SmartPOS",
    paymentMethodSystemNames: ["Payments.VNPay.SmartPOS"],
    sourceName: "VNPay SmartPOS",
    isOnline: false,
    countEticket: 16,
    countOrder: 16,
    totalChair: 19,
    totalPrice: 1014000
  },
  {
    paymentMethodSystemName: "Payments.VNPay",
    paymentMethodSystemNames: ["Payments.VNPay", "QrPayMent"],
    sourceName: "Vnpay",
    isOnline: true,
    countEticket: 1,
    countOrder: 1,
    totalChair: 1,
    totalPrice: 80000
  }
];

vi.mock("@renderer/hooks/reports/usePaymentMethodRevenueReport", () => ({
  usePaymentMethodRevenueReport: () => ({
    data: { data: rows },
    isFetching: false,
    refetch: vi.fn()
  })
}));
vi.mock("@renderer/api/reportsApi", () => ({
  reportsApi: { getPaymentMethodRevenueOrders: mocks.getOrders }
}));
vi.mock("@renderer/lib/saveFile", () => ({ saveExcelFile: mocks.saveExcelFile }));
vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({ message: { open: mocks.messageOpen } })
}));
vi.mock("@renderer/permissions/usePermission", () => ({
  usePermission: () => ({
    can: (_key: string, action: string) => action !== "export" || mocks.canExport
  })
}));
vi.mock("@renderer/components/AppBreadcrumb", () => ({ default: () => null }));

const renderPage = () => render(<SoldTicketsPage />);

describe("SoldTicketsPage — Xuất Excel danh sách đơn của một cổng thanh toán", () => {
  beforeEach(() => {
    mocks.canExport = true;
    mocks.getOrders
      .mockReset()
      .mockResolvedValue({ sourceName: "VNPay SmartPOS", isOnline: false, data: [] });
    mocks.saveExcelFile.mockReset().mockResolvedValue({ canceled: false });
    mocks.messageOpen.mockReset();
  });

  it("hiển thị dòng VNPay SmartPOS (Offline)", () => {
    renderPage();

    const row = screen.getByText("VNPay SmartPOS").closest("tr") as HTMLElement;
    expect(row.textContent).toContain("Offline");
  });

  it("menu ⋮ của dòng lấy đúng danh sách đơn của cổng đó trong khoảng ngày đang xem rồi lưu file", async () => {
    renderPage();

    fireEvent.click(screen.getByLabelText("Thao tác VNPay SmartPOS"));
    fireEvent.click(await screen.findByText("Xuất Excel danh sách đơn"));

    await waitFor(() => expect(mocks.saveExcelFile).toHaveBeenCalledTimes(1));
    expect(mocks.getOrders).toHaveBeenCalledWith({
      fromDate: expect.any(String),
      toDate: expect.any(String),
      sourceName: "VNPay SmartPOS",
      isOnline: false,
      paymentMethodSystemNames: ["Payments.VNPay.SmartPOS"]
    });
    expect(mocks.saveExcelFile.mock.calls[0][1]).toMatch(/^Danh sách đơn VNPay SmartPOS Offline /);
    expect(mocks.messageOpen).toHaveBeenLastCalledWith(
      expect.objectContaining({ type: "success", content: "Xuất file excel thành công" })
    );
  });

  it("báo lỗi của backend khi không lấy được danh sách đơn, không lưu file", async () => {
    mocks.getOrders.mockRejectedValue(
      new Error("Bạn không có quyền xuất danh sách đơn của cổng thanh toán")
    );
    renderPage();

    fireEvent.click(screen.getByLabelText("Thao tác Vnpay"));
    fireEvent.click(await screen.findByText("Xuất Excel danh sách đơn"));

    await waitFor(() =>
      expect(mocks.messageOpen).toHaveBeenLastCalledWith(expect.objectContaining({ type: "error" }))
    );
    expect(mocks.saveExcelFile).not.toHaveBeenCalled();
  });

  it("không có quyền xuất: không có cột ⋮", () => {
    mocks.canExport = false;
    renderPage();

    expect(screen.queryByLabelText("Thao tác VNPay SmartPOS")).toBeNull();
  });
});
