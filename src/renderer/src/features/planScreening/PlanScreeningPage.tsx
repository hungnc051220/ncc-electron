import { usePlanScreeningDetail } from "@renderer/hooks/planScreenings/usePlanScreeningDetail";
import { useEffectiveSeatIcon } from "@renderer/hooks/seatIconConfigs/useEffectiveSeatIcon";
import { useSeatTypes } from "@renderer/hooks/seatTypes/useSeatTypes";
import { useThemeStore } from "@renderer/store/theme.store";
import {
  isSmartPosCustomerDisplayData,
  ListSeat,
  OrderResponseProps,
  PlanScreeningDetailProps,
  QrState,
  SeatTypeProps
} from "@shared/types";
import SmartPosCustomerView from "@renderer/features/vnpaySpos/components/SmartPosCustomerView";
import { Button, Result, Spin } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useParams } from "react-router";
import Actions from "./components/Actions";
import QrCodeDialog from "./components/QrCodeDialog";
import Seats from "./components/Seats";
import { useOrdersByScreening } from "@renderer/hooks/orders/useOrdersByScreening";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { planScreeningsKeys } from "@renderer/hooks/planScreenings/keys";
import {
  onSocketConnect,
  onOrderCreated,
  onOrderPaymentUpdated,
  onSelectingChairsUpdate,
  onTicketsCancelled,
  onOrderUpdated
} from "@renderer/socket/socket";
import { ordersApi } from "@renderer/api/orders.api";
import { useSelectingChairs } from "@renderer/hooks/orders/useSelectingChairs";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { useQueryClient } from "@tanstack/react-query";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import {
  buildCancelOrderSelection,
  keepCancelOrderStart,
  CancelOrderSelection,
  isOrderCancellable
} from "./components/cancelOrderSelection";
import {
  buildSeatOwnersByKey,
  getLockReleaseDeadline,
  getPendingReleaseRetryDelay,
  getRateLimitDelayMs,
  getSelectionSyncRetryDelay,
  resolveSeatOwnership
} from "./seatSelectionOwnership";
import { useSelectingSeatsSnapshotPolling } from "./useSelectingSeatsSnapshotPolling";

const SELECTION_SYNC_DEBOUNCE_MS = 40;
const OWNERSHIP_STABILIZATION_MS = 250;
const OWNERSHIP_EXPIRY_RECONCILE_GRACE_MS = 250;
const OWNERSHIP_MISSING_RETRY_DELAYS = [150, 300] as const;

const getSeatKey = (seat: ListSeat) => `${seat.floor}-${seat.seat}`;

const getUniqueSeats = (seats: ListSeat[]) => {
  const seenSeatKeys = new Set<string>();

  return seats.filter((seat) => {
    const seatKey = getSeatKey(seat);
    if (seenSeatKeys.has(seatKey)) return false;

    seenSeatKeys.add(seatKey);
    return true;
  });
};

const areSeatKeySetsEqual = (left: Set<string>, right: Set<string>) => {
  if (left.size !== right.size) return false;

  for (const seatKey of left) {
    if (!right.has(seatKey)) return false;
  }

  return true;
};

const reuseSeatKeySetIfEqual = (current: Set<string>, next: Set<string>) =>
  areSeatKeySetsEqual(current, next) ? current : next;

const areSeatOwnerRecordsEqual = (
  current: Record<string, string>,
  next: Record<string, string>
) => {
  const currentKeys = Object.keys(current);
  const nextKeys = Object.keys(next);

  return (
    currentKeys.length === nextKeys.length &&
    currentKeys.every((seatKey) => current[seatKey] === next[seatKey])
  );
};

const waitForDelay = (delay: number) =>
  new Promise<void>((resolve) => {
    window.setTimeout(resolve, delay);
  });

const buildSelectingDto = (planScreenId: number, currentPosName: string, seats: ListSeat[]) => {
  const uniqueSeats = getUniqueSeats(seats);

  return {
    planScreenId,
    posName: currentPosName,
    selectingChairIndexF1: uniqueSeats
      .filter((seat) => seat.floor === 1)
      .map((seat) => seat.seat)
      .join(","),
    selectingChairIndexF2: uniqueSeats
      .filter((seat) => seat.floor === 2)
      .map((seat) => seat.seat)
      .join(","),
    selectingChairIndexF3: uniqueSeats
      .filter((seat) => seat.floor === 3)
      .map((seat) => seat.seat)
      .join(",")
  };
};

const PlanScreeningPage = () => {
  const { id } = useParams();
  const [selectedSeats, setSelectedSeats] = useState<ListSeat[]>([]);
  const [cancelOrderSelection, setCancelOrderSelection] = useState<CancelOrderSelection | null>(
    null
  );
  const [selectingSeatsByOther, setSelectingSeatsByOther] = useState<Record<string, string>>({});
  const [confirmedSelectedSeatKeys, setConfirmedSelectedSeatKeys] = useState<Set<string>>(
    new Set()
  );
  const [conflictedSelectedSeatKeys, setConflictedSelectedSeatKeys] = useState<Set<string>>(
    new Set()
  );
  const conflictedSelectedSeatKeysRef = useRef<Set<string>>(new Set());
  const [isFinalSeatVerificationPending, setIsFinalSeatVerificationPending] = useState(false);
  const [cancelMode, setCancelMode] = useState(false);
  const [selectedFloor, setSelectedFloor] = useState<number | null>(null);
  const [customerData, setCustomerData] = useState<PlanScreeningDetailProps | undefined>(undefined);
  const [customerSeatTypes, setCustomerSeatTypes] = useState<SeatTypeProps[]>([]);
  const [customerOrders, setCustomerOrders] = useState<OrderResponseProps[]>([]);
  const [customerSoldIconUrl, setCustomerSoldIconUrl] = useState<string | null>(null);
  const isCustomerMode = window.location.hash.includes("view=customer");
  const [qrState, setQrState] = useState<QrState>({ isOpen: false });
  const { posName } = useSettingPosStore();
  const queryClient = useQueryClient();
  const { message } = useAntdApp();
  const syncedSelectedSeatsRef = useRef<ListSeat[]>([]);
  const syncedSelectedSeatKeysRef = useRef<Set<string>>(new Set());
  const syncTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const isSelectingSeatsSyncingRef = useRef(false);
  const isSelectingSeatsSyncDisposedRef = useRef(false);
  const desiredSelectedSeatsRef = useRef<ListSeat[]>([]);
  const desiredSelectedSeatKeysRef = useRef<Set<string>>(new Set());
  const selectingSeatsRequestIdRef = useRef(0);
  const selectingSeatsReconcileTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const selectingSeatsExpiryDeadlineByPosRef = useRef<Map<string, number>>(new Map());
  const selectingSeatsExpiryReconcileTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );
  const ownershipVerificationRequestIdRef = useRef(0);
  const ownershipVerificationTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const selectingSeatsRetryAttemptRef = useRef(0);
  const selectingSeatsSyncGenerationRef = useRef(0);
  const runSelectingSeatsSyncRef = useRef<() => Promise<void>>(async () => undefined);
  // Ghế đã bỏ chọn nhưng chưa nhả được trên server ("pending release"): mốc khóa chắc chắn hết TTL theo từng ghế,
  // số lần thử ở chế độ chờ nhả, đã cảnh báo chưa, lỗi gần nhất (429) và yêu cầu chạy lại khi socket kết nối lại.
  const lockReleaseDeadlineBySeatRef = useRef<Map<string, number>>(new Map());
  const pendingReleaseAttemptRef = useRef(0);
  const isPendingReleaseNotifiedRef = useRef(false);
  const lastSelectingSyncErrorRef = useRef<unknown>(null);
  const isSelectingSyncResumeRequestedRef = useRef(false);

  const {
    data,
    isFetching,
    refetch: refetchPlanScreeningDetail
  } = usePlanScreeningDetail(Number(id), isCustomerMode);
  const {
    data: orders,
    isFetching: isFetchingOrders,
    refetch: refetchOrdersByScreening
  } = useOrdersByScreening(Number(id));
  const { data: seatTypesRes } = useSeatTypes({ current: 1, pageSize: 1000 });
  // Icon ghế đã bán của suất: một request theo phim + phòng, backend chọn cấu hình ưu tiên. Màn hình khách không
  // tự gọi API mà nhận đúng icon này qua IPC `sendCustomerData`, nên hai màn luôn hiện giống nhau.
  const { imageUrl: soldIconUrl, refetch: refetchEffectiveSeatIcon } = useEffectiveSeatIcon(
    { filmId: data?.filmId, roomId: data?.roomId },
    !isCustomerMode
  );
  const { mutateAsync: mutateSelectingChairsAsync } = useSelectingChairs();
  const mutateSelectingChairsRef = useRef(mutateSelectingChairsAsync);
  const seatTypes = useMemo(() => seatTypesRes?.data || [], [seatTypesRes]);
  const seatKeyLookup = useMemo(() => {
    const lookup = new Map<string, string>();

    (data?.listSeats || []).forEach((seatRow) => {
      seatRow.forEach((seat) => {
        lookup.set(`${seat.floor}-${seat.rows}:${seat.column}`, `${seat.floor}-${seat.seat}`);
      });
    });

    return lookup;
  }, [data?.listSeats]);

  const parseSelectingSeatIndexes = useCallback(
    (value: string | undefined, floor: number) => {
      const normalizedValue = (value ?? "").trim();
      if (!normalizedValue) return [];

      const rawSeatIndexes = Array.from(normalizedValue.matchAll(/\[([^\]]+)\]/g))
        .map((match) => match[1]?.trim())
        .filter(Boolean);

      const seatIndexes =
        rawSeatIndexes.length > 0
          ? rawSeatIndexes
          : normalizedValue
              .split(",")
              .map((item) => item.trim())
              .filter(Boolean);

      return seatIndexes.map(
        (seatIndex) => seatKeyLookup.get(`${floor}-${seatIndex}`) || `${floor}-${seatIndex}`
      );
    },
    [seatKeyLookup]
  );

  const loadSelectingChairsSnapshot = useCallback(async () => {
    const requestId = ++selectingSeatsRequestIdRef.current;
    const snapshots = await ordersApi.getSelectingChairs(Number(id));

    if (requestId === selectingSeatsRequestIdRef.current) {
      const nextState: Record<string, string> = {};

      snapshots.forEach((snapshot) => {
        if (snapshot.planScreenId !== Number(id) || snapshot.posName === posName) return;

        const seatKeys = [
          ...parseSelectingSeatIndexes(snapshot.selectingChairIndexF1, 1),
          ...parseSelectingSeatIndexes(snapshot.selectingChairIndexF2, 2),
          ...parseSelectingSeatIndexes(snapshot.selectingChairIndexF3, 3)
        ];

        seatKeys.forEach((seatKey) => {
          nextState[seatKey] = snapshot.posName;
        });
      });

      setSelectingSeatsByOther((current) =>
        areSeatOwnerRecordsEqual(current, nextState) ? current : nextState
      );
    }

    return snapshots;
  }, [id, parseSelectingSeatIndexes, posName]);

  const loadSelectingSeatsByOther = useCallback(async () => {
    if (!id || isCustomerMode || !posName) return;

    try {
      await loadSelectingChairsSnapshot();
    } catch (error) {
      console.error("Failed to sync selecting chairs snapshot:", error);
    }
  }, [id, isCustomerMode, loadSelectingChairsSnapshot, posName]);

  const loadOwnSelectingSeatsSnapshot = useCallback(async () => {
    if (!id || isCustomerMode || !posName) return [];

    const snapshots = await loadSelectingChairsSnapshot();
    // BE trả mỗi ghế đang chọn là một mục riêng (một key Redis cho mỗi ghế), nên phải gộp mọi mục của máy này.
    // Chỉ lấy mục đầu tiên sẽ làm máy "quên" các ghế còn lại: không bao giờ nhả chúng và gửi add trùng (400).
    const ownSnapshots = snapshots.filter(
      (snapshot) => snapshot.planScreenId === Number(id) && snapshot.posName === posName
    );

    if (ownSnapshots.length === 0) return [];

    const ownSeatKeys = ownSnapshots.flatMap((ownSnapshot) => [
      ...parseSelectingSeatIndexes(ownSnapshot.selectingChairIndexF1, 1),
      ...parseSelectingSeatIndexes(ownSnapshot.selectingChairIndexF2, 2),
      ...parseSelectingSeatIndexes(ownSnapshot.selectingChairIndexF3, 3)
    ]);

    const uniqueSeatKeys = Array.from(new Set(ownSeatKeys));
    const seatMap = new Map(
      (data?.listSeats || []).flat().map((seat) => [`${seat.floor}-${seat.seat}`, seat])
    );

    return uniqueSeatKeys
      .map((seatKey) => seatMap.get(seatKey))
      .filter((seat): seat is ListSeat => Boolean(seat));
  }, [
    data?.listSeats,
    id,
    isCustomerMode,
    loadSelectingChairsSnapshot,
    parseSelectingSeatIndexes,
    posName
  ]);

  const removeLocalSelectedSeats = useCallback((seatKeys: Set<string>) => {
    if (seatKeys.size === 0) return;

    const nextDesiredSeats = desiredSelectedSeatsRef.current.filter(
      (seat) => !seatKeys.has(getSeatKey(seat))
    );

    desiredSelectedSeatsRef.current = nextDesiredSeats;
    desiredSelectedSeatKeysRef.current = new Set(nextDesiredSeats.map((seat) => getSeatKey(seat)));

    setSelectedSeats((current) => {
      const next = current.filter((seat) => !seatKeys.has(getSeatKey(seat)));
      return next.length === current.length ? current : next;
    });
    setConfirmedSelectedSeatKeys((current) => {
      const next = new Set(current);
      seatKeys.forEach((seatKey) => next.delete(seatKey));
      return reuseSeatKeySetIfEqual(current, next);
    });
    const nextConflictedSeatKeys = new Set(conflictedSelectedSeatKeysRef.current);
    seatKeys.forEach((seatKey) => nextConflictedSeatKeys.delete(seatKey));
    conflictedSelectedSeatKeysRef.current = nextConflictedSeatKeys;
    setConflictedSelectedSeatKeys((current) =>
      reuseSeatKeySetIfEqual(current, nextConflictedSeatKeys)
    );
  }, []);

  const verifyCurrentSelectedSeatsOwnership = useCallback(
    async ({
      retryDelays = OWNERSHIP_MISSING_RETRY_DELAYS,
      notifyOnError = true
    }: {
      retryDelays?: readonly number[];
      notifyOnError?: boolean;
    } = {}) => {
      if (!id || isCustomerMode || !posName) return false;

      const targetSeats = getUniqueSeats(desiredSelectedSeatsRef.current);
      const targetSeatKeys = new Set(targetSeats.map((seat) => getSeatKey(seat)));

      if (targetSeats.length === 0) {
        setConfirmedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));
        setConflictedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));
        return false;
      }

      const requestId = ++ownershipVerificationRequestIdRef.current;
      const syncGeneration = selectingSeatsSyncGenerationRef.current;
      let lastResolution: ReturnType<typeof resolveSeatOwnership> | undefined;
      let lastOwnersBySeat: ReturnType<typeof buildSeatOwnersByKey> | undefined;

      try {
        for (let attempt = 0; attempt <= retryDelays.length; attempt += 1) {
          try {
            const snapshots = await loadSelectingChairsSnapshot();

            if (
              requestId !== ownershipVerificationRequestIdRef.current ||
              syncGeneration !== selectingSeatsSyncGenerationRef.current ||
              !areSeatKeySetsEqual(targetSeatKeys, desiredSelectedSeatKeysRef.current)
            ) {
              return false;
            }

            lastOwnersBySeat = buildSeatOwnersByKey(
              snapshots,
              Number(id),
              parseSelectingSeatIndexes
            );
            lastResolution = resolveSeatOwnership(targetSeatKeys, lastOwnersBySeat, posName);
            const needsConflictStabilization =
              attempt === 0 &&
              Array.from(targetSeatKeys).some((seatKey) =>
                conflictedSelectedSeatKeysRef.current.has(seatKey)
              );

            if (
              lastResolution.conflictedSeatKeys.size > 0 ||
              (lastResolution.missingSeatKeys.size === 0 && !needsConflictStabilization) ||
              attempt === retryDelays.length
            ) {
              break;
            }
          } catch (error) {
            if (attempt === retryDelays.length) {
              throw error;
            }
          }

          await waitForDelay(retryDelays[attempt]);
        }

        if (!lastResolution || !lastOwnersBySeat) return false;

        const rejectedSeatKeys = new Set([
          ...lastResolution.conflictedSeatKeys,
          ...lastResolution.missingSeatKeys
        ]);

        const nextConfirmedSeatKeys = new Set(lastResolution.confirmedSeatKeys);
        const nextConflictedSeatKeys = new Set(lastResolution.conflictedSeatKeys);
        setConfirmedSelectedSeatKeys((current) =>
          reuseSeatKeySetIfEqual(current, nextConfirmedSeatKeys)
        );
        conflictedSelectedSeatKeysRef.current = nextConflictedSeatKeys;
        setConflictedSelectedSeatKeys((current) =>
          reuseSeatKeySetIfEqual(current, nextConflictedSeatKeys)
        );

        if (rejectedSeatKeys.size === 0) {
          return true;
        }

        setSelectingSeatsByOther((current) => {
          const next = { ...current };

          rejectedSeatKeys.forEach((seatKey) => {
            const otherOwner = Array.from(lastOwnersBySeat?.get(seatKey) || []).find(
              (owner) => owner !== posName
            );

            if (otherOwner) {
              next[seatKey] = otherOwner;
            }
          });

          return areSeatOwnerRecordsEqual(current, next) ? current : next;
        });

        const rejectedSeatCodes = targetSeats
          .filter((seat) => rejectedSeatKeys.has(getSeatKey(seat)))
          .map((seat) => seat.code)
          .join(", ");

        removeLocalSelectedSeats(rejectedSeatKeys);
        message.warning(
          rejectedSeatCodes
            ? `Ghế ${rejectedSeatCodes} không còn thuộc quyền giữ của máy này và đã được bỏ chọn`
            : "Một số ghế không còn thuộc quyền giữ của máy này và đã được bỏ chọn"
        );

        return false;
      } catch (error) {
        console.error("Failed to verify selecting chairs ownership:", error);
        if (notifyOnError) {
          message.error("Không thể xác nhận quyền giữ ghế. Vui lòng kiểm tra kết nối và thử lại");
        }
        return false;
      }
    },
    [
      id,
      isCustomerMode,
      loadSelectingChairsSnapshot,
      message,
      parseSelectingSeatIndexes,
      posName,
      removeLocalSelectedSeats
    ]
  );

  const scheduleOwnershipVerification = useCallback(
    (delay = OWNERSHIP_STABILIZATION_MS) => {
      if (ownershipVerificationTimeoutRef.current) {
        clearTimeout(ownershipVerificationTimeoutRef.current);
      }

      ownershipVerificationTimeoutRef.current = setTimeout(() => {
        ownershipVerificationTimeoutRef.current = null;
        void verifyCurrentSelectedSeatsOwnership();
      }, delay);
    },
    [verifyCurrentSelectedSeatsOwnership]
  );

  const loadSelectingSeatsByOtherRef = useRef(loadSelectingSeatsByOther);
  const scheduleOwnershipVerificationRef = useRef(scheduleOwnershipVerification);

  useEffect(() => {
    loadSelectingSeatsByOtherRef.current = loadSelectingSeatsByOther;
    scheduleOwnershipVerificationRef.current = scheduleOwnershipVerification;
  }, [loadSelectingSeatsByOther, scheduleOwnershipVerification]);

  const scheduleSelectingSeatsExpiryReconcile = useCallback(() => {
    if (selectingSeatsExpiryReconcileTimeoutRef.current) {
      clearTimeout(selectingSeatsExpiryReconcileTimeoutRef.current);
      selectingSeatsExpiryReconcileTimeoutRef.current = null;
    }

    const nextDeadline = Math.min(...selectingSeatsExpiryDeadlineByPosRef.current.values());
    if (!Number.isFinite(nextDeadline)) return;

    selectingSeatsExpiryReconcileTimeoutRef.current = setTimeout(
      () => {
        selectingSeatsExpiryReconcileTimeoutRef.current = null;
        const now = Date.now();

        selectingSeatsExpiryDeadlineByPosRef.current.forEach((deadline, ownerPosName) => {
          if (deadline <= now) {
            selectingSeatsExpiryDeadlineByPosRef.current.delete(ownerPosName);
          }
        });

        void loadSelectingSeatsByOtherRef.current().finally(() => {
          scheduleOwnershipVerificationRef.current(0);
          scheduleSelectingSeatsExpiryReconcile();
        });
      },
      Math.max(0, nextDeadline - Date.now())
    );
  }, []);

  const verifySelectedSeatsBeforeAction = useCallback(async () => {
    setIsFinalSeatVerificationPending(true);

    try {
      return await verifyCurrentSelectedSeatsOwnership({ retryDelays: [150] });
    } finally {
      setIsFinalSeatVerificationPending(false);
    }
  }, [verifyCurrentSelectedSeatsOwnership]);

  // Khóa của máy khác đang hiển thị: đồng bộ lại snapshot định kỳ, vì Redis hết TTL không phát event (BUG-02b).
  useSelectingSeatsSnapshotPolling({
    enabled:
      Boolean(id) &&
      !isCustomerMode &&
      Boolean(posName) &&
      Object.keys(selectingSeatsByOther).length > 0,
    resetKey: `${id}:${posName}`,
    loadSnapshot: loadSelectingChairsSnapshot
  });

  /**
   * Ghi mốc khóa chắc chắn hết TTL theo ghế. Có `acquiredAt` (vừa khóa thành công) thì ghi đè; không có (ghế biết qua
   * snapshot) thì chỉ điền ghế chưa có mốc, dùng trần `now + TTL` vì khóa không thể sống lâu hơn thế.
   */
  const rememberLockDeadlines = useCallback((seats: ListSeat[], acquiredAt?: number) => {
    const deadlines = lockReleaseDeadlineBySeatRef.current;

    seats.forEach((seat) => {
      const seatKey = getSeatKey(seat);
      if (acquiredAt === undefined && deadlines.has(seatKey)) return;

      deadlines.set(seatKey, getLockReleaseDeadline(acquiredAt ?? Date.now()));
    });
  }, []);

  const getPendingReleaseSeatKeys = useCallback(
    () =>
      syncedSelectedSeatsRef.current
        .map((seat) => getSeatKey(seat))
        .filter((seatKey) => !desiredSelectedSeatKeysRef.current.has(seatKey)),
    []
  );

  /**
   * Ghế chờ nhả đã quá mốc TTL: khóa trên server chắc chắn đã hết nên ngừng gửi remove. Remove chỉ xóa key
   * `selecting-chairs-{suất}-{posName}-{ghế}` của chính máy này, nhưng dừng ở TTL tránh chạm khóa mới nếu có máy
   * khác cấu hình trùng posName.
   */
  const dropExpiredPendingReleases = useCallback(() => {
    rememberLockDeadlines(syncedSelectedSeatsRef.current);

    const now = Date.now();
    const deadlines = lockReleaseDeadlineBySeatRef.current;
    const expiredSeatKeys = new Set(
      getPendingReleaseSeatKeys().filter((seatKey) => (deadlines.get(seatKey) ?? now) <= now)
    );
    if (expiredSeatKeys.size === 0) return false;

    syncedSelectedSeatsRef.current = syncedSelectedSeatsRef.current.filter(
      (seat) => !expiredSeatKeys.has(getSeatKey(seat))
    );
    syncedSelectedSeatKeysRef.current = new Set(
      syncedSelectedSeatsRef.current.map((seat) => getSeatKey(seat))
    );
    expiredSeatKeys.forEach((seatKey) => deadlines.delete(seatKey));
    console.info(
      `[selecting-chairs] pending release reached the lock TTL: ${Array.from(expiredSeatKeys).join(",")}`
    );

    return true;
  }, [getPendingReleaseSeatKeys, rememberLockDeadlines]);

  const finishPendingRelease = useCallback(
    (outcome: "synced" | "expired") => {
      if (pendingReleaseAttemptRef.current === 0) return;

      const wasNotified = isPendingReleaseNotifiedRef.current;
      pendingReleaseAttemptRef.current = 0;
      isPendingReleaseNotifiedRef.current = false;
      console.info(`[selecting-chairs] pending release finished: ${outcome}`);
      if (!wasNotified) return;

      if (outcome === "expired") {
        message.warning(
          "Không xác nhận được việc giải phóng ghế. Trạng thái giữ ghế trên máy chủ đã tự hết hạn"
        );
      } else {
        message.success("Đã đồng bộ lại trạng thái ghế với máy chủ");
      }
    },
    [message]
  );

  /** Chế độ chờ nhả: thử lại theo backoff có jitter (429 theo Retry-After), không quá mốc TTL của ghế sớm nhất. */
  const schedulePendingReleaseRetry = useCallback(() => {
    pendingReleaseAttemptRef.current += 1;
    selectingSeatsRetryAttemptRef.current = 0;
    const attempt = pendingReleaseAttemptRef.current;

    if (!isPendingReleaseNotifiedRef.current) {
      isPendingReleaseNotifiedRef.current = true;
      message.warning("Chưa thể giải phóng trạng thái ghế trên máy chủ. Hệ thống đang tự thử lại");
    }

    const now = Date.now();
    const nextLockExpiry = Math.min(
      ...getPendingReleaseSeatKeys().map(
        (seatKey) => lockReleaseDeadlineBySeatRef.current.get(seatKey) ?? now
      )
    );
    const delay = Math.min(
      getPendingReleaseRetryDelay(attempt, {
        minDelayMs: getRateLimitDelayMs(lastSelectingSyncErrorRef.current)
      }),
      Math.max(0, nextLockExpiry - now)
    );

    console.info(`[selecting-chairs] pending release retry #${attempt} in ${delay}ms`);
    syncTimeoutRef.current = setTimeout(() => {
      syncTimeoutRef.current = null;
      void runSelectingSeatsSyncRef.current();
    }, delay);
  }, [getPendingReleaseSeatKeys, message]);

  /** Hẹn lần đồng bộ kế tiếp khi local và server còn lệch sau một lượt đồng bộ. */
  const scheduleSelectingSeatsRetry = useCallback(
    (syncSucceeded: boolean) => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
      }

      const unsyncedSeatKeys = new Set(
        Array.from(desiredSelectedSeatKeysRef.current).filter(
          (seatKey) => !syncedSelectedSeatKeysRef.current.has(seatKey)
        )
      );
      const isResumeRequested = isSelectingSyncResumeRequestedRef.current;
      isSelectingSyncResumeRequestedRef.current = false;

      if (
        !syncSucceeded &&
        !isResumeRequested &&
        unsyncedSeatKeys.size === 0 &&
        pendingReleaseAttemptRef.current > 0
      ) {
        schedulePendingReleaseRetry();
        return;
      }

      const retryDelay =
        syncSucceeded || isResumeRequested
          ? 0
          : getSelectionSyncRetryDelay(selectingSeatsRetryAttemptRef.current);

      if (retryDelay !== null) {
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          void runSelectingSeatsSyncRef.current();
        }, retryDelay);
        return;
      }

      selectingSeatsRetryAttemptRef.current = 0;

      if (unsyncedSeatKeys.size > 0) {
        removeLocalSelectedSeats(unsyncedSeatKeys);
        message.error("Không thể giữ một số ghế sau nhiều lần thử. Các ghế đó đã được bỏ chọn");
        return;
      }

      // Chỉ còn ghế cần nhả: không bỏ cuộc (BUG-02), chuyển sang chế độ chờ nhả tới khi nhả được hoặc hết TTL.
      schedulePendingReleaseRetry();
    },
    [message, removeLocalSelectedSeats, schedulePendingReleaseRetry]
  );

  /**
   * Socket kết nối lại: mạng vừa có lại nên chạy đồng bộ ngay thay vì chờ lịch backoff. Đang có lượt đồng bộ chạy dở
   * thì chỉ đánh dấu, lượt đó kết thúc sẽ chạy lại ngay một lần (không gửi request chồng nhau).
   */
  const resumeSelectingSeatsSync = useCallback(() => {
    if (isSelectingSeatsSyncDisposedRef.current) return;
    if (
      areSeatKeySetsEqual(syncedSelectedSeatKeysRef.current, desiredSelectedSeatKeysRef.current)
    ) {
      return;
    }

    if (isSelectingSeatsSyncingRef.current) {
      isSelectingSyncResumeRequestedRef.current = true;
      return;
    }

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }

    selectingSeatsRetryAttemptRef.current = 0;
    if (pendingReleaseAttemptRef.current > 0) pendingReleaseAttemptRef.current = 1;
    console.info("[selecting-chairs] socket reconnected: resuming the pending selection sync");
    void runSelectingSeatsSyncRef.current();
  }, []);

  useEffect(() => {
    mutateSelectingChairsRef.current = mutateSelectingChairsAsync;
  }, [mutateSelectingChairsAsync]);

  useEffect(() => {
    if (isCustomerMode) return;

    if (data) {
      window.api?.sendCustomerData({
        data,
        seatTypes,
        orders: orders || [],
        soldIconUrl: soldIconUrl ?? null
      });
    }
  }, [data, isCustomerMode, orders, seatTypes, soldIconUrl]);

  useEffect(() => {
    if (id && !isCustomerMode) window.api?.openCustomerScreen(Number(id));

    return () => {
      window.api?.closeCustomerScreen();
    };
  }, [id, isCustomerMode]);

  useEffect(() => {
    if (!isCustomerMode) return;

    const unsubscribe = window.api?.onCustomerData((payload) => {
      setCustomerData(payload?.data || undefined);
      setCustomerSeatTypes(payload?.seatTypes || []);
      setCustomerOrders(payload?.orders || []);
      setCustomerSoldIconUrl(payload?.soldIconUrl ?? null);
    });

    return () => unsubscribe?.();
  }, [isCustomerMode]);

  useEffect(() => {
    if (!isCustomerMode) return;

    const unsubData = window.api?.onCustomerData((payload) => {
      setCustomerData(payload?.data || undefined);
      setCustomerSeatTypes(payload?.seatTypes || []);
      setCustomerOrders(payload?.orders || []);
      setCustomerSoldIconUrl(payload?.soldIconUrl ?? null);
    });

    const unsubSeat = window.api?.onSeatSync((seatState) => {
      setSelectedSeats(seatState.selectedSeats);
      setCancelMode(seatState.cancelMode);
      setSelectedFloor(seatState.selectedFloor ?? null);
    });

    window.api?.requestCustomerInit();

    return () => {
      unsubData();
      unsubSeat();
    };
  }, [isCustomerMode]);

  useEffect(() => {
    if (isCustomerMode) return;

    window.api?.sendSeatUpdate({
      selectedSeats,
      cancelMode,
      selectedFloor
    });
  }, [selectedSeats, cancelMode, selectedFloor, isCustomerMode]);

  useEffect(() => {
    const unsub = window.api?.onThemeUpdate((theme) => {
      useThemeStore.getState().setTheme(theme);
    });

    window.api?.requestTheme();

    return unsub;
  }, []);

  useEffect(() => {
    if (!isCustomerMode) return;

    const unsub = window.api?.onQrSync((state) => {
      setQrState(state);
    });

    return unsub;
  }, [isCustomerMode]);

  useEffect(() => {
    if (!id || isCustomerMode || !posName) return;

    setSelectingSeatsByOther((current) => (areSeatOwnerRecordsEqual(current, {}) ? current : {}));
    void loadSelectingSeatsByOther();

    const scheduleSelectingSeatsReconcile = () => {
      if (selectingSeatsReconcileTimeoutRef.current) {
        clearTimeout(selectingSeatsReconcileTimeoutRef.current);
      }

      // Re-sync from server snapshot to avoid stale underline state when
      // socket add/remove events arrive out of order or omit one transition.
      selectingSeatsReconcileTimeoutRef.current = setTimeout(() => {
        selectingSeatsReconcileTimeoutRef.current = null;
        void loadSelectingSeatsByOther();
      }, 180);
    };

    const cleanup = onSelectingChairsUpdate((payload) => {
      if (payload.planScreenId !== Number(id)) return;

      if (payload.operation === "add") {
        const expiredSeconds = Number(payload.expiredSeconds);
        if (Number.isFinite(expiredSeconds) && expiredSeconds > 0) {
          selectingSeatsExpiryDeadlineByPosRef.current.set(
            payload.posName,
            Date.now() + expiredSeconds * 1000 + OWNERSHIP_EXPIRY_RECONCILE_GRACE_MS
          );
          scheduleSelectingSeatsExpiryReconcile();
        }
      }

      if (payload.posName === posName) {
        return;
      }

      // Snapshot đang bay được đọc trước event này: bỏ kết quả của nó để không ghi đè trạng thái mới hơn.
      // Event luôn hẹn reconcile/verify bằng snapshot mới bên dưới.
      selectingSeatsRequestIdRef.current += 1;

      const seatKeys = [
        ...parseSelectingSeatIndexes(payload.selectingChairIndexF1, 1),
        ...parseSelectingSeatIndexes(payload.selectingChairIndexF2, 2),
        ...parseSelectingSeatIndexes(payload.selectingChairIndexF3, 3)
      ];

      if (payload.operation === "add") {
        const localConflictKeys = seatKeys.filter((seatKey) =>
          desiredSelectedSeatKeysRef.current.has(seatKey)
        );

        if (localConflictKeys.length > 0) {
          const nextConflictedSeatKeys = new Set([
            ...conflictedSelectedSeatKeysRef.current,
            ...localConflictKeys
          ]);
          conflictedSelectedSeatKeysRef.current = nextConflictedSeatKeys;
          setConflictedSelectedSeatKeys((current) =>
            reuseSeatKeySetIfEqual(current, nextConflictedSeatKeys)
          );
          setConfirmedSelectedSeatKeys((current) => {
            const next = new Set(current);
            localConflictKeys.forEach((seatKey) => next.delete(seatKey));
            return reuseSeatKeySetIfEqual(current, next);
          });
        }
      }

      setSelectingSeatsByOther((prev) => {
        const nextState = { ...prev };

        if (payload.operation === "remove") {
          seatKeys.forEach((seatKey) => {
            if (nextState[seatKey] === payload.posName) {
              delete nextState[seatKey];
            }
          });
          return areSeatOwnerRecordsEqual(prev, nextState) ? prev : nextState;
        }

        seatKeys.forEach((seatKey) => {
          nextState[seatKey] = payload.posName;
        });

        return areSeatOwnerRecordsEqual(prev, nextState) ? prev : nextState;
      });

      if (desiredSelectedSeatKeysRef.current.size > 0) {
        scheduleOwnershipVerification(180);
      } else {
        scheduleSelectingSeatsReconcile();
      }
    });

    const cleanupSocketConnect = onSocketConnect(() => {
      resumeSelectingSeatsSync();

      if (desiredSelectedSeatKeysRef.current.size > 0) {
        scheduleOwnershipVerification(0);
      } else {
        void loadSelectingSeatsByOther();
      }
    });

    return () => {
      selectingSeatsRequestIdRef.current += 1;
      if (selectingSeatsReconcileTimeoutRef.current) {
        clearTimeout(selectingSeatsReconcileTimeoutRef.current);
        selectingSeatsReconcileTimeoutRef.current = null;
      }
      cleanup?.();
      cleanupSocketConnect?.();
    };
  }, [
    id,
    isCustomerMode,
    loadSelectingSeatsByOther,
    parseSelectingSeatIndexes,
    posName,
    resumeSelectingSeatsSync,
    scheduleSelectingSeatsExpiryReconcile,
    scheduleOwnershipVerification
  ]);

  useEffect(() => {
    const expiryDeadlineByPos = selectingSeatsExpiryDeadlineByPosRef.current;

    return () => {
      if (selectingSeatsExpiryReconcileTimeoutRef.current) {
        clearTimeout(selectingSeatsExpiryReconcileTimeoutRef.current);
        selectingSeatsExpiryReconcileTimeoutRef.current = null;
      }
      expiryDeadlineByPos.clear();
    };
  }, [id, isCustomerMode, posName]);

  useEffect(() => {
    if (!id || isCustomerMode) return;

    const currentPlanScreenId = Number(id);
    const invalidateCurrentScreeningData = () => {
      void queryClient.invalidateQueries({
        queryKey: planScreeningsKeys.getDetail(currentPlanScreenId)
      });
      void queryClient.invalidateQueries({
        queryKey: ordersKeys.getOrdersByScreening(currentPlanScreenId)
      });
    };

    const cleanupOrderCreated = onOrderCreated((payload) => {
      if (payload.planScreenId !== currentPlanScreenId) return;
      invalidateCurrentScreeningData();
    });

    const cleanupOrderUpdated = onOrderUpdated((payload) => {
      if (payload.planScreenId !== currentPlanScreenId) return;
      invalidateCurrentScreeningData();
    });

    const cleanupOrderPaymentUpdated = onOrderPaymentUpdated((payload) => {
      if (payload.planScreenId !== currentPlanScreenId) return;

      invalidateCurrentScreeningData();
    });

    const cleanupTicketsCancelled = onTicketsCancelled((payload) => {
      if (payload.planScreenId !== currentPlanScreenId) return;

      invalidateCurrentScreeningData();
    });

    const cleanupSocketConnect = onSocketConnect(() => {
      invalidateCurrentScreeningData();
    });

    return () => {
      cleanupOrderCreated?.();
      cleanupOrderUpdated?.();
      cleanupOrderPaymentUpdated?.();
      cleanupTicketsCancelled?.();
      cleanupSocketConnect?.();
    };
  }, [id, isCustomerMode, queryClient]);

  const runSelectingSeatsSync = useCallback(async () => {
    if (!id || isCustomerMode || !posName || isSelectingSeatsSyncDisposedRef.current) return;
    if (isSelectingSeatsSyncingRef.current) return;

    const hasExpiredPendingRelease = dropExpiredPendingReleases();
    const syncGeneration = selectingSeatsSyncGenerationRef.current;

    const syncedSeatKeys = syncedSelectedSeatKeysRef.current;
    const desiredSeatKeys = desiredSelectedSeatKeysRef.current;

    if (areSeatKeySetsEqual(syncedSeatKeys, desiredSeatKeys)) {
      selectingSeatsRetryAttemptRef.current = 0;
      isSelectingSyncResumeRequestedRef.current = false;
      finishPendingRelease(hasExpiredPendingRelease ? "expired" : "synced");
      // Ví dụ chọn lại ghế đang chờ nhả: khóa cũ trên server vẫn là của máy này, không cần add lại nhưng phải
      // xác nhận lại quyền giữ để ghế không bị kẹt ở trạng thái chờ xác nhận.
      if (desiredSeatKeys.size > 0) scheduleOwnershipVerification(0);
      return;
    }

    isSelectingSeatsSyncingRef.current = true;

    const targetSeats = desiredSelectedSeatsRef.current;
    const targetSeatKeys = new Set(desiredSeatKeys);
    const syncedSeats = syncedSelectedSeatsRef.current;
    const addedSeats = targetSeats.filter((seat) => !syncedSeatKeys.has(getSeatKey(seat)));
    const removedSeats = syncedSeats.filter((seat) => !targetSeatKeys.has(getSeatKey(seat)));
    let syncSucceeded = false;

    try {
      if (addedSeats.length > 0) {
        await mutateSelectingChairsRef.current({
          operation: "add",
          dto: buildSelectingDto(Number(id), posName, addedSeats)
        });
        rememberLockDeadlines(addedSeats, Date.now());
      }

      if (removedSeats.length > 0) {
        await mutateSelectingChairsRef.current({
          operation: "remove",
          dto: buildSelectingDto(Number(id), posName, removedSeats)
        });
      }

      if (
        isSelectingSeatsSyncDisposedRef.current ||
        syncGeneration !== selectingSeatsSyncGenerationRef.current
      ) {
        if (targetSeats.length > 0) {
          await mutateSelectingChairsRef.current({
            operation: "remove",
            dto: buildSelectingDto(Number(id), posName, targetSeats)
          });
        }

        return;
      }

      syncSucceeded = true;
      selectingSeatsRetryAttemptRef.current = 0;
      lastSelectingSyncErrorRef.current = null;
      syncedSelectedSeatsRef.current = targetSeats;
      syncedSelectedSeatKeysRef.current = targetSeatKeys;
      lockReleaseDeadlineBySeatRef.current.forEach((_, seatKey) => {
        if (!targetSeatKeys.has(seatKey)) lockReleaseDeadlineBySeatRef.current.delete(seatKey);
      });

      if (targetSeats.length > 0) {
        scheduleOwnershipVerification();
      } else {
        setConfirmedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));
        setConflictedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));
      }
    } catch (error) {
      console.error("Failed to sync selecting chairs:", error);
      selectingSeatsRetryAttemptRef.current += 1;
      lastSelectingSyncErrorRef.current = error;

      try {
        // Snapshot của chính máy là nguồn sự thật: ghế đã hết TTL hoặc đã được nhả thì không còn trong đó,
        // nên lượt thử sau không gửi remove cho ghế không còn thuộc máy này.
        const serverSeats = await loadOwnSelectingSeatsSnapshot();
        if (
          isSelectingSeatsSyncDisposedRef.current ||
          syncGeneration !== selectingSeatsSyncGenerationRef.current
        ) {
          return;
        }

        syncedSelectedSeatsRef.current = serverSeats;
        const serverSeatKeys = new Set(serverSeats.map((seat) => getSeatKey(seat)));
        syncedSelectedSeatKeysRef.current = serverSeatKeys;
        rememberLockDeadlines(serverSeats);

        // Chỉ verify ngay khi snapshot đã phản ánh đúng desired state (ví dụ server xử lý
        // thành công nhưng response mutation bị mất). Nếu snapshot chưa khớp, ownership
        // verification sẽ kết luận missing quá sớm và cắt mất chuỗi retry 250/500/1000ms.
        if (areSeatKeySetsEqual(serverSeatKeys, desiredSelectedSeatKeysRef.current)) {
          scheduleOwnershipVerification(0);
        }
      } catch (snapshotError) {
        console.error(
          "Failed to reload selecting chairs snapshot after sync error:",
          snapshotError
        );
      }
    } finally {
      isSelectingSeatsSyncingRef.current = false;

      if (syncGeneration !== selectingSeatsSyncGenerationRef.current) {
        syncTimeoutRef.current = setTimeout(() => {
          syncTimeoutRef.current = null;
          void runSelectingSeatsSyncRef.current();
        }, 0);
      } else if (
        !isSelectingSeatsSyncDisposedRef.current &&
        !areSeatKeySetsEqual(syncedSelectedSeatKeysRef.current, desiredSelectedSeatKeysRef.current)
      ) {
        scheduleSelectingSeatsRetry(syncSucceeded);
      } else {
        selectingSeatsRetryAttemptRef.current = 0;
        isSelectingSyncResumeRequestedRef.current = false;
        if (!isSelectingSeatsSyncDisposedRef.current) finishPendingRelease("synced");
      }
    }
  }, [
    dropExpiredPendingReleases,
    finishPendingRelease,
    id,
    isCustomerMode,
    loadOwnSelectingSeatsSnapshot,
    posName,
    rememberLockDeadlines,
    scheduleOwnershipVerification,
    scheduleSelectingSeatsRetry
  ]);

  useEffect(() => {
    runSelectingSeatsSyncRef.current = runSelectingSeatsSync;
  }, [runSelectingSeatsSync]);

  useEffect(() => {
    if (!id || isCustomerMode || !posName) return;

    const desiredSeats = cancelMode ? [] : getUniqueSeats(selectedSeats);
    const desiredSeatKeys = new Set(desiredSeats.map((seat) => getSeatKey(seat)));

    desiredSelectedSeatsRef.current = desiredSeats;
    desiredSelectedSeatKeysRef.current = desiredSeatKeys;
    ownershipVerificationRequestIdRef.current += 1;
    setConfirmedSelectedSeatKeys((current) => {
      const next = new Set(Array.from(current).filter((seatKey) => desiredSeatKeys.has(seatKey)));
      return reuseSeatKeySetIfEqual(current, next);
    });
    const nextConflictedSeatKeys = new Set(
      Array.from(conflictedSelectedSeatKeysRef.current).filter((seatKey) =>
        desiredSeatKeys.has(seatKey)
      )
    );
    conflictedSelectedSeatKeysRef.current = nextConflictedSeatKeys;
    setConflictedSelectedSeatKeys((current) =>
      reuseSeatKeySetIfEqual(current, nextConflictedSeatKeys)
    );

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
    }

    syncTimeoutRef.current = setTimeout(
      () => {
        syncTimeoutRef.current = null;
        void runSelectingSeatsSyncRef.current();
      },
      cancelMode ? 0 : SELECTION_SYNC_DEBOUNCE_MS
    );

    return () => {
      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
    };
  }, [cancelMode, id, isCustomerMode, posName, selectedSeats]);

  useEffect(() => {
    if (!id || isCustomerMode || !posName || !data?.listSeats) return;

    let isDisposed = false;

    void (async () => {
      try {
        const serverSeats = await loadOwnSelectingSeatsSnapshot();
        if (isDisposed || isSelectingSeatsSyncingRef.current) return;
        if (desiredSelectedSeatsRef.current.length > 0) return;

        syncedSelectedSeatsRef.current = serverSeats;
        syncedSelectedSeatKeysRef.current = new Set(serverSeats.map((seat) => getSeatKey(seat)));
        rememberLockDeadlines(serverSeats);

        if (serverSeats.length > 0) {
          if (syncTimeoutRef.current) {
            clearTimeout(syncTimeoutRef.current);
          }

          syncTimeoutRef.current = setTimeout(() => {
            syncTimeoutRef.current = null;
            void runSelectingSeatsSyncRef.current();
          }, 0);
        }
      } catch (error) {
        console.error("Failed to initialize selecting chairs snapshot:", error);
      }
    })();

    return () => {
      isDisposed = true;
    };
  }, [
    data?.listSeats,
    id,
    isCustomerMode,
    loadOwnSelectingSeatsSnapshot,
    posName,
    rememberLockDeadlines,
    runSelectingSeatsSync
  ]);

  useEffect(() => {
    if (!id || isCustomerMode || !posName) return;

    // Trạng thái chờ nhả thuộc về một suất chiếu: đổi suất hoặc rời màn thì bỏ, khóa còn lại tự hết theo TTL.
    const resetPendingReleaseState = () => {
      pendingReleaseAttemptRef.current = 0;
      isPendingReleaseNotifiedRef.current = false;
      isSelectingSyncResumeRequestedRef.current = false;
      lastSelectingSyncErrorRef.current = null;
      lockReleaseDeadlineBySeatRef.current.clear();
    };

    selectingSeatsSyncGenerationRef.current += 1;
    isSelectingSeatsSyncDisposedRef.current = false;
    selectingSeatsRetryAttemptRef.current = 0;
    ownershipVerificationRequestIdRef.current += 1;
    resetPendingReleaseState();

    if (syncTimeoutRef.current) {
      clearTimeout(syncTimeoutRef.current);
      syncTimeoutRef.current = null;
    }
    if (ownershipVerificationTimeoutRef.current) {
      clearTimeout(ownershipVerificationTimeoutRef.current);
      ownershipVerificationTimeoutRef.current = null;
    }

    desiredSelectedSeatsRef.current = [];
    desiredSelectedSeatKeysRef.current = new Set();
    syncedSelectedSeatsRef.current = [];
    syncedSelectedSeatKeysRef.current = new Set();
    setSelectedSeats([]);
    setConfirmedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));
    conflictedSelectedSeatKeysRef.current = new Set();
    setConflictedSelectedSeatKeys((current) => reuseSeatKeySetIfEqual(current, new Set()));

    return () => {
      isSelectingSeatsSyncDisposedRef.current = true;
      selectingSeatsSyncGenerationRef.current += 1;
      ownershipVerificationRequestIdRef.current += 1;
      resetPendingReleaseState();

      if (syncTimeoutRef.current) {
        clearTimeout(syncTimeoutRef.current);
        syncTimeoutRef.current = null;
      }
      if (ownershipVerificationTimeoutRef.current) {
        clearTimeout(ownershipVerificationTimeoutRef.current);
        ownershipVerificationTimeoutRef.current = null;
      }

      const lastSelectedSeats = getUniqueSeats([
        ...syncedSelectedSeatsRef.current,
        ...desiredSelectedSeatsRef.current
      ]);
      if (lastSelectedSeats.length === 0) return;

      desiredSelectedSeatsRef.current = [];
      desiredSelectedSeatKeysRef.current = new Set();
      syncedSelectedSeatsRef.current = [];
      syncedSelectedSeatKeysRef.current = new Set();

      void mutateSelectingChairsRef.current({
        operation: "remove",
        dto: buildSelectingDto(Number(id), posName, lastSelectedSeats)
      });
    };
  }, [id, isCustomerMode, posName]);

  const selectedSeatKeys = useMemo(
    () => new Set(selectedSeats.map((seat) => getSeatKey(seat))),
    [selectedSeats]
  );
  const pendingSelectedSeatKeys = useMemo(
    () =>
      Array.from(selectedSeatKeys).filter(
        (seatKey) =>
          !confirmedSelectedSeatKeys.has(seatKey) && !conflictedSelectedSeatKeys.has(seatKey)
      ),
    [confirmedSelectedSeatKeys, conflictedSelectedSeatKeys, selectedSeatKeys]
  );
  const conflictedSelectedSeatKeyList = useMemo(
    () => Array.from(conflictedSelectedSeatKeys).filter((seatKey) => selectedSeatKeys.has(seatKey)),
    [conflictedSelectedSeatKeys, selectedSeatKeys]
  );
  const isSeatSelectionPending =
    !cancelMode &&
    selectedSeats.length > 0 &&
    (pendingSelectedSeatKeys.length > 0 ||
      conflictedSelectedSeatKeyList.length > 0 ||
      isFinalSeatVerificationPending);

  const renderData = isCustomerMode ? customerData : data;
  const renderSeatTypes = isCustomerMode ? customerSeatTypes : seatTypes;
  const renderOrders = isCustomerMode ? customerOrders : orders;

  const handleCancelOrderSelectionChange = useCallback((selection: CancelOrderSelection | null) => {
    setCancelOrderSelection(selection);
    setSelectedSeats(selection?.seats || []);
  }, []);

  const handleIncompleteCancelOrder = useCallback(() => {
    message.warning(
      "Dữ liệu ghế của đơn chưa đồng bộ đầy đủ. Vui lòng tải lại sơ đồ trước khi hủy."
    );
  }, [message]);

  useEffect(() => {
    if (!cancelMode || !cancelOrderSelection || !data?.listSeats || !orders) return;

    const order = orders.find((item) => item.id === cancelOrderSelection.orderId);
    if (!order || !isOrderCancellable(order)) {
      handleCancelOrderSelectionChange(null);
      message.warning("Đơn vé đã thay đổi trạng thái. Vui lòng chọn lại ghế cần hủy.");
      return;
    }

    const nextSelection = buildCancelOrderSelection({
      order,
      seats: data.listSeats.flat(),
      planScreeningId: Number(id),
      directSeatKey: cancelOrderSelection.directSeatKey
    });

    if (!nextSelection.isComplete) {
      handleCancelOrderSelectionChange(null);
      handleIncompleteCancelOrder();
      return;
    }

    const currentKeys = cancelOrderSelection.seatKeys.join(",");
    const nextKeys = nextSelection.seatKeys.join(",");
    if (currentKeys !== nextKeys) {
      // O-8: giữ trạng thái lúc thu ngân bắt đầu hủy, không lấy trạng thái vừa tải lại.
      handleCancelOrderSelectionChange(keepCancelOrderStart(cancelOrderSelection, nextSelection));
    }
  }, [
    cancelMode,
    cancelOrderSelection,
    data?.listSeats,
    handleCancelOrderSelectionChange,
    handleIncompleteCancelOrder,
    id,
    message,
    orders
  ]);

  if (!id) {
    return (
      <div className="flex h-screen items-center justify-center bg-app-bg p-4">
        <Result
          status="warning"
          title="Không tìm thấy mã suất chiếu"
          subTitle="Không xác định được dữ liệu để hiển thị sơ đồ ghế."
          extra={
            !isCustomerMode ? (
              <Button
                type="primary"
                onClick={() => {
                  sessionStorage.removeItem("lastTotal");
                  window.history.back();
                }}
              >
                Quay lại
              </Button>
            ) : null
          }
        />
      </div>
    );
  }

  if (!renderData) {
    if (isFetching || isCustomerMode) {
      return (
        <Spin spinning>
          <div className="h-screen" />
        </Spin>
      );
    }

    return (
      <div className="flex h-screen items-center justify-center bg-app-bg p-4">
        <Result
          status="error"
          title="Không tải được dữ liệu suất chiếu"
          subTitle="Có thể kết nối mạng hoặc API đang gặp sự cố. Bạn vẫn có thể quay lại để thử lại sau."
          extra={
            !isCustomerMode ? (
              <Button
                type="primary"
                onClick={() => {
                  sessionStorage.removeItem("lastTotal");
                  window.history.back();
                }}
              >
                Quay lại
              </Button>
            ) : null
          }
        />
      </div>
    );
  }

  return (
    <Spin spinning={!renderData && isFetching}>
      <div className="relative flex flex-col h-screen overflow-hidden bg-app-bg select-none dark:bg-[#050609]">
        <Seats
          data={renderData}
          orders={renderOrders}
          currentPlanScreeningId={Number(id)}
          seatTypes={renderSeatTypes}
          selectedSeats={selectedSeats}
          selectingSeatsByOther={isCustomerMode ? undefined : selectingSeatsByOther}
          pendingSelectedSeatKeys={isCustomerMode ? undefined : pendingSelectedSeatKeys}
          conflictedSelectedSeatKeys={isCustomerMode ? undefined : conflictedSelectedSeatKeyList}
          setSelectedSeats={setSelectedSeats}
          cancelMode={cancelMode}
          cancelOrderSelection={isCustomerMode ? null : cancelOrderSelection}
          onCancelOrderSelectionChange={
            isCustomerMode ? undefined : handleCancelOrderSelectionChange
          }
          onIncompleteCancelOrder={isCustomerMode ? undefined : handleIncompleteCancelOrder}
          isCustomerView={isCustomerMode}
          syncedSelectedFloor={isCustomerMode ? selectedFloor : undefined}
          onSelectedFloorChange={!isCustomerMode ? setSelectedFloor : undefined}
          isRefreshLoading={!isCustomerMode && (isFetching || isFetchingOrders)}
          onRefreshRequested={
            isCustomerMode
              ? undefined
              : async () => {
                  const refreshSelectingChairs =
                    desiredSelectedSeatKeysRef.current.size > 0
                      ? verifyCurrentSelectedSeatsOwnership()
                      : loadSelectingSeatsByOther();

                  await Promise.allSettled([
                    refetchPlanScreeningDetail(),
                    refetchOrdersByScreening(),
                    refreshSelectingChairs,
                    ...(data?.filmId || data?.roomId ? [refetchEffectiveSeatIcon()] : [])
                  ]);
                }
          }
          soldIconUrl={isCustomerMode ? customerSoldIconUrl : soldIconUrl}
          footer={
            !isCustomerMode && data ? (
              <Actions
                data={data}
                planScreenId={Number(id)}
                selectedSeats={selectedSeats}
                setSelectedSeats={setSelectedSeats}
                cancelMode={cancelMode}
                setCancelMode={setCancelMode}
                cancelOrderSelection={cancelOrderSelection}
                onCancelOrderSelectionClear={() => handleCancelOrderSelectionChange(null)}
                isSeatSelectionPending={isSeatSelectionPending}
                verifySelectedSeats={verifySelectedSeatsBeforeAction}
              />
            ) : undefined
          }
        />

        {isCustomerMode && (
          <p
            data-testid="customer-screen-credit"
            // Trên mọi lớp của màn hình khách (sơ đồ ghế, QR, SmartPOS: `z-1000`).
            className="pointer-events-none fixed right-6 bottom-4 z-1100 m-0 text-xs text-slate-400 dark:text-slate-500"
          >
            Phát triển bởi Nguyễn Cảnh Hưng
          </p>
        )}

        {isCustomerMode &&
          qrState.isOpen &&
          qrState.data &&
          (isSmartPosCustomerDisplayData(qrState.data) ? (
            <SmartPosCustomerView data={qrState.data} />
          ) : (
            <QrCodeDialog open dataQr={qrState.data} isCustomerView />
          ))}
      </div>
    </Spin>
  );
};

export default PlanScreeningPage;
