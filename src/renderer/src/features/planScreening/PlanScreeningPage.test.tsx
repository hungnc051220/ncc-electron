import { act, render, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type {
  ListSeat,
  OrderPaymentUpdatedPayload,
  PlanScreeningDetailProps,
  SelectingChairPayload
} from "@shared/types";
import { PaymentStatus } from "@shared/types";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { planScreeningsKeys } from "@renderer/hooks/planScreenings/keys";
import PlanScreeningPage from "./PlanScreeningPage";

const mocks = vi.hoisted(() => {
  const messageWarning = vi.fn();
  const messageError = vi.fn();

  return {
    invalidateQueries: vi.fn(),
    paymentUpdatedHandler: undefined as ((payload: OrderPaymentUpdatedPayload) => void) | undefined,
    selectingChairsHandler: undefined as ((payload: SelectingChairPayload) => void) | undefined,
    getSelectingChairs: vi.fn(),
    mutateSelectingChairs: vi.fn(),
    refetchPlanScreeningDetail: vi.fn(),
    refetchOrdersByScreening: vi.fn(),
    messageWarning,
    messageError,
    messageApi: { warning: messageWarning, error: messageError },
    planData: undefined as PlanScreeningDetailProps | undefined,
    posName: undefined as string | undefined,
    seatsProps: undefined as Record<string, unknown> | undefined,
    actionsProps: undefined as Record<string, unknown> | undefined,
    effectiveSeatIconArgs: [] as unknown[][],
    soldIconUrl: null as string | null,
    refetchEffectiveSeatIcon: vi.fn()
  };
});

vi.mock("antd", () => ({
  Button: () => null,
  Result: () => null,
  Spin: ({ children }: { children: React.ReactNode }) => children
}));

vi.mock("react-router", () => ({
  useParams: () => ({ id: "410078" })
}));

vi.mock("@tanstack/react-query", () => ({
  useQueryClient: () => ({ invalidateQueries: mocks.invalidateQueries })
}));

vi.mock("@renderer/hooks/planScreenings/usePlanScreeningDetail", () => ({
  usePlanScreeningDetail: () => ({
    data: mocks.planData,
    isFetching: false,
    refetch: mocks.refetchPlanScreeningDetail
  })
}));

vi.mock("@renderer/hooks/orders/useOrdersByScreening", () => ({
  useOrdersByScreening: () => ({
    data: [],
    isFetching: false,
    refetch: mocks.refetchOrdersByScreening
  })
}));

vi.mock("@renderer/hooks/seatIconConfigs/useEffectiveSeatIcon", () => ({
  useEffectiveSeatIcon: (...args: unknown[]) => {
    mocks.effectiveSeatIconArgs.push(args);
    return { imageUrl: mocks.soldIconUrl, refetch: mocks.refetchEffectiveSeatIcon };
  }
}));

vi.mock("@renderer/hooks/seatTypes/useSeatTypes", () => ({
  useSeatTypes: () => ({ data: { data: [] } })
}));

vi.mock("@renderer/hooks/orders/useSelectingChairs", () => ({
  useSelectingChairs: () => ({ mutateAsync: mocks.mutateSelectingChairs })
}));

vi.mock("@renderer/store/settingPos.store", () => ({
  useSettingPosStore: () => ({ posName: mocks.posName })
}));

vi.mock("@renderer/hooks/useAntdApp", () => ({
  useAntdApp: () => ({ message: mocks.messageApi })
}));

vi.mock("@renderer/api/orders.api", () => ({
  ordersApi: { getSelectingChairs: mocks.getSelectingChairs }
}));

vi.mock("@renderer/socket/socket", () => ({
  onOrderPaymentUpdated: (callback: (payload: OrderPaymentUpdatedPayload) => void) => {
    mocks.paymentUpdatedHandler = callback;
    return () => {
      mocks.paymentUpdatedHandler = undefined;
    };
  },
  onOrderCreated: () => vi.fn(),
  onOrderUpdated: () => vi.fn(),
  onSelectingChairsUpdate: (callback: (payload: SelectingChairPayload) => void) => {
    mocks.selectingChairsHandler = callback;
    return () => {
      mocks.selectingChairsHandler = undefined;
    };
  },
  onTicketsCancelled: () => vi.fn(),
  onSocketConnect: () => vi.fn()
}));

vi.mock("./components/Actions", () => ({
  default: (props: Record<string, unknown>) => {
    mocks.actionsProps = props;
    return null;
  }
}));
vi.mock("./components/QrCodeDialog", () => ({ default: () => null }));
// Sơ đồ ghế giả vẫn render `footer` (thanh thao tác Actions nằm trong footer của Seats từ Bottom Action Bar).
vi.mock("./components/Seats", () => ({
  default: (props: Record<string, unknown>) => {
    mocks.seatsProps = props;
    return (props.footer as import("react").ReactNode) ?? null;
  }
}));

describe("PlanScreeningPage payment updates", () => {
  beforeEach(() => {
    mocks.invalidateQueries.mockReset();
    mocks.paymentUpdatedHandler = undefined;
    mocks.selectingChairsHandler = undefined;
    mocks.getSelectingChairs.mockReset().mockResolvedValue([]);
    mocks.mutateSelectingChairs.mockReset().mockResolvedValue(undefined);
    mocks.refetchPlanScreeningDetail.mockReset().mockResolvedValue(undefined);
    mocks.refetchOrdersByScreening.mockReset().mockResolvedValue(undefined);
    mocks.messageWarning.mockReset();
    mocks.messageError.mockReset();
    mocks.planData = undefined;
    mocks.posName = undefined;
    mocks.seatsProps = undefined;
    mocks.actionsProps = undefined;
  });

  it("refreshes screening and order data when payment fails", () => {
    render(<PlanScreeningPage />);

    act(() => {
      mocks.paymentUpdatedHandler?.({
        orderId: "10249536",
        orderStatus: 30,
        paymentStatus: PaymentStatus.FAIL,
        shippingStatus: 10,
        transactionId: "",
        amount: 190000,
        planScreenId: 410078
      });
    });

    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: planScreeningsKeys.getDetail(410078)
    });
    expect(mocks.invalidateQueries).toHaveBeenCalledWith({
      queryKey: ordersKeys.getOrdersByScreening(410078)
    });
  });

  it("ignores payment updates from another screening", () => {
    render(<PlanScreeningPage />);

    act(() => {
      mocks.paymentUpdatedHandler?.({
        orderId: "10249536",
        orderStatus: 30,
        paymentStatus: PaymentStatus.VOIDED,
        shippingStatus: 10,
        transactionId: "",
        amount: 190000,
        planScreenId: 999999
      });
    });

    expect(mocks.invalidateQueries).not.toHaveBeenCalled();
  });
});

const seat: ListSeat = {
  seat: "1",
  rows: 1,
  column: 1,
  y: 1,
  code: "A1",
  type: 0,
  status: 0,
  floor: 1,
  price: 100000,
  checkinStatus: 0,
  isInvitation: 0,
  isContract: 0,
  isHold: 0,
  positionId: 1,
  positionName: "Thường"
};

const secondSeat: ListSeat = {
  ...seat,
  seat: "2",
  column: 2,
  code: "A2"
};

const thirdSeat: ListSeat = {
  ...seat,
  seat: "3",
  column: 3,
  code: "A3"
};

describe("PlanScreeningPage seat ownership", () => {
  beforeEach(() => {
    mocks.getSelectingChairs.mockReset().mockResolvedValue([]);
    mocks.mutateSelectingChairs.mockReset().mockResolvedValue(undefined);
    mocks.refetchPlanScreeningDetail.mockReset().mockResolvedValue(undefined);
    mocks.refetchOrdersByScreening.mockReset().mockResolvedValue(undefined);
    mocks.messageWarning.mockReset();
    mocks.messageError.mockReset();
    mocks.selectingChairsHandler = undefined;
    mocks.seatsProps = undefined;
    mocks.actionsProps = undefined;
    mocks.planData = {
      id: 410078,
      listSeats: [[seat]]
    } as PlanScreeningDetailProps;
    mocks.posName = "POS-01";
  });

  it("confirms a selected seat only after the server snapshot belongs exclusively to this POS", async () => {
    let snapshots: Array<Record<string, unknown>> = [];
    mocks.getSelectingChairs.mockImplementation(async () => snapshots);
    mocks.mutateSelectingChairs.mockImplementation(async ({ operation }: { operation: string }) => {
      if (operation === "add") {
        snapshots = [
          {
            planScreenId: 410078,
            posName: "POS-01",
            selectingChairIndexF1: "1",
            selectingChairIndexF2: "",
            selectingChairIndexF3: ""
          }
        ];
      }
    });

    render(<PlanScreeningPage />);

    act(() => {
      const setSelectedSeats = mocks.seatsProps?.setSelectedSeats as
        | ((seats: ListSeat[]) => void)
        | undefined;
      setSelectedSeats?.([seat]);
    });

    await waitFor(() => {
      expect(mocks.mutateSelectingChairs).toHaveBeenCalledWith(
        expect.objectContaining({ operation: "add" })
      );
    });
    await waitFor(
      () => {
        expect(mocks.actionsProps?.isSeatSelectionPending).toBe(false);
      },
      { timeout: 1500 }
    );
  });

  it("blocks actions and removes a local seat when another POS also owns it", async () => {
    let snapshots: Array<Record<string, unknown>> = [];
    mocks.getSelectingChairs.mockImplementation(async () => snapshots);
    mocks.mutateSelectingChairs.mockImplementation(async ({ operation }: { operation: string }) => {
      if (operation === "add") {
        snapshots = [
          {
            planScreenId: 410078,
            posName: "POS-01",
            selectingChairIndexF1: "1",
            selectingChairIndexF2: "",
            selectingChairIndexF3: ""
          }
        ];
      }
    });

    render(<PlanScreeningPage />);
    act(() => {
      const setSelectedSeats = mocks.seatsProps?.setSelectedSeats as
        | ((seats: ListSeat[]) => void)
        | undefined;
      setSelectedSeats?.([seat]);
    });

    await waitFor(
      () => {
        expect(mocks.actionsProps?.isSeatSelectionPending).toBe(false);
      },
      { timeout: 1500 }
    );

    snapshots = [
      {
        planScreenId: 410078,
        posName: "POS-01",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: ""
      },
      {
        planScreenId: 410078,
        posName: "POS-02",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: ""
      }
    ];

    act(() => {
      mocks.selectingChairsHandler?.({
        planScreenId: 410078,
        posName: "POS-02",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: "",
        operation: "add",
        expiredSeconds: 30
      });
    });

    expect(mocks.actionsProps?.isSeatSelectionPending).toBe(true);

    await waitFor(
      () => {
        expect(mocks.actionsProps?.selectedSeats).toEqual([]);
        expect(mocks.messageWarning).toHaveBeenCalledWith(expect.stringContaining("Ghế A1"));
      },
      { timeout: 1500 }
    );
  });

  it("removes stale seats owned by other POS when the post-add snapshot no longer contains them", async () => {
    let snapshots: Array<Record<string, unknown>> = [
      {
        planScreenId: 410078,
        posName: "POS-02",
        selectingChairIndexF1: "1,2",
        selectingChairIndexF2: "",
        selectingChairIndexF3: ""
      }
    ];
    mocks.planData = {
      id: 410078,
      listSeats: [[seat, secondSeat, thirdSeat]]
    } as PlanScreeningDetailProps;
    mocks.getSelectingChairs.mockImplementation(async () => snapshots);
    mocks.mutateSelectingChairs.mockImplementation(async ({ operation }: { operation: string }) => {
      if (operation === "add") {
        snapshots = [
          {
            planScreenId: 410078,
            posName: "POS-01",
            selectingChairIndexF1: "3",
            selectingChairIndexF2: "",
            selectingChairIndexF3: ""
          }
        ];
      }
    });

    render(<PlanScreeningPage />);

    await waitFor(() => {
      expect(mocks.seatsProps?.selectingSeatsByOther).toEqual({
        "1-1": "POS-02",
        "1-2": "POS-02"
      });
    });

    act(() => {
      const setSelectedSeats = mocks.seatsProps?.setSelectedSeats as
        | ((seats: ListSeat[]) => void)
        | undefined;
      setSelectedSeats?.([thirdSeat]);
    });

    await waitFor(() => {
      expect(mocks.mutateSelectingChairs).toHaveBeenCalledWith(
        expect.objectContaining({ operation: "add" })
      );
    });
    await waitFor(
      () => {
        expect(mocks.actionsProps?.isSeatSelectionPending).toBe(false);
        expect(mocks.seatsProps?.selectingSeatsByOther).toEqual({});
      },
      { timeout: 1500 }
    );
  });

  it("refreshes the selecting-chair snapshot with the seat and order refresh action", async () => {
    render(<PlanScreeningPage />);

    await waitFor(() => {
      expect(mocks.getSelectingChairs).toHaveBeenCalled();
    });
    mocks.getSelectingChairs.mockClear();

    await act(async () => {
      const onRefreshRequested = mocks.seatsProps?.onRefreshRequested as
        | (() => Promise<void>)
        | undefined;
      await onRefreshRequested?.();
    });

    expect(mocks.refetchPlanScreeningDetail).toHaveBeenCalledTimes(1);
    expect(mocks.refetchOrdersByScreening).toHaveBeenCalledTimes(1);
    expect(mocks.getSelectingChairs).toHaveBeenCalledTimes(1);
  });

  it("reconciles the snapshot after another POS ownership TTL expires", async () => {
    let snapshots: Array<Record<string, unknown>> = [
      {
        planScreenId: 410078,
        posName: "POS-02",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: ""
      }
    ];
    mocks.getSelectingChairs.mockImplementation(async () => snapshots);

    const { rerender } = render(<PlanScreeningPage />);

    await waitFor(() => {
      expect(mocks.seatsProps?.selectingSeatsByOther).toEqual({ "1-1": "POS-02" });
    });

    act(() => {
      mocks.selectingChairsHandler?.({
        planScreenId: 410078,
        posName: "POS-02",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: "",
        operation: "add",
        expiredSeconds: 0.4
      });
    });

    mocks.planData = {
      id: 410078,
      listSeats: [[{ ...seat }]]
    } as PlanScreeningDetailProps;
    rerender(<PlanScreeningPage />);

    window.setTimeout(() => {
      snapshots = [];
    }, 300);

    await waitFor(
      () => {
        expect(mocks.seatsProps?.selectingSeatsByOther).toEqual({});
      },
      { timeout: 1200 }
    );
  });

  it("removes a local selection when its own ownership expires on the server", async () => {
    let snapshots: Array<Record<string, unknown>> = [];
    mocks.getSelectingChairs.mockImplementation(async () => snapshots);
    mocks.mutateSelectingChairs.mockImplementation(async ({ operation }: { operation: string }) => {
      if (operation === "add") {
        snapshots = [
          {
            planScreenId: 410078,
            posName: "POS-01",
            selectingChairIndexF1: "1",
            selectingChairIndexF2: "",
            selectingChairIndexF3: ""
          }
        ];
      }
    });

    render(<PlanScreeningPage />);

    act(() => {
      const setSelectedSeats = mocks.seatsProps?.setSelectedSeats as
        | ((seats: ListSeat[]) => void)
        | undefined;
      setSelectedSeats?.([seat]);
    });

    await waitFor(
      () => {
        expect(mocks.actionsProps?.isSeatSelectionPending).toBe(false);
      },
      { timeout: 1500 }
    );

    act(() => {
      mocks.selectingChairsHandler?.({
        planScreenId: 410078,
        posName: "POS-01",
        selectingChairIndexF1: "1",
        selectingChairIndexF2: "",
        selectingChairIndexF3: "",
        operation: "add",
        expiredSeconds: 0.2
      });
    });

    window.setTimeout(() => {
      snapshots = [];
    }, 150);

    await waitFor(
      () => {
        expect(mocks.actionsProps?.selectedSeats).toEqual([]);
        expect(mocks.messageWarning).toHaveBeenCalledWith(expect.stringContaining("Ghế A1"));
      },
      { timeout: 2000 }
    );
  });
});

describe("PlanScreeningPage sold seat icon", () => {
  const ICON = "https://res.anvui.vn/demo/image/upload/v1/attachments_ncc/admin/seat-icons/a.png";

  beforeEach(() => {
    mocks.getSelectingChairs.mockReset().mockResolvedValue([]);
    mocks.refetchPlanScreeningDetail.mockReset().mockResolvedValue(undefined);
    mocks.refetchOrdersByScreening.mockReset().mockResolvedValue(undefined);
    mocks.refetchEffectiveSeatIcon.mockReset().mockResolvedValue(undefined);
    mocks.effectiveSeatIconArgs = [];
    mocks.seatsProps = undefined;
    mocks.posName = "POS-01";
    mocks.soldIconUrl = ICON;
    mocks.planData = {
      id: 410078,
      filmId: 123,
      roomId: 12,
      listSeats: [[seat]]
    } as PlanScreeningDetailProps;
  });

  it("asks the effective icon with the film and room of the screening and passes it to the seat map", () => {
    render(<PlanScreeningPage />);

    expect(mocks.effectiveSeatIconArgs.at(-1)).toEqual([{ filmId: 123, roomId: 12 }, true]);
    expect(mocks.seatsProps?.soldIconUrl).toBe(ICON);
  });

  it("does not ask before the screening is loaded and passes no icon", () => {
    mocks.planData = undefined;
    mocks.soldIconUrl = null;

    render(<PlanScreeningPage />);

    expect(mocks.effectiveSeatIconArgs.at(-1)).toEqual([
      { filmId: undefined, roomId: undefined },
      true
    ]);
  });

  it("re-reads the effective icon with the seat map refresh button", async () => {
    render(<PlanScreeningPage />);

    await act(async () => {
      const onRefreshRequested = mocks.seatsProps?.onRefreshRequested as
        | (() => Promise<void>)
        | undefined;
      await onRefreshRequested?.();
    });

    expect(mocks.refetchPlanScreeningDetail).toHaveBeenCalledTimes(1);
    expect(mocks.refetchEffectiveSeatIcon).toHaveBeenCalledTimes(1);
  });
  describe("customer screen", () => {
    const originalApi = window.api;
    const originalHash = window.location.hash;
    let customerDataHandler: ((payload: unknown) => void) | undefined;
    const sendCustomerData = vi.fn();

    beforeEach(() => {
      customerDataHandler = undefined;
      sendCustomerData.mockReset();
      window.api = {
        sendCustomerData,
        openCustomerScreen: vi.fn(),
        closeCustomerScreen: vi.fn(),
        sendSeatUpdate: vi.fn(),
        onCustomerData: (cb: (payload: unknown) => void) => {
          customerDataHandler = cb;
          return () => undefined;
        },
        onSeatSync: () => () => undefined,
        onQrSync: () => () => undefined,
        onThemeUpdate: () => () => undefined,
        requestTheme: vi.fn(),
        sendQrClose: vi.fn(),
        requestCustomerInit: vi.fn()
      } as unknown as typeof window.api;
    });

    afterEach(() => {
      window.api = originalApi;
      window.location.hash = originalHash;
    });

    it("sends the effective icon to the customer screen with the screening data", async () => {
      render(<PlanScreeningPage />);

      await waitFor(() =>
        expect(sendCustomerData).toHaveBeenLastCalledWith(
          expect.objectContaining({ soldIconUrl: ICON })
        )
      );
    });

    it("customer screen shows the icon received over IPC without calling the API itself", async () => {
      window.location.hash = "#/plan-screening/410078?view=customer";

      render(<PlanScreeningPage />);

      // Màn hình khách không tự gọi API icon; sơ đồ ghế chỉ có khi đã nhận dữ liệu suất qua IPC.
      expect(mocks.effectiveSeatIconArgs.at(-1)?.[1]).toBe(false);

      act(() => {
        customerDataHandler?.({
          data: mocks.planData,
          seatTypes: [],
          orders: [],
          soldIconUrl: ICON
        });
      });
      await waitFor(() => expect(mocks.seatsProps?.soldIconUrl).toBe(ICON));

      // Màn bán vé không có icon (hoặc bản cũ không gửi trường này) ⇒ giao diện mặc định.
      act(() => {
        customerDataHandler?.({ data: mocks.planData, seatTypes: [], orders: [] });
      });
      await waitFor(() => expect(mocks.seatsProps?.soldIconUrl).toBeNull());
    });

    it("shows the developer credit only on the customer screen", () => {
      const { unmount } = render(<PlanScreeningPage />);
      expect(document.querySelector("[data-testid='customer-screen-credit']")).toBeNull();
      unmount();

      window.location.hash = "#/plan-screening/410078?view=customer";
      render(<PlanScreeningPage />);
      act(() => {
        customerDataHandler?.({ data: mocks.planData, seatTypes: [], orders: [] });
      });
      expect(document.querySelector("[data-testid='customer-screen-credit']")?.textContent).toBe(
        "Phát triển bởi Nguyễn Cảnh Hưng"
      );
    });
  });
});
