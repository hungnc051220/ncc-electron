import Legend from "@renderer/components/Legend";
import { useSeatIconImage } from "@renderer/hooks/seatIconConfigs/useSeatIconImage";
import { useSeatTypes } from "@renderer/hooks/seatTypes/useSeatTypes";
import { cn, resolveOrderPaymentStatus } from "@renderer/lib/utils";
import {
  ListSeat,
  OrderResponseProps,
  OrderStatus,
  PaymentStatus,
  PlanScreeningDetailProps,
  ScreenMode,
  SeatTypeProps
} from "@shared/types";
import { Button } from "antd";
import dayjs from "dayjs";
import { SyncOutlined } from "@ant-design/icons";
import {
  Dispatch,
  ReactNode,
  SetStateAction,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState
} from "react";
import { useNavigate, useSearchParams } from "react-router";
import Selecto from "react-selecto";
import Seat from "./Seat";
import { fitSeatSize, SEAT_COLUMN_GAP } from "./seatLayout";
import TooltipFloating from "./TooltipFloating";
import {
  buildCancelOrderSelection,
  buildSeatOrderMap,
  CancelOrderSelection,
  findSeatOrder,
  isOrderCancellable
} from "./cancelOrderSelection";

type TooltipPosition = {
  x: number;
  y: number;
};

interface SeatsProps {
  data?: PlanScreeningDetailProps;
  orders?: OrderResponseProps[];
  currentPlanScreeningId?: number;
  seatTypes?: SeatTypeProps[];
  selectedSeats: ListSeat[];
  selectingSeatsByOther?: Record<string, string>;
  pendingSelectedSeatKeys?: string[];
  conflictedSelectedSeatKeys?: string[];
  setSelectedSeats: Dispatch<SetStateAction<ListSeat[]>>;
  cancelMode?: boolean;
  isCustomerView?: boolean;
  screenMode?: ScreenMode;
  maxSelectableSeats?: number;
  onSelectionLimitReached?: () => void;
  syncedSelectedFloor?: number | null;
  onSelectedFloorChange?: (floor: number) => void;
  onRefreshRequested?: () => Promise<void> | void;
  isRefreshLoading?: boolean;
  selectionMode?: "default" | "emptyOnly";
  restrictedSeatKeys?: string[];
  spotlightSeatKeys?: string[];
  cancelOrderSelection?: CancelOrderSelection | null;
  onCancelOrderSelectionChange?: (selection: CancelOrderSelection | null) => void;
  onIncompleteCancelOrder?: () => void;
  /** Ảnh icon hiệu lực của ghế đã bán (`GET /seat-icon-configs/effective`); không truyền = giao diện mặc định. */
  soldIconUrl?: string | null;
  /** Nội dung dưới sơ đồ ghế (vd. Bottom Action Bar), dùng chung lớp nền với header và sơ đồ ghế. */
  footer?: ReactNode;
}

const getSeatUniqueKey = (seat: ListSeat): string => {
  return `${seat.floor}-${seat.seat}`;
};

const Seats = ({
  data,
  orders,
  currentPlanScreeningId,
  seatTypes,
  selectedSeats,
  selectingSeatsByOther,
  pendingSelectedSeatKeys,
  conflictedSelectedSeatKeys,
  setSelectedSeats,
  cancelMode,
  isCustomerView,
  screenMode = "normal",
  maxSelectableSeats,
  onSelectionLimitReached,
  syncedSelectedFloor,
  onSelectedFloorChange,
  onRefreshRequested,
  isRefreshLoading,
  selectionMode = "default",
  restrictedSeatKeys,
  spotlightSeatKeys,
  cancelOrderSelection,
  onCancelOrderSelectionChange,
  onIncompleteCancelOrder,
  soldIconUrl,
  footer
}: SeatsProps) => {
  const navigate = useNavigate();
  const [searchParams] = useSearchParams();
  const seatContainerRef = useRef<HTMLDivElement>(null);
  const selectoRef = useRef<Selecto>(null);
  const isSelectingRef = useRef(false);
  const mainContainerRef = useRef<HTMLDivElement>(null);
  const [seatSize, setSeatSize] = useState<number | null>(null);
  const [userSelectedFloor, setUserSelectedFloor] = useState<number | null>(null);
  const [hoverSeat, setHoverSeat] = useState<ListSeat | null>(null);
  const [tooltipPos, setTooltipPos] = useState<TooltipPosition | null>(null);
  const [visible, setVisible] = useState(false);
  const { data: seatTypesResponse } = useSeatTypes({ current: 1, pageSize: 1000 });

  const hoverTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const returnTo = searchParams.get("returnTo");
  // Nạp trước ảnh một lần cho cả sơ đồ (kể cả khi đang hủy vé để quay lại không phải chờ). Chỉ bật icon khi
  // ảnh đã tải xong; ảnh lỗi ⇒ toàn bộ sơ đồ giữ giao diện mặc định. Chế độ hủy vé luôn dùng giao diện cũ.
  const soldIconStatus = useSeatIconImage(soldIconUrl);
  const activeSoldIconUrl =
    !cancelMode && soldIconUrl && soldIconStatus === "loaded" ? soldIconUrl : null;

  const seats = data?.listSeats;
  const resolvedSeatTypes = useMemo(
    () => seatTypes || seatTypesResponse?.data || [],
    [seatTypes, seatTypesResponse]
  );
  const restrictedSeatKeySet = useMemo(
    () => new Set(restrictedSeatKeys || []),
    [restrictedSeatKeys]
  );
  const spotlightSeatKeySet = useMemo(() => new Set(spotlightSeatKeys || []), [spotlightSeatKeys]);
  const hasSeatSpotlight = spotlightSeatKeySet.size > 0;
  const hasCancelSpotlight = cancelMode && Boolean(cancelOrderSelection?.seatKeys.length);
  const selectedSeatKeySet = useMemo(
    () => new Set(selectedSeats.map((seat) => getSeatUniqueKey(seat))),
    [selectedSeats]
  );
  const selectedSeatKeySetRef = useRef(selectedSeatKeySet);

  useLayoutEffect(() => {
    selectedSeatKeySetRef.current = selectedSeatKeySet;
  }, [selectedSeatKeySet]);

  useEffect(() => {
    setSelectedSeats([]);
    onCancelOrderSelectionChange?.(null);
  }, [cancelMode, onCancelOrderSelectionChange, setSelectedSeats]);

  useEffect(() => {
    if (selectedSeats.length === 0) {
      return;
    }

    const handlePointerDownOutsideSeats = (event: PointerEvent) => {
      const target = event.target;

      if (!(target instanceof HTMLElement)) {
        return;
      }

      if (
        target.closest(".selectable-seat") ||
        target.closest(".selecto-selection") ||
        target.closest('[data-seat-selection-ignore="true"]') ||
        target.closest(
          'button, [role="button"], a, input, textarea, select, label, .ant-btn, .ant-checkbox-wrapper, .ant-select, .ant-select-dropdown, .ant-picker, .ant-picker-dropdown, .ant-dropdown, .ant-modal-root'
        )
      ) {
        return;
      }

      setSelectedSeats([]);
      onCancelOrderSelectionChange?.(null);
    };

    document.addEventListener("pointerdown", handlePointerDownOutsideSeats);

    return () => {
      document.removeEventListener("pointerdown", handlePointerDownOutsideSeats);
    };
  }, [onCancelOrderSelectionChange, selectedSeats.length, setSelectedSeats]);

  const canSelectSeat = useCallback(
    (seat: ListSeat) => {
      const seatUniqueKey = getSeatUniqueKey(seat);

      if (seat.type === 12) return false;

      if (selectionMode === "emptyOnly") {
        return seat.status !== 1 && seat.isHold !== 1;
      }

      // --- Nếu đang ở chế độ hủy ---
      if (cancelMode) {
        // Chỉ ghế đã bán mới được hủy, ghế giữ chỗ không đi qua luồng hủy vé.
        if (seat.status !== 1 || seat.isHold === 1) return false;

        // 🎫 Màn giấy mời
        if (screenMode === "invitation") {
          return seat.isInvitation === 1;
        }

        // 📄 Màn hợp đồng
        if (screenMode === "contract") {
          return (
            seat.isContract === 1 &&
            (restrictedSeatKeySet.size === 0 || restrictedSeatKeySet.has(seatUniqueKey))
          );
        }

        // 🎟 Màn bán vé thường
        return seat.isInvitation !== 1 && seat.isContract !== 1;
      }

      // --- Nếu đang bán vé ---
      // Ghế hợp đồng chỉ được thao tác khi bật chế độ hủy vé
      if (seat.isContract === 1) {
        return false;
      }

      // Ghế đã có đơn thì disable
      if (seat.status === 1 && seat.isHold !== 1) {
        // 🎫 Giấy mời: cho phép chọn ghế invitation
        if (screenMode === "invitation" && seat.isInvitation === 1) {
          return true;
        }

        // 📄 Hợp đồng: cho phép chọn ghế contract
        if (screenMode === "contract" && seat.isContract === 1) {
          return true;
        }

        return false;
      }

      return true;
    },
    [cancelMode, restrictedSeatKeySet, screenMode, selectionMode]
  );

  const blockedOnlineSeatKeySet = useMemo(() => {
    const parseSeatIndexes = (value: string | undefined, floor: number) =>
      (value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean)
        .map((seatIndex) => `${floor}-${seatIndex}`);

    return new Set([
      ...parseSeatIndexes(data?.noOnlineChairF1, 1),
      ...parseSeatIndexes(data?.noOnlineChairF2, 2),
      ...parseSeatIndexes(data?.noOnlineChairF3, 3)
    ]);
  }, [data?.noOnlineChairF1, data?.noOnlineChairF2, data?.noOnlineChairF3]);

  const isSeatBlockedOnline = useCallback(
    (seat: ListSeat) => blockedOnlineSeatKeySet.has(getSeatUniqueKey(seat)),
    [blockedOnlineSeatKeySet]
  );

  // Tính toán số tầng có sẵn
  const availableFloors = useMemo(() => {
    const floors = new Set<number>();
    seats?.forEach((row) => {
      row.forEach((seat) => {
        if (seat.floor) {
          floors.add(seat.floor);
        }
      });
    });
    return Array.from(floors).sort((a, b) => a - b);
  }, [seats]);

  const selectedFloor = useMemo(() => {
    if (availableFloors.length === 0) return 1;
    if (typeof syncedSelectedFloor === "number" && availableFloors.includes(syncedSelectedFloor)) {
      return syncedSelectedFloor;
    }
    if (userSelectedFloor && availableFloors.includes(userSelectedFloor)) {
      return userSelectedFloor;
    }
    return availableFloors[0];
  }, [availableFloors, userSelectedFloor, syncedSelectedFloor]);

  useEffect(() => {
    onSelectedFloorChange?.(selectedFloor);
  }, [onSelectedFloorChange, selectedFloor]);

  const filteredSeats = useMemo(() => {
    if (!seats) return [];
    return seats
      .map((row) => row.filter((seat) => seat.floor === selectedFloor))
      .filter((row) => row.length > 0);
  }, [seats, selectedFloor]);

  const seatOrderMap = useMemo(
    () => buildSeatOrderMap(orders, currentPlanScreeningId),
    [currentPlanScreeningId, orders]
  );

  const hoverSeatOrder = useMemo(() => {
    if (!hoverSeat) return undefined;

    return (
      seatOrderMap[`${hoverSeat.floor}-${hoverSeat.seat}`] ||
      seatOrderMap[`${hoverSeat.floor}-code:${hoverSeat.code}`]
    );
  }, [hoverSeat, seatOrderMap]);

  const pendingPaymentSeatKeySet = useMemo(() => {
    const pendingSeatKeys = new Set<string>();

    const splitSeats = (value?: string) =>
      (value ?? "")
        .split(",")
        .map((item) => item.trim())
        .filter(Boolean);

    orders?.forEach((order) => {
      const paymentStatusId = resolveOrderPaymentStatus(order);
      const isPendingPaymentOrder =
        order.orderStatusId === OrderStatus.PENDING && paymentStatusId === PaymentStatus.PENDING;

      if (!isPendingPaymentOrder) return;

      order.items?.forEach((item) => {
        if (currentPlanScreeningId && item.planScreenId !== currentPlanScreeningId) {
          return;
        }

        [1, 2, 3].forEach((floor) => {
          const indexKey = `listChairIndexF${floor}` as
            | "listChairIndexF1"
            | "listChairIndexF2"
            | "listChairIndexF3";
          const valueKey = `listChairValueF${floor}` as
            | "listChairValueF1"
            | "listChairValueF2"
            | "listChairValueF3";

          splitSeats(item[indexKey]).forEach((seatIndex) => {
            pendingSeatKeys.add(`${floor}-${seatIndex}`);
          });

          splitSeats(item[valueKey]).forEach((seatValue) => {
            pendingSeatKeys.add(`${floor}-code:${seatValue}`);
          });
        });
      });
    });

    return pendingSeatKeys;
  }, [currentPlanScreeningId, orders]);

  const seatTypeColorMap = useMemo(
    () => new Map(resolvedSeatTypes.map((item) => [item.id, item.color || "#8f8f8f"] as const)),
    [resolvedSeatTypes]
  );

  const seatTypeLegends = useMemo(() => {
    const excludeKeywords = ["đang chọn", "giữ chỗ", "đã bán", "mời", "hợp đồng"];
    const usedPositionIds = new Set<number>();

    seats?.forEach((row) => {
      row.forEach((seat) => {
        if (seat.positionId) {
          usedPositionIds.add(seat.positionId);
        }
      });
    });

    return resolvedSeatTypes.filter((item) => {
      if (!item.isSeat) return false;
      if (!usedPositionIds.has(item.id)) return false;
      const normalizedName = item.name?.toLowerCase() || "";
      return !excludeKeywords.some((keyword) => normalizedName.includes(keyword));
    });
  }, [resolvedSeatTypes, seats]);

  const seatSummary = useMemo(() => {
    const allSeats =
      seats?.flat().filter((seat) => {
        return seat.type !== 12;
      }) || [];

    const totalSeats = allSeats.length;
    const soldSeats = allSeats.filter((seat) => {
      return (
        seat.status === 1 && seat.isHold !== 1 && seat.isInvitation !== 1 && seat.isContract !== 1
      );
    }).length;
    const contractSeats = allSeats.filter((seat) => seat.isContract === 1).length;
    const invitationSeats = allSeats.filter((seat) => seat.isInvitation === 1).length;

    return {
      totalSeats,
      soldSeats,
      contractSeats,
      invitationSeats
    };
  }, [seats]);

  const summaryCards = useMemo(
    () => [
      {
        key: "sold",
        label: "Ghế đã bán",
        value: seatSummary.soldSeats,
        className:
          "border-rose-200/90 bg-rose-50/80 text-rose-700 dark:border-rose-400/20 dark:bg-rose-500/10 dark:text-rose-200"
      },
      {
        key: "contract",
        label: "Ghế HĐ",
        value: seatSummary.contractSeats,
        className:
          "border-amber-200/90 bg-amber-50/80 text-amber-700 dark:border-amber-400/20 dark:bg-amber-500/10 dark:text-amber-200"
      },
      {
        key: "invitation",
        label: "Ghế mời",
        value: seatSummary.invitationSeats,
        className:
          "border-red-200/90 bg-red-50/80 text-red-700 dark:border-red-400/20 dark:bg-red-500/10 dark:text-red-200"
      }
    ],
    [seatSummary.contractSeats, seatSummary.invitationSeats, seatSummary.soldSeats]
  );
  const seatMap = useMemo(() => {
    const map: Record<string, ListSeat> = {};
    seats?.forEach((row) => {
      row.forEach((seat) => {
        if (canSelectSeat(seat)) {
          const uniqueKey = getSeatUniqueKey(seat);
          map[uniqueKey] = seat;
        }
      });
    });
    return map;
  }, [seats, canSelectSeat]);
  const seatMapRef = useRef(seatMap);

  const selectingSeatKeysByOther = useMemo(
    () => new Set(Object.keys(selectingSeatsByOther || {})),
    [selectingSeatsByOther]
  );
  const selectingSeatKeysByOtherRef = useRef(selectingSeatKeysByOther);

  useLayoutEffect(() => {
    seatMapRef.current = seatMap;
    selectingSeatKeysByOtherRef.current = selectingSeatKeysByOther;
  }, [seatMap, selectingSeatKeysByOther]);
  const pendingSelectedSeatKeySet = useMemo(
    () => new Set(pendingSelectedSeatKeys || []),
    [pendingSelectedSeatKeys]
  );
  const conflictedSelectedSeatKeySet = useMemo(
    () => new Set(conflictedSelectedSeatKeys || []),
    [conflictedSelectedSeatKeys]
  );

  const handleSelectSeat = useCallback(
    (seat: ListSeat) => {
      const seatUniqueKey = getSeatUniqueKey(seat);
      if (
        selectingSeatKeysByOtherRef.current.has(seatUniqueKey) &&
        !selectedSeatKeySetRef.current.has(seatUniqueKey)
      ) {
        return;
      }

      if (cancelMode) {
        if (screenMode === "contract") {
          setSelectedSeats((prev) => {
            const isAlreadySelected = prev.some(
              (selectedSeat) => getSeatUniqueKey(selectedSeat) === seatUniqueKey
            );

            return isAlreadySelected
              ? prev.filter((selectedSeat) => getSeatUniqueKey(selectedSeat) !== seatUniqueKey)
              : [...prev, seat];
          });
          return;
        }

        const order = findSeatOrder(seat, seatOrderMap);
        if (!order || !isOrderCancellable(order) || !currentPlanScreeningId || !seats) {
          onIncompleteCancelOrder?.();
          return;
        }

        const selection = buildCancelOrderSelection({
          order,
          seats: seats.flat(),
          planScreeningId: currentPlanScreeningId,
          directSeatKey: seatUniqueKey
        });

        if (!selection.isComplete) {
          onIncompleteCancelOrder?.();
          return;
        }

        onCancelOrderSelectionChange?.(selection);
        setSelectedSeats(selection.seats);
        return;
      }

      setSelectedSeats((prev) => {
        const isAlreadySelected = prev.find((s) => getSeatUniqueKey(s) === seatUniqueKey);
        if (isAlreadySelected) {
          return prev.filter((s) => getSeatUniqueKey(s) !== seatUniqueKey);
        }

        if (maxSelectableSeats && prev.length >= maxSelectableSeats) {
          onSelectionLimitReached?.();
          return prev;
        }

        return [...prev, seat];
      });
    },
    [
      cancelMode,
      currentPlanScreeningId,
      maxSelectableSeats,
      onCancelOrderSelectionChange,
      onIncompleteCancelOrder,
      onSelectionLimitReached,
      seatOrderMap,
      seats,
      screenMode,
      setSelectedSeats
    ]
  );

  const handleSelectoSelect = useCallback(
    (e: { added: (HTMLElement | SVGElement)[]; removed: (HTMLElement | SVGElement)[] }) => {
      isSelectingRef.current = true;

      setSelectedSeats((prev) => {
        const currentSeatMap = seatMapRef.current;
        const currentSelectingSeatKeysByOther = selectingSeatKeysByOtherRef.current;
        const newSelected = new Set(prev.map((s) => getSeatUniqueKey(s)));
        let hasReachedLimit = false;

        // Thêm ghế mới
        e.added.forEach((el) => {
          const uniqueKey = el.getAttribute("data-seat-unique-key");
          if (
            uniqueKey &&
            currentSeatMap[uniqueKey] &&
            !newSelected.has(uniqueKey) &&
            !currentSelectingSeatKeysByOther.has(uniqueKey)
          ) {
            if (maxSelectableSeats && newSelected.size >= maxSelectableSeats) {
              hasReachedLimit = true;
              return;
            }
            newSelected.add(uniqueKey);
          }
        });

        // Xóa ghế bị bỏ chọn
        e.removed.forEach((el) => {
          const uniqueKey = el.getAttribute("data-seat-unique-key");
          if (uniqueKey) {
            newSelected.delete(uniqueKey);
          }
        });

        // Convert back to array
        const nextSelected = Array.from(newSelected)
          .map((uniqueKey) => currentSeatMap[uniqueKey])
          .filter(Boolean);

        if (hasReachedLimit) {
          onSelectionLimitReached?.();
        }

        return nextSelected;
      });

      setTimeout(() => {
        isSelectingRef.current = false;
      }, 100);
    },
    [maxSelectableSeats, onSelectionLimitReached, setSelectedSeats]
  );

  const calculateSeatSize = useCallback(() => {
    const container = seatContainerRef.current;
    if (!container || !seats) return null;

    const usableWidth = Math.floor(container.clientWidth);
    const usableHeight = Math.floor(container.clientHeight);
    if (!usableWidth || !usableHeight) return null;

    // ===== Tính rows & seats max =====
    let maxRows = 0;
    let maxSeatsPerRow = 0;

    availableFloors.forEach((floor) => {
      const floorSeats = seats
        .map((row) => row.filter((s) => s.floor === floor))
        .filter((row) => row.length);

      maxRows = Math.max(maxRows, floorSeats.length);

      floorSeats.forEach((row) => {
        maxSeatsPerRow = Math.max(maxSeatsPerRow, row.length);
      });
    });

    if (!maxRows || !maxSeatsPerRow) return null;

    return fitSeatSize(usableWidth, usableHeight, maxRows, maxSeatsPerRow);
  }, [seats, availableFloors]);

  // Tính toán kích thước ghế tự động để fit vào màn hình
  // Tính dựa trên tầng có nhiều ghế nhất để đảm bảo tất cả tầng đều fit và nhất quán

  useLayoutEffect(() => {
    const container = seatContainerRef.current;
    if (!container) return;

    let frameId: number | null = null;

    const updateSeatSize = () => {
      const nextSeatSize = calculateSeatSize();
      if (!nextSeatSize) return;

      setSeatSize((prev) => (prev === nextSeatSize ? prev : nextSeatSize));
    };

    const runFit = () => {
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }

      frameId = requestAnimationFrame(() => {
        updateSeatSize();
        frameId = null;
      });
    };

    const observer = new ResizeObserver(runFit);

    observer.observe(container);

    updateSeatSize();

    return () => {
      observer.disconnect();
      if (frameId !== null) {
        cancelAnimationFrame(frameId);
      }
    };
  }, [calculateSeatSize]);

  const handleHover = useCallback((seat: ListSeat, e: React.MouseEvent<HTMLDivElement>) => {
    if (seat.type === 12) return;

    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }

    const rect = e.currentTarget.getBoundingClientRect();
    const anchorX = rect.left + rect.width / 2;
    const anchorY = rect.top + rect.height / 2;

    hoverTimeoutRef.current = setTimeout(() => {
      setHoverSeat(seat);
      setTooltipPos({ x: anchorX, y: anchorY });
      setVisible(true);
    }, 500);
  }, []);

  const handleLeave = useCallback(() => {
    if (hoverTimeoutRef.current) {
      clearTimeout(hoverTimeoutRef.current);
    }
    setVisible(false);
    setHoverSeat(null);
  }, []);

  // Render seats với useMemo để tránh re-render không cần thiết
  const renderedSeats = useMemo(() => {
    if (seatSize === null) return null;

    return filteredSeats?.map((item, index) => (
      <div
        key={index}
        className="flex items-center justify-center seat-row"
        style={{ columnGap: `${SEAT_COLUMN_GAP}px`, height: `${seatSize}px` }}
      >
        <div
          className="text-trunks dark:text-white font-medium flex items-center justify-center"
          style={{
            width: `${seatSize}px`,
            height: `${seatSize}px`,
            fontSize: `${Math.max(12, seatSize * 0.3)}px`
          }}
        >
          {item[4]?.code?.charAt(0) || ""}
        </div>
        {item.map((seat) => {
          const seatUniqueKey = getSeatUniqueKey(seat);
          const isSpotlighted = hasSeatSpotlight && spotlightSeatKeySet.has(seatUniqueKey);
          const isCancelRelated = Boolean(cancelOrderSelection?.seatKeys.includes(seatUniqueKey));
          const isDimmed =
            (hasSeatSpotlight && cancelMode && !isSpotlighted) ||
            (hasCancelSpotlight && !isCancelRelated);
          const isBlockedOnline = isSeatBlockedOnline(seat);
          const isPendingPayment =
            pendingPaymentSeatKeySet.has(seatUniqueKey) ||
            pendingPaymentSeatKeySet.has(`${seat.floor}-code:${seat.code}`);
          return (
            <Seat
              key={seat.seat}
              seat={seat}
              isSelected={selectedSeatKeySet.has(seatUniqueKey)}
              isPendingPayment={isPendingPayment}
              isSelectingByOther={selectingSeatKeysByOther.has(seatUniqueKey)}
              isSelectionPending={pendingSelectedSeatKeySet.has(seatUniqueKey)}
              isSelectionConflicted={conflictedSelectedSeatKeySet.has(seatUniqueKey)}
              onSelect={handleSelectSeat}
              size={seatSize}
              canSelect={canSelectSeat(seat)}
              isBlockedOnline={isBlockedOnline}
              seatColor={seat.positionId ? seatTypeColorMap.get(seat.positionId) : undefined}
              seatUniqueKey={seatUniqueKey}
              isDimmed={isDimmed}
              isSpotlighted={isSpotlighted}
              isCancelRelated={cancelMode && isCancelRelated}
              isCancelPrimary={cancelMode && cancelOrderSelection?.directSeatKey === seatUniqueKey}
              onHover={handleHover}
              onLeave={handleLeave}
              soldIconUrl={activeSoldIconUrl}
            />
          );
        })}
        <div
          className="text-trunks dark:text-white font-medium flex items-center justify-center"
          style={{
            width: `${seatSize}px`,
            height: `${seatSize}px`,
            fontSize: `${Math.max(12, seatSize * 0.3)}px`
          }}
        >
          {item[4]?.code?.charAt(0) || ""}
        </div>
      </div>
    ));
  }, [
    filteredSeats,
    selectedSeatKeySet,
    handleSelectSeat,
    seatSize,
    canSelectSeat,
    cancelMode,
    hasSeatSpotlight,
    hasCancelSpotlight,
    isSeatBlockedOnline,
    cancelOrderSelection,
    seatTypeColorMap,
    handleHover,
    handleLeave,
    pendingPaymentSeatKeySet,
    selectingSeatKeysByOther,
    pendingSelectedSeatKeySet,
    conflictedSelectedSeatKeySet,
    spotlightSeatKeySet,
    activeSoldIconUrl
  ]);

  if (!data) return null;

  return (
    <div className="relative flex-1 flex flex-col h-full overflow-hidden text-black dark:text-white">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-app-bg" />
        <div className="absolute inset-0 bg-[linear-gradient(155deg,rgba(244,250,246,0.97),rgba(229,240,233,0.9)_34%,rgba(213,227,218,0.84)_100%)] dark:bg-[linear-gradient(145deg,#050609_0%,#101116_36%,#19181b_68%,#06070a_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_20%,rgba(59,130,246,0.08),transparent_24%),radial-gradient(circle_at_84%_16%,rgba(16,185,129,0.12),transparent_24%),radial-gradient(circle_at_52%_78%,rgba(34,197,94,0.08),transparent_26%)] dark:bg-[radial-gradient(ellipse_at_50%_-12%,rgba(245,213,148,0.18),transparent_42%),radial-gradient(ellipse_at_12%_18%,rgba(148,163,184,0.12),transparent_30%),radial-gradient(ellipse_at_88%_22%,rgba(217,119,6,0.1),transparent_34%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.18),rgba(255,255,255,0.04)_34%,rgba(255,255,255,0)_100%)] dark:bg-[linear-gradient(180deg,rgba(255,244,214,0.07),rgba(255,255,255,0.014)_30%,rgba(0,0,0,0.18)_100%)]" />
        <div className="absolute inset-0 opacity-18 bg-[linear-gradient(rgba(71,85,105,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(71,85,105,0.05)_1px,transparent_1px)] bg-size-[42px_42px] dark:opacity-[0.055] dark:bg-[linear-gradient(rgba(250,240,220,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(250,240,220,0.04)_1px,transparent_1px)]" />
        <div className="absolute -top-10 left-4 h-56 w-56 rounded-full bg-sky-300/26 blur-3xl dark:hidden" />
        <div className="absolute top-10 right-0 h-72 w-72 rounded-full bg-emerald-200/22 blur-3xl dark:hidden" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-green-200/18 blur-3xl dark:hidden" />
        <div className="absolute inset-0 hidden bg-[linear-gradient(112deg,transparent_0%,transparent_28%,rgba(250,240,220,0.085)_45%,transparent_62%,transparent_100%)] dark:block" />
        <div className="absolute inset-0 hidden bg-[radial-gradient(ellipse_at_center,transparent_0%,transparent_46%,rgba(0,0,0,0.64)_100%)] dark:block" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,transparent_56%,rgba(6,18,12,0.1)_100%)] dark:hidden" />
      </div>

      <div className="relative px-2 pt-2" data-seat-selection-ignore="true">
        <div className="rounded-xl border border-green-200/70 bg-white/60 px-3 py-2 shadow-[0_12px_28px_-24px_rgba(15,23,42,0.55)] backdrop-blur-sm dark:border-white/10 dark:bg-slate-950/34">
          <div className="grid grid-cols-[1fr_auto_1fr] items-center gap-2">
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 justify-self-start">
              {summaryCards.map((card) => (
                <div
                  key={card.key}
                  className={cn(
                    "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 xl:py-1 xl:px-3 text-[10px] xl:text-xs font-semibold",
                    card.className
                  )}
                >
                  <span className="whitespace-nowrap">{card.label}:</span>
                  <span className="text-[10px] xl:text-xs font-semibold">
                    {card.value}/{seatSummary.totalSeats}
                  </span>
                </div>
              ))}
            </div>

            <div className="min-w-0 max-w-[42vw] text-center">
              <div className="flex flex-wrap items-center justify-center gap-x-2 gap-y-0.5 text-sm font-semibold uppercase tracking-[0.16em] text-slate-700 dark:text-slate-400">
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300">
                  {dayjs(data.projectTime).format("HH:mm")}
                </span>
                <span className="text-slate-500 dark:text-slate-600">•</span>
                <span>{dayjs(data.projectDate).format("DD/MM/YYYY")}</span>
              </div>
              <p className="truncate text-lg font-bold text-slate-950 dark:text-white xl:text-xl">
                {data.filmInfo.filmName}
              </p>
            </div>

            <div className="flex min-w-0 items-center justify-self-end gap-1.5">
              {availableFloors.length > 1 && (
                <div className="flex shrink-0 items-center rounded-xl border border-slate-200/80 bg-slate-50/80 p-0.5 dark:border-white/10 dark:bg-white/5">
                  {availableFloors.map((floor) => (
                    <button
                      key={floor}
                      type="button"
                      onClick={() => {
                        setUserSelectedFloor(floor);
                        onSelectedFloorChange?.(floor);
                      }}
                      className={cn(
                        "rounded-lg px-2.5 py-1 text-xs font-semibold transition-all",
                        selectedFloor === floor
                          ? "bg-emerald-600 text-white shadow-sm"
                          : "text-slate-600 hover:bg-white hover:text-slate-900 dark:text-slate-300 dark:hover:bg-white/10 dark:hover:text-white"
                      )}
                    >
                      Tầng {floor}
                    </button>
                  ))}
                </div>
              )}

              <Button
                onClick={() => {
                  void onRefreshRequested?.();
                }}
                color="orange"
                variant="filled"
                icon={<SyncOutlined spin={isRefreshLoading} />}
                loading={isRefreshLoading}
                size="small"
                className="px-2.5 text-xs font-semibold"
                iconPlacement="end"
              >
                Phòng {data.roomInfo.name}
              </Button>

              {!isCustomerView && (
                <Button
                  variant="outlined"
                  onClick={() => {
                    sessionStorage.removeItem("lastTotal");
                    if (returnTo) {
                      navigate(returnTo, { replace: true });
                      return;
                    }

                    navigate(-1);
                  }}
                >
                  Đóng
                </Button>
              )}
            </div>
          </div>
        </div>
      </div>

      <div
        ref={mainContainerRef}
        className="relative m-2 pt-1 gap-1.5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-2xl border border-white/28 bg-white/45 p-2 shadow-sm dark:border-white/8 dark:bg-slate-950/38"
      >
        <fieldset className="border-t-3 border-jiren w-2/3 mx-auto">
          <legend className="mx-auto px-3 text-xs xl:text-sm text-trunks dark:text-gray-200 font-bold">
            Màn hình
          </legend>
        </fieldset>

        <div
          className={cn(
            "seat-selecto-drag-area my-2 flex-1 flex justify-center items-center min-h-0 transition-all duration-200",
            hasSeatSpotlight && cancelMode && "relative"
          )}
          ref={seatContainerRef}
        >
          <div
            className="space-y-1 flex flex-col items-center px-2"
            style={{ visibility: seatSize === null ? "hidden" : "visible" }}
          >
            {renderedSeats}
          </div>
        </div>

        <div className="flex flex-wrap justify-center gap-3 shrink-0">
          <Legend color="bg-whis" label="Đang chọn" />
          {activeSoldIconUrl ? (
            <div className="flex items-center gap-2">
              <img
                src={activeSoldIconUrl}
                alt=""
                aria-hidden="true"
                draggable={false}
                className="size-3 xl:size-4 rounded-sm object-cover bg-trunks dark:bg-gray-700"
              />
              <span className="font-bold text-zeno dark:text-gray-200 text-[11px] xl:text-xs">
                Ghế đã bán
              </span>
            </div>
          ) : (
            <Legend color="bg-trunks dark:bg-gray-800" label="Ghế đã bán" />
          )}
          {seatTypeLegends.map((item) => (
            <div key={item.id} className="flex items-center gap-2">
              <div
                className="size-3 xl:size-4 rounded-sm border border-app-border"
                style={{ backgroundColor: item.color || "#8f8f8f" }}
              />
              <span className="font-bold text-zeno dark:text-gray-200 text-[11px] xl:text-xs">
                {item.name}
              </span>
            </div>
          ))}
          {!isCustomerView && (
            <>
              <Legend color="bg-roshi" label="Đang giữ chỗ" />
              <Legend color="bg-orange-500 seat-pending-payment" label="Đang chờ thanh toán" />
              <Legend color="bg-raditz" label="Ghế hợp đồng" />
              <Legend color="bg-red-500" label="Ghế mời" />
              <Legend color="bg-trunks/50 dark:bg-gray-500" label="Không bán online" />
            </>
          )}
        </div>

        {/* React-Selecto với cấu hình tối ưu */}
        {seatSize !== null && !cancelMode && (
          <Selecto
            key={`selecto-${selectedFloor}`}
            ref={selectoRef}
            dragContainer=".seat-selecto-drag-area"
            selectableTargets={[".selectable-seat"]}
            hitRate={0}
            selectByClick={false}
            selectFromInside={true}
            toggleContinueSelect={["shift"]}
            ratio={0}
            onSelectStart={() => {
              isSelectingRef.current = true;
            }}
            onSelect={handleSelectoSelect}
            onSelectEnd={() => {
              setTimeout(() => {
                isSelectingRef.current = false;
              }, 100);
            }}
          />
        )}
      </div>

      {footer}

      {hoverSeat && tooltipPos && (
        <TooltipFloating
          seat={hoverSeat}
          order={hoverSeatOrder}
          currentPlanScreeningId={currentPlanScreeningId}
          position={tooltipPos}
          visible={visible}
          isPendingPayment={
            pendingPaymentSeatKeySet.has(`${hoverSeat.floor}-${hoverSeat.seat}`) ||
            pendingPaymentSeatKeySet.has(`${hoverSeat.floor}-code:${hoverSeat.code}`)
          }
        />
      )}
    </div>
  );
};

export default Seats;
