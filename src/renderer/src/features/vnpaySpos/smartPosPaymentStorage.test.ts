import { beforeEach, describe, expect, it } from "vitest";
import {
  addSmartPosPrintPending,
  readSmartPosPrintPending,
  removeSmartPosPrintPending,
  clearSmartPosPending,
  getDefaultSmartPosStorage,
  markSmartPosPaidHandled,
  markSmartPosReconcileHandled,
  readSmartPosPending,
  VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY,
  VNPAY_SPOS_PENDING_STORAGE_KEY,
  withSmartPosMemoryFallback,
  writeSmartPosPending
} from "./smartPosPaymentStorage";

const NOW = Date.parse("2026-11-27T08:00:00.000Z");
const PENDING = {
  orderId: 10206601,
  posShortName: "M3",
  paymentType: "VNPAY_QRCODE" as const,
  startedAt: "2026-11-27T07:00:00.000Z"
};

const throwingStorage = {
  getItem: () => {
    throw new Error("blocked");
  },
  setItem: () => {
    throw new Error("blocked");
  },
  removeItem: () => {
    throw new Error("blocked");
  }
};

describe("smartPosPaymentStorage", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("persists the pending entry in localStorage by default", () => {
    const storage = getDefaultSmartPosStorage();

    writeSmartPosPending(storage, PENDING);

    expect(JSON.parse(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY) ?? "null")).toEqual(
      PENDING
    );
    expect(sessionStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
    expect(readSmartPosPending(storage, { posShortName: "M3", now: NOW })).toEqual(PENDING);
  });

  it("keeps an entry up to 24 hours and clears it after", () => {
    const storage = getDefaultSmartPosStorage();
    writeSmartPosPending(storage, PENDING);

    expect(readSmartPosPending(storage, { now: Date.parse("2026-11-28T07:00:00.000Z") })).toEqual(
      PENDING
    );
    expect(
      readSmartPosPending(storage, { now: Date.parse("2026-11-28T07:00:00.001Z") })
    ).toBeNull();
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
  });

  it("clears a corrupted entry", () => {
    localStorage.setItem(VNPAY_SPOS_PENDING_STORAGE_KEY, JSON.stringify({ orderId: "x" }));

    expect(readSmartPosPending(getDefaultSmartPosStorage(), { now: NOW })).toBeNull();
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
  });

  it("only clears the pending entry of the given order", () => {
    const storage = getDefaultSmartPosStorage();
    writeSmartPosPending(storage, { ...PENDING, startedAt: new Date().toISOString() });

    clearSmartPosPending(storage, PENDING.orderId + 1);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).not.toBeNull();
    clearSmartPosPending(storage, PENDING.orderId);
    expect(localStorage.getItem(VNPAY_SPOS_PENDING_STORAGE_KEY)).toBeNull();
  });

  it("marks handled orders once and caps the list at 50", () => {
    const storage = getDefaultSmartPosStorage();

    expect(markSmartPosPaidHandled(storage, 1)).toBe(true);
    expect(markSmartPosPaidHandled(storage, 1)).toBe(false);
    expect(markSmartPosReconcileHandled(storage, 1)).toBe(true);
    for (let orderId = 2; orderId <= 60; orderId += 1) markSmartPosPaidHandled(storage, orderId);

    const actual = JSON.parse(localStorage.getItem(VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY) ?? "[]");
    expect(actual).toHaveLength(50);
    expect(actual[0]).toBe(11);
    expect(actual.at(-1)).toBe(60);
  });

  it("falls back to memory when the storage throws", () => {
    const storage = withSmartPosMemoryFallback(throwingStorage);

    writeSmartPosPending(storage, PENDING);
    expect(readSmartPosPending(storage, { now: NOW })).toEqual(PENDING);
    expect(markSmartPosPaidHandled(storage, 7)).toBe(true);
    expect(markSmartPosPaidHandled(storage, 7)).toBe(false);
    clearSmartPosPending(storage, PENDING.orderId);
    expect(readSmartPosPending(storage, { now: NOW })).toBeNull();
  });

  it("falls back to memory when the storage accessor itself throws or is missing", () => {
    const storage = withSmartPosMemoryFallback(() => {
      throw new Error("SecurityError");
    });

    expect(markSmartPosPaidHandled(storage, 9)).toBe(true);
    expect(markSmartPosPaidHandled(storage, 9)).toBe(false);
    expect(markSmartPosPaidHandled(withSmartPosMemoryFallback(null), 9)).toBe(true);
  });
});

describe("vé SmartPOS chưa in xong", () => {
  it("ghi trước khi in, xóa sau khi in; không trùng, bỏ giá trị hỏng", () => {
    const storage = withSmartPosMemoryFallback(null);
    addSmartPosPrintPending(storage, 501);
    addSmartPosPrintPending(storage, 501);
    addSmartPosPrintPending(storage, 502);
    expect(readSmartPosPrintPending(storage)).toEqual([501, 502]);
    removeSmartPosPrintPending(storage, 501);
    expect(readSmartPosPrintPending(storage)).toEqual([502]);
    storage.setItem("vnpaySposPrintPendingOrders", "not json");
    expect(readSmartPosPrintPending(storage)).toEqual([]);
  });

  it("độc lập với đánh dấu đã thanh toán: đơn đã báo PAID vẫn còn trong danh sách chưa in", () => {
    const storage = withSmartPosMemoryFallback(null);
    expect(markSmartPosPaidHandled(storage, 501)).toBe(true);
    addSmartPosPrintPending(storage, 501);
    expect(markSmartPosPaidHandled(storage, 501)).toBe(false);
    expect(readSmartPosPrintPending(storage)).toEqual([501]);
  });
});
