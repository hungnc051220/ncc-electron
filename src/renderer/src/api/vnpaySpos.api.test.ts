import { AxiosError, AxiosHeaders } from "axios";
import { afterEach, describe, expect, it, vi } from "vitest";
import { api } from "@renderer/api/client";
import type { VnpaySposOrderPaymentStatus, VnpaySposPosConfig } from "@shared/types";
import { getVnpaySposErrorInfo, vnpaySposApi } from "./vnpaySpos.api";

const axiosError = (status: number, data: unknown) =>
  new AxiosError("Request failed", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data
  });

const networkError = () => new AxiosError("Network Error", AxiosError.ERR_NETWORK);

const mockStatus: VnpaySposOrderPaymentStatus = {
  orderId: 10206601,
  orderStatusId: 10,
  paymentStatusId: 10,
  isPaid: false,
  paymentState: "WAITING_DEVICE",
  reconcileRequired: false,
  request: null,
  bill: null,
  serverTime: "2026-11-27T08:00:00.000Z"
};

describe("vnpaySposApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("returns the backend pos-config as-is", async () => {
    const mockConfig: VnpaySposPosConfig = {
      featureEnabled: true,
      providerReady: true,
      available: true,
      posShortName: "M3",
      terminal: {
        terminalCode: "SPOS-Q3",
        terminalName: "SmartPOS Quầy 3",
        enabled: true,
        supportedPaymentTypes: ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"]
      },
      unavailableReason: null,
      pollIntervalSeconds: 5,
      serverTime: "2026-11-27T08:00:00.000Z"
    };
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({ data: mockConfig });

    const actual = await vnpaySposApi.getPosConfig("M3");

    expect(getSpy).toHaveBeenCalledWith("/api/pos/vnpay/spos/pos-config", {
      params: { posShortName: "M3" }
    });
    expect(actual).toEqual(mockConfig);
  });

  it("treats 404 on pos-config (old backend) as unavailable instead of throwing", async () => {
    vi.spyOn(api, "get").mockRejectedValue(axiosError(404, { message: "Cannot GET" }));

    const actual = await vnpaySposApi.getPosConfig("M3");

    expect(actual).toEqual({
      featureEnabled: false,
      providerReady: false,
      available: false,
      posShortName: "M3",
      terminal: null,
      unavailableReason: "BACKEND_UNSUPPORTED",
      pollIntervalSeconds: 3,
      serverTime: null
    });
  });

  it("keeps a known unavailable reason carried by a 404 body", async () => {
    vi.spyOn(api, "get").mockRejectedValue(
      axiosError(404, { statusCode: 404, code: "POS_NOT_MAPPED", message: "x" })
    );

    const actual = await vnpaySposApi.getPosConfig("M3");

    expect(actual.available).toBe(false);
    expect(actual.unavailableReason).toBe("POS_NOT_MAPPED");
  });

  it("rethrows non-404 pos-config errors", async () => {
    const inputError = axiosError(500, { statusCode: 500, code: "INTERNAL_SERVER_ERROR" });
    vi.spyOn(api, "get").mockRejectedValue(inputError);

    await expect(vnpaySposApi.getPosConfig("M3")).rejects.toBe(inputError);
  });

  it("always posts the cashier's QR choice (merchantorder needs one object) and never an amount", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: mockStatus });

    const actual = await vnpaySposApi.createPaymentRequest({
      orderId: 10206601,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });

    expect(postSpy).toHaveBeenCalledWith("/api/pos/vnpay/spos/payment-requests", {
      orderId: 10206601,
      posShortName: "M3",
      paymentType: "VNPAY_QRCODE"
    });
    expect(actual).toEqual(mockStatus);
  });

  it("sends the cashier-selected payment type when given", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: mockStatus });

    await vnpaySposApi.createPaymentRequest({
      orderId: 10206601,
      posShortName: "M3",
      paymentType: "VNPAY_SPOS_CARD"
    });

    expect(postSpy).toHaveBeenCalledWith("/api/pos/vnpay/spos/payment-requests", {
      orderId: 10206601,
      posShortName: "M3",
      paymentType: "VNPAY_SPOS_CARD"
    });
  });

  it("gets the order payment status", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({ data: mockStatus });

    const actual = await vnpaySposApi.getOrderStatus(10206601);

    expect(getSpy).toHaveBeenCalledWith("/api/pos/vnpay/spos/orders/10206601/status");
    expect(actual).toEqual(mockStatus);
  });

  it("cancels the payment with an optional trimmed reason", async () => {
    const postSpy = vi.spyOn(api, "post").mockResolvedValue({ data: mockStatus });

    await vnpaySposApi.cancelPayment(10206601, { posShortName: "M3", reason: "  Khách đổi ý " });
    await vnpaySposApi.cancelPayment(10206601, { posShortName: "M3", reason: "   " });

    expect(postSpy).toHaveBeenNthCalledWith(
      1,
      "/api/pos/vnpay/spos/orders/10206601/cancel-payment",
      { posShortName: "M3", reason: "Khách đổi ý" }
    );
    expect(postSpy).toHaveBeenNthCalledWith(
      2,
      "/api/pos/vnpay/spos/orders/10206601/cancel-payment",
      { posShortName: "M3" }
    );
  });
});

describe("getVnpaySposErrorInfo", () => {
  it("extracts code, status and details from the backend error body", async () => {
    const inputError = axiosError(409, {
      statusCode: 409,
      code: "TERMINAL_BUSY",
      message: "SmartPOS đang xử lý đơn khác",
      details: { orderId: 999 }
    });
    vi.spyOn(api, "post").mockRejectedValue(inputError);

    const actualError = await vnpaySposApi
      .createPaymentRequest({ orderId: 1, posShortName: "M3", paymentType: "VNPAY_QRCODE" })
      .catch((error: unknown) => error);

    expect(getVnpaySposErrorInfo(actualError)).toEqual({
      code: "TERMINAL_BUSY",
      status: 409,
      details: { orderId: 999 },
      retryable: false
    });
  });

  it("marks network errors and 5xx as retryable without a code", () => {
    expect(getVnpaySposErrorInfo(networkError())).toEqual({
      code: undefined,
      status: undefined,
      details: undefined,
      retryable: true
    });
    expect(getVnpaySposErrorInfo(axiosError(503, {})).retryable).toBe(true);
  });
});
