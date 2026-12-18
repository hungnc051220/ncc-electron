import { describe, expect, it } from "vitest";
import type { VnpaySposPaymentState, VnpaySposRequestStatus } from "@shared/types";
import {
  getSmartPosPaymentStateView,
  isSmartPosStatusFinal,
  isSmartPosStatusPaid
} from "./smartPosPaymentState";

describe("getSmartPosPaymentStateView", () => {
  it.each<
    [
      VnpaySposPaymentState,
      VnpaySposRequestStatus | null,
      ReturnType<typeof getSmartPosPaymentStateView>
    ]
  >([
    [
      "PAID",
      "COMPLETED",
      {
        tone: "success",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "ORDER_CLOSED",
      "CANCELLED",
      {
        tone: "error",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "RECONCILE_REQUIRED",
      "ACTIVE",
      {
        tone: "warning",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "WAITING_DEVICE",
      "ACTIVE",
      {
        tone: "waiting",
        isFinal: false,
        canCancel: true,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "WAITING_PAYMENT",
      "ACTIVE",
      {
        tone: "waiting",
        isFinal: false,
        canCancel: true,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "PROCESSING",
      "ACTIVE",
      {
        tone: "waiting",
        isFinal: false,
        canCancel: true,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "CANCEL_REQUESTED",
      "ACTIVE",
      {
        tone: "waiting",
        isFinal: false,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "UNKNOWN",
      "ACTIVE",
      {
        tone: "unknown",
        isFinal: false,
        canCancel: true,
        canRetryOnDevice: false,
        canRequestAgain: false
      }
    ],
    [
      "FAILED",
      "ACTIVE",
      {
        tone: "error",
        isFinal: false,
        canCancel: true,
        canRetryOnDevice: true,
        canRequestAgain: false
      }
    ],
    [
      "EXPIRED",
      "EXPIRED",
      {
        tone: "error",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: true
      }
    ],
    [
      "CANCELLED",
      "CANCELLED",
      {
        tone: "error",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: true
      }
    ],
    [
      "NOT_REQUESTED",
      null,
      {
        tone: "warning",
        isFinal: true,
        canCancel: false,
        canRetryOnDevice: false,
        canRequestAgain: true
      }
    ]
  ])("%s (request %s)", (inputState, inputRequestStatus, expected) => {
    expect(getSmartPosPaymentStateView(inputState, inputRequestStatus)).toEqual(expected);
  });

  it("treats an unknown future state as still waiting for a result", () => {
    const actual = getSmartPosPaymentStateView("SOMETHING_NEW" as VnpaySposPaymentState);

    expect(actual).toMatchObject({ tone: "unknown", isFinal: false });
  });
});

describe("status helpers", () => {
  it("is paid only when paymentState is PAID and isPaid is true", () => {
    expect(isSmartPosStatusPaid({ paymentState: "PAID", isPaid: true })).toBe(true);
    expect(isSmartPosStatusPaid({ paymentState: "PAID", isPaid: false })).toBe(false);
    expect(isSmartPosStatusPaid({ paymentState: "RECONCILE_REQUIRED", isPaid: true })).toBe(false);
  });

  it("reads the request status for FAILED", () => {
    const active = { requestStatus: "ACTIVE" as const };

    expect(isSmartPosStatusFinal({ paymentState: "FAILED", request: null })).toBe(true);
    expect(
      isSmartPosStatusFinal({
        paymentState: "FAILED",
        request: active as never
      })
    ).toBe(false);
  });
});
