// Trạng thái form thêm suất: một form cho cả một suất lẫn hàng loạt (nhiều ngày × nhiều phòng × nhiều giờ × chuỗi liên
// tiếp), kèm giá bảng từng suất, U22, bán online và lý do chưa lưu được.
import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { ticketPricesKeys } from "@renderer/hooks/ticketPrices/keys";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { PlanScreeningPriceMode, PricingStaleDetails } from "@shared/types";
import { useQueries, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { getPlanPricingErrorMessage } from "../components/tabScheduling/planPricing";
import { getU22CheckboxState } from "../components/tabScheduling/u22Screening";
import {
  planSlots,
  SNAP_MINUTES,
  slotDateTime,
  type PlannedSlot,
  type SlotDraft
} from "../lib/schedule";
import { hasSeatPrices } from "../lib/screeningPrice";
import type { PlanScheduler } from "./usePlanScheduler";
import type { PlanWorkspace } from "./usePlanWorkspace";

/** Lô lớn hơn số này: các suất phía sau được tra giá lúc lưu. */
const MAX_PRICED = 60;

/** Giá bảng của từng suất trong lô (API tra giá hiện có, mỗi suất một request). */
const useSlotPrices = (ws: PlanWorkspace, slots: PlannedSlot[]) =>
  useQueries({
    queries: slots.slice(0, MAX_PRICED).map((slot) => {
      const dto = {
        roomId: slot.roomId,
        filmId: slot.filmId,
        versionCode: slot.film.versionCode,
        date: slotDateTime(slot)
      };
      return {
        queryKey: ticketPricesKeys.getByPlan(dto),
        queryFn: () => ticketPricesApi.getByPlan(dto),
        enabled: Boolean(ws.planId && dto.versionCode)
      };
    })
  });

export type ComposerInitial = {
  filmId?: number;
  roomIds?: number[];
  dates?: string[];
  times?: number[];
};

export const useComposer = (
  ws: PlanWorkspace,
  scheduler: PlanScheduler,
  initial: ComposerInitial = {}
) => {
  const { modal } = useAntdApp();
  const queryClient = useQueryClient();
  const [filmId, setFilmId] = useState(initial.filmId);
  const [roomIds, setRoomIds] = useState(initial.roomIds ?? []);
  const [dates, setDates] = useState(initial.dates ?? []);
  const [times, setTimes] = useState(initial.times ?? []);
  const [chain, setChain] = useState(1);
  const [gap, setGap] = useState(15);
  const [online, setOnline] = useState(true);
  const [u22Choice, setU22Choice] = useState<boolean | null>(null);
  const [priceMode, setPriceMode] = useState<PlanScreeningPriceMode>("LIST");
  const [uniformPrice, setUniformPrice] = useState<number>();
  const [manualPrices, setManualPrices] = useState<Record<string, number | undefined>>({});
  const [saving, setSaving] = useState(false);
  const [stale, setStale] = useState<PricingStaleDetails | null>(null);

  const film = filmId ? ws.slotFilms.get(filmId) : undefined;
  const drafts = useMemo<SlotDraft[]>(() => {
    if (!filmId || !film) return [];
    const step = Math.ceil((film.duration + gap) / SNAP_MINUTES) * SNAP_MINUTES;
    return [...dates].sort().flatMap((date) =>
      roomIds.flatMap((roomId) =>
        times.flatMap((time) =>
          Array.from({ length: chain }, (_, index) => time + index * step)
            .filter((start) => start < 24 * 60)
            .map((start) => ({ filmId, roomId, date, start }))
        )
      )
    );
  }, [chain, dates, film, filmId, gap, roomIds, times]);
  const planned = useMemo(
    () => planSlots(drafts, ws.slotFilms, ws.busy),
    [drafts, ws.busy, ws.slotFilms]
  );
  const valid = planned.filter((slot) => !slot.conflict);
  const priceQueries = useSlotPrices(ws, planned);
  const prices = priceQueries.map((query) => query.data);
  const firstPricing = prices[0];
  // Không lưu khi giá đang tải, lỗi hoặc phòng / phiên bản chưa có giá.
  const validPrices = priceQueries.filter((_, index) => !planned[index]?.conflict);
  const isPricing = validPrices.some((query) => query.isFetching);
  const failedPrice = validPrices.find((query) => query.isError);
  const pricingError = failedPrice
    ? getPlanPricingErrorMessage(failedPrice.error)
    : validPrices.some((query) => query.data && !hasSeatPrices(query.data))
      ? "Phòng/phiên bản này chưa có giá vé, chưa thể lưu ca chiếu."
      : null;
  const u22 = getU22CheckboxState({
    rules: ws.rules,
    isRulesLoading: ws.isRulesLoading,
    isPricingReady: Boolean(firstPricing),
    pricing: firstPricing,
    versionCode: film?.versionCode,
    isUniform: priceMode === "UNIFORM",
    userChoice: u22Choice
  });
  const blockedU22 = prices.filter((item) => item?.isHoliday || item?.isPromotionExcluded).length;
  const needsUniform = priceMode === "UNIFORM" && uniformPrice === undefined;

  const save = async () => {
    const shown = new Map(
      planned.map((slot, index) => [slotDateTime(slot) + slot.roomId, prices[index]])
    );
    setSaving(true);
    const count = await scheduler.create(
      valid,
      {
        online,
        u22Choice,
        priceMode,
        uniformPrice,
        manualPrices,
        pricingOf: (slot) => shown.get(slotDateTime(slot) + slot.roomId)
      },
      setStale
    );
    setSaving(false);
    if (count) setTimes([]);
    return count;
  };
  /** Tắt bán online cần xác nhận thêm một lần. */
  const submit = (): Promise<number> => {
    if (online) return save();
    return new Promise((done) =>
      modal.confirm({
        className: "confirm-flush",
        title: "Không bán online các suất này?",
        content: `${valid.length} suất chiếu sẽ chỉ được bán tại quầy.`,
        okText: "Xác nhận lưu",
        cancelText: "Quay lại",
        onOk: async () => done(await save()),
        onCancel: () => done(0)
      })
    );
  };
  const reasonMissing = !filmId
    ? "Chọn phim"
    : !dates.length
      ? "Chọn ngày chiếu"
      : !roomIds.length
        ? "Chọn phòng chiếu"
        : !times.length
          ? "Nhập giờ chiếu"
          : needsUniform
            ? "Nhập giá Đồng giá"
            : valid.length === 0
              ? "Mọi suất đang trùng giờ"
              : pricingError
                ? "Chưa có giá vé"
                : isPricing
                  ? "Đang tải giá vé…"
                  : ws.isRulesLoading
                    ? "Đang tải quy tắc giá…"
                    : null;

  return {
    filmId,
    setFilmId,
    film,
    roomIds,
    setRoomIds,
    dates,
    setDates,
    times,
    setTimes,
    chain,
    setChain,
    gap,
    setGap,
    online,
    setOnline,
    u22,
    blockedU22,
    setU22Choice,
    priceMode,
    setPriceMode,
    uniformPrice,
    setUniformPrice,
    manualPrices,
    setManualPrices,
    planned,
    valid,
    prices,
    firstPricing,
    pricingError,
    saving,
    submit,
    reasonMissing,
    stale,
    closeStale: () => {
      setStale(null);
      void queryClient.invalidateQueries({ queryKey: ticketPricesKeys.allByPlan });
    }
  };
};
export type Composer = ReturnType<typeof useComposer>;
