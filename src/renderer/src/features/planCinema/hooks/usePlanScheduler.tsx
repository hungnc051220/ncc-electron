// Thao tác trên suất chiếu, dựng trên API từng suất đang có: thêm nhiều suất = nhiều POST, dời suất = PATCH.
import { pricingRulesApi } from "@renderer/api/pricingRules.api";
import { planScreeningsApi, type PlanScreeningDto } from "@renderer/api/planScreenings.api";
import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { invalidatePlanScreeningsQueries } from "@renderer/hooks/planScreenings/invalidatePlanScreeningsQueries";
import { ticketPricesKeys } from "@renderer/hooks/ticketPrices/keys";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import {
  getApiErrorCode,
  getApiErrorDetails,
  getApiErrorStatus,
  getSafeApiErrorMessage
} from "@renderer/lib/apiError";
import { formatNumber } from "@renderer/lib/utils";
import type { PlanPricingProps, PricingStaleDetails } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Button } from "antd";
import { useRef } from "react";
import {
  getPlanPricingErrorMessage,
  getPricingStaleDetails
} from "../components/tabScheduling/planPricing";
import {
  getU22CheckboxState,
  getU22PolicyInvalidMessage
} from "../components/tabScheduling/u22Screening";
import {
  blockLabel,
  findBlocking,
  formatDay,
  formatMinutes,
  planSlots,
  slotDateTime,
  type Screening,
  type SlotDraft
} from "../lib/schedule";
import {
  buildPriceCells,
  hasSeatPrices,
  inferPriceMode,
  parsePrice,
  storedPriceModeOf,
  type PriceOptions
} from "../lib/screeningPrice";
import type { PlanWorkspace } from "./usePlanWorkspace";

export type CreateOptions = PriceOptions & {
  online?: boolean;
  /** Lựa chọn của người dùng; `null` = mặc định bật khi suất hợp lệ. */
  u22Choice?: boolean | null;
  /**
   * Giá người dùng đang thấy trên form. Gửi đúng giá này để backend trả 409 khi giá vừa đổi, thay vì âm thầm lưu giá
   * mới mà người dùng chưa xem.
   */
  pricingOf?: (slot: SlotDraft) => PlanPricingProps | undefined;
};

const NO_PRICE_MESSAGE = "Phòng/phiên bản này chưa có giá vé, chưa thể lưu ca chiếu.";

/** Chạy theo nhóm nhỏ để không dồn hàng trăm request; một mục lỗi không làm mất kết quả của các mục còn lại. */
const settleInChunks = async <T, R>(items: T[], run: (item: T) => Promise<R>, size = 6) => {
  const done: R[] = [];
  const errors: unknown[] = [];
  for (let index = 0; index < items.length; index += size) {
    const results = await Promise.allSettled(items.slice(index, index + size).map(run));
    results.forEach((result) =>
      result.status === "fulfilled" ? done.push(result.value) : errors.push(result.reason)
    );
  }
  return { done, errors };
};

/**
 * Người khác vừa xếp suất vào chỗ đó sau khi màn hình đọc lịch phòng (400 `PLAN_SCREENING_TIME_CONFLICT`). Viết gọn theo
 * suất đang giữ chỗ; backend cũ không có mã này thì dùng nguyên câu của backend.
 */
const timeConflictText = (error: unknown) => {
  if (getApiErrorCode(error) !== "PLAN_SCREENING_TIME_CONFLICT") return null;
  const details = getApiErrorDetails(error) as { conflicts?: ServerConflict[] } | null | undefined;
  const first = details?.conflicts?.[0];
  if (!first) return null;
  return `Trùng giờ với ${first.filmName} (${first.startTime}–${first.endTime}) của ${first.planCinemaName}`;
};
type ServerConflict = Record<"filmName" | "startTime" | "endTime" | "planCinemaName", string>;

const errorText = (error: unknown, fallback: string) =>
  getU22PolicyInvalidMessage(error) ??
  timeConflictText(error) ??
  getSafeApiErrorMessage(error, fallback);

/** Backend từ chối (4xx) nên chắc chắn chưa lưu gì; mất mạng hoặc 5xx thì không chắc. */
const isRejectedByServer = (error: unknown) => (getApiErrorStatus(error) ?? 500) < 500;

export const usePlanScheduler = (ws: PlanWorkspace) => {
  const { message, modal } = useAntdApp();
  const queryClient = useQueryClient();
  const undoKey = useRef<string>(undefined);
  const undoCount = useRef(0);
  const queue = useRef<Promise<unknown>>(Promise.resolve());
  /** Thêm, dời và hoàn tác chạy lần lượt: thao tác sau luôn kiểm tra trùng trên kết quả của thao tác trước. */
  const enqueue = <T,>(run: () => Promise<T>): Promise<T> => {
    const next = queue.current.then(run);
    queue.current = next.catch(() => undefined);
    return next;
  };
  // Không chờ danh sách tải lại: popup đóng ngay khi API trả về (xem invalidatePlanScreeningsQueries).
  const refresh = () => void invalidatePlanScreeningsQueries(queryClient);
  const refreshPricing = () => {
    void queryClient.invalidateQueries({ queryKey: ticketPricesKeys.allByPlan });
    void queryClient.invalidateQueries({ queryKey: ticketPricesKeys.rules });
  };

  const undoable = (text: string, undo: () => Promise<boolean>) => {
    // Thêm liên tiếp nhiều suất chỉ giữ thông báo mới nhất. Khóa mới để thời gian hiện được tính lại từ đầu.
    if (undoKey.current) message.destroy(undoKey.current);
    undoCount.current += 1;
    const key = `plan-undo-${undoCount.current}`;
    undoKey.current = key;
    message.open({
      key,
      type: "success",
      duration: 6,
      content: (
        <span>
          {text}
          <Button
            type="link"
            size="small"
            onClick={() => {
              message.destroy(key);
              void enqueue(undo).then((isUndone) => {
                refresh();
                if (isUndone) message.info("Đã hoàn tác");
              });
            }}
          >
            Hoàn tác
          </Button>
        </span>
      )
    });
  };

  const lookupPricing = (slot: SlotDraft) =>
    ticketPricesApi.getByPlan({
      roomId: slot.roomId,
      filmId: slot.filmId,
      versionCode: ws.slotFilms.get(slot.filmId)?.versionCode ?? "",
      date: slotDateTime(slot)
    });
  /** Giá bảng của suất; lỗi tra giá được đổi sang câu báo nghiệp vụ, không bao giờ dùng giá 0đ. */
  const requirePricing = async (slot: SlotDraft, known?: PlanPricingProps) => {
    const pricing =
      known ??
      (await lookupPricing(slot).catch((error: unknown) => {
        throw new Error(getPlanPricingErrorMessage(error), { cause: error });
      }));
    if (!hasSeatPrices(pricing)) throw new Error(NO_PRICE_MESSAGE);
    return pricing;
  };

  /** Quy tắc giá và U22 của backend; chưa tải xong thì đọc ngay để không lưu suất thiếu thiết lập U22. */
  const loadRules = async () =>
    ws.rules ??
    (await queryClient
      .fetchQuery({
        queryKey: ticketPricesKeys.rules,
        queryFn: pricingRulesApi.get,
        staleTime: 30_000
      })
      .catch(() => null));

  const buildDto = async (
    slot: SlotDraft,
    options: CreateOptions
  ): Promise<PlanScreeningDto & { planCinemaId: number }> => {
    const [pricing, rules] = await Promise.all([
      requirePricing(slot, options.pricingOf?.(slot)),
      loadRules()
    ]);
    const priceMode = options.priceMode ?? "LIST";
    const u22 = getU22CheckboxState({
      rules,
      isRulesLoading: false,
      isPricingReady: true,
      pricing,
      versionCode: ws.slotFilms.get(slot.filmId)?.versionCode,
      isUniform: priceMode === "UNIFORM",
      userChoice: options.u22Choice ?? null
    });
    return {
      planCinemaId: ws.planId!,
      filmId: slot.filmId,
      roomId: slot.roomId,
      projectDate: slot.date,
      projectTime: slotDateTime(slot),
      daypartId: pricing.dayPartId,
      ...buildPriceCells(pricing, options),
      priceMode,
      ...(pricing.pricingVersion ? { pricingVersion: pricing.pricingVersion } : {}),
      isOnlineSelling: (slot.online ?? options.online) === false ? 0 : 1,
      ...(u22.submit ? { u22Enabled: u22.checked } : {})
    };
  };

  /** Lịch phòng mới nhất; `null` khi không đọc được (không lưu khi chưa kiểm tra được trùng giờ). */
  const readBusy = async (dates: string[]) => {
    try {
      return await ws.loadBusy(dates);
    } catch (error) {
      message.error(
        `Chưa kiểm tra được lịch phòng nên chưa lưu. ${getSafeApiErrorMessage(error, "Vui lòng thử lại")}`
      );
      return null;
    }
  };

  /** Xóa lần lượt theo nhóm; trả về số suất đã xóa và báo lỗi của các suất không xóa được. */
  const deleteScreenings = async (ids: number[]) => {
    const { done, errors } = await settleInChunks(ids, (id) => planScreeningsApi.delete([id]));
    if (errors.length > 0) {
      message.error(
        `${errors.length} suất chưa xóa được: ${getSafeApiErrorMessage(errors[0], "Xóa ca chiếu trong kế hoạch thất bại")}`
      );
    }
    return done.length;
  };

  /** Thêm một hoặc nhiều suất; suất trùng giờ tự bỏ qua. Trả về số suất đã thêm. */
  const runCreate = async (
    drafts: SlotDraft[],
    options: CreateOptions = {},
    onStale?: (details: PricingStaleDetails) => void
  ): Promise<number> => {
    const busy = await readBusy(drafts.map((slot) => slot.date));
    if (!busy) return 0;
    const planned = planSlots(drafts, ws.slotFilms, busy);
    const valid = planned.filter((slot) => !slot.conflict);
    const skipped = planned.length - valid.length;
    if (valid.length === 0) {
      message.error(
        planned[0]?.conflict
          ? `Không thêm được: trùng giờ với ${planned[0].conflict.label}. Hai suất cùng phòng phải cách nhau ít nhất 5 phút.`
          : "Chưa có suất nào để thêm"
      );
      refresh();
      return 0;
    }
    const { done, errors } = await settleInChunks(valid, async (slot) => {
      const dto = await buildDto(slot, options);
      const created = await planScreeningsApi.create(dto);
      return {
        id: created.id!,
        isU22Unconfirmed:
          dto.u22Enabled !== undefined && created.u22Policy?.source !== "SCREENING_POLICY"
      };
    });
    refresh();

    if (done.length > 0) {
      undoable(
        `Đã thêm ${done.length} suất chiếu${skipped ? `, bỏ qua ${skipped} suất trùng giờ` : ""}`,
        async () => (await deleteScreenings(done.map((item) => item.id))) === done.length
      );
    }
    if (done.some((item) => item.isU22Unconfirmed)) {
      message.warning(
        "Ca chiếu đã được thêm nhưng máy chủ chưa xác nhận thiết lập U22. Kiểm tra cột Ưu đãi U22 trong Danh sách suất."
      );
    }
    if (errors.length > 0) {
      // Giá hoặc điều kiện U22 của ngày vừa đổi: tải lại để form hiện đúng trước khi người dùng thêm lại.
      refreshPricing();
      const staleDetails = errors.map(getPricingStaleDetails);
      const stale = staleDetails.filter((details) => details !== null);
      const others = errors.filter((_, index) => staleDetails[index] === null);
      if (stale.length > 0 && onStale) onStale(stale[0]);
      else if (stale.length > 0) {
        message.warning(
          `Giá vé vừa thay đổi, ${stale.length} suất chưa được lưu. Kiểm tra giá rồi thêm lại.`
        );
      }
      // Lỗi khác báo riêng, vd. người khác vừa xếp suất vào phòng đó.
      if (others.length > 0) {
        const text = errorText(others[0], "Thêm ca chiếu vào kế hoạch thất bại");
        message.error(valid.length > 1 ? `${others.length} suất chưa thêm được: ${text}` : text);
      }
    }
    return done.length;
  };

  /**
   * Dời suất sang giờ / phòng / ngày / phim khác. Giá bảng được tra lại theo vị trí mới; giá nhập tay và Đồng giá giữ
   * nguyên. Không gửi lựa chọn U22: backend giữ thiết lập đang lưu và tự tắt khi ngày mới không được áp dụng.
   */
  const saveMove = async (item: Screening, slot: SlotDraft, u22Enabled?: boolean) => {
    const duration = ws.slotFilms.get(slot.filmId)?.duration ?? item.duration;
    const busy = await readBusy([slot.date]);
    if (!busy) return null;
    const blocking = findBlocking(busy, { ...slot, end: slot.start + duration }, [item.id]);
    if (blocking) {
      message.error(
        `Không dời được: ${blocking.roomName} trùng giờ với ${blockLabel(blocking)}. Suất giữ nguyên vị trí cũ.`
      );
      return null;
    }
    const mode =
      storedPriceModeOf(item.raw) ??
      inferPriceMode(item.raw, await lookupPricing(item).catch(() => null));
    const listPricing = mode === "LIST" ? await requirePricing(slot) : null;
    const cells = listPricing
      ? buildPriceCells(listPricing)
      : {
          priceOfPosition1: item.raw.priceOfPosition1 ?? "",
          priceOfPosition2: item.raw.priceOfPosition2 ?? "",
          priceOfPosition3: item.raw.priceOfPosition3 ?? "",
          priceOfPosition4: item.raw.priceOfPosition4 ?? ""
        };
    await planScreeningsApi.update(item.id, {
      filmId: slot.filmId,
      roomId: slot.roomId,
      projectDate: slot.date,
      projectTime: slotDateTime(slot),
      ...cells,
      priceMode: mode,
      ...(listPricing?.pricingVersion ? { pricingVersion: listPricing.pricingVersion } : {}),
      ...(u22Enabled === undefined ? {} : { u22Enabled })
    });
    const moved: Screening = {
      ...item,
      ...slot,
      duration,
      end: slot.start + duration,
      raw: {
        ...item.raw,
        ...cells,
        u22Policy: {
          source: "SCREENING_POLICY",
          u22Enabled: null,
          ...item.raw.u22Policy,
          priceMode: mode
        }
      }
    };
    return moved;
  };

  const runMove = async (item: Screening, target: Partial<SlotDraft>): Promise<boolean> => {
    const origin: SlotDraft = {
      filmId: item.filmId,
      roomId: item.roomId,
      date: item.date,
      start: item.start
    };
    const slot: SlotDraft = { ...origin, ...target };
    try {
      const moved = await saveMove(item, slot);
      if (!moved) return false;
      // Dời suất cuối cùng đi thì ngày cũ vẫn ở lại dải ngày, chỉ "Xóa ngày" mới bỏ ngày.
      if (slot.date !== item.date) ws.addDays([item.date]);
      const before = parsePrice(item.raw.priceOfPosition2)?.amount;
      const after = parsePrice(moved.raw.priceOfPosition2)?.amount;
      const priceChange =
        before !== undefined && after !== undefined && before !== after
          ? `, giá ghế thường ${formatNumber(before)} → ${formatNumber(after)}`
          : "";
      const roomName = ws.rooms.find((room) => room.id === slot.roomId)?.name;
      // Dời qua ngày không áp U22 thì backend đã tắt U22: trả về vị trí cũ phải bật lại đúng như trước.
      const hadU22 = item.raw.u22Policy?.u22Enabled === true && storedPriceModeOf(item.raw);
      undoable(
        `Đã dời sang ${formatDay(slot.date)} ${formatMinutes(slot.start)}, ${roomName}${priceChange}`,
        () =>
          saveMove(moved, origin, hadU22 ? true : undefined).then(
            (result) => result !== null,
            (error: unknown) => {
              message.error(errorText(error, "Hoàn tác thất bại"));
              return false;
            }
          )
      );
      return true;
    } catch (error) {
      if (getPricingStaleDetails(error)) {
        message.warning("Giá vé vừa thay đổi, suất giữ nguyên vị trí cũ. Vui lòng dời lại.");
      } else {
        const text = errorText(error, "Dời suất chiếu thất bại");
        message.error(
          isRejectedByServer(error) ? `Không dời được, suất giữ nguyên vị trí cũ. ${text}` : text
        );
      }
      return false;
    } finally {
      refresh();
    }
  };

  const create = (...args: Parameters<typeof runCreate>) => enqueue(() => runCreate(...args));
  const move = (...args: Parameters<typeof runMove>) => enqueue(() => runMove(...args));

  /**
   * Xóa có xác nhận, liệt kê các suất sẽ xóa. Ngày hết suất vẫn ở lại dải ngày, trừ khi đang xóa cả ngày (`removingDay`).
   */
  const confirmDelete = (items: Screening[], onDone?: () => void, removingDay?: string) => {
    const deletable = items.filter((item) => !item.isPastDay);
    if (deletable.length === 0) {
      message.warning("Suất đã qua ngày chiếu không xóa được");
      return;
    }
    const sorted = [...deletable].sort(
      (a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.roomId - b.roomId
    );
    modal.confirm({
      className: "confirm-flush",
      title: removingDay
        ? `Xóa ngày ${formatDay(removingDay)}?`
        : `Xóa ${deletable.length} suất chiếu?`,
      width: 520,
      okText: `Xóa ${removingDay ? "ngày và " : ""}${deletable.length} suất`,
      cancelText: "Hủy",
      okButtonProps: { danger: true },
      content: (
        <div className="space-y-2">
          {removingDay && (
            <div className="text-(--ant-color-warning)">
              Ngày này đang có {deletable.length} suất chiếu. Xóa ngày sẽ xóa luôn các suất sau:
            </div>
          )}
          <div className="max-h-60 overflow-y-auto rounded-md border border-(--ant-color-border-secondary)">
            {sorted.map((item) => (
              <div
                key={item.id}
                className="flex gap-3 border-b border-(--ant-color-border-secondary) px-3 py-1.5 text-sm last:border-b-0"
              >
                <span className="w-32 shrink-0 tabular-nums">
                  {formatDay(item.date)} · {formatMinutes(item.start)}
                </span>
                <span className="w-16 shrink-0">{item.roomName}</span>
                <span className="truncate">{item.filmName}</span>
              </div>
            ))}
          </div>
          {items.length > deletable.length && (
            <div>{items.length - deletable.length} suất đã qua ngày chiếu được giữ lại.</div>
          )}
          <div>Thao tác không thể thu hồi.</div>
        </div>
      ),
      onOk: async () => {
        const count = await deleteScreenings(deletable.map((item) => item.id));
        if (!removingDay) ws.addDays([...new Set(deletable.map((item) => item.date))]);
        refresh();
        if (count > 0) message.success(`Đã xóa ${count} suất chiếu`);
        if (count === deletable.length) onDone?.();
      }
    });
  };

  /** Bỏ ngày khỏi kế hoạch. Ngày còn suất thì cảnh báo và chỉ bỏ khi đã xóa được hết suất. */
  const confirmRemoveDay = (date: string, onDone: () => void) => {
    const items = ws.screenings.filter((item) => item.date === date);
    const remove = () => {
      ws.removeDay(date);
      onDone();
    };
    if (items.length) {
      confirmDelete(items, remove, date);
      return;
    }
    remove();
    message.success(`Đã xóa ngày ${formatDay(date)}`);
  };

  const setOnline = async (items: Screening[], online: boolean) => {
    const targets = items.filter((item) => !item.isPastDay && item.online !== online);
    if (targets.length === 0) {
      message.info(online ? "Các suất đã bật bán online" : "Các suất đã tắt bán online");
      return;
    }
    const { done, errors } = await settleInChunks(targets, (item) =>
      planScreeningsApi.update(item.id, { isOnlineSelling: online ? 1 : 0 })
    );
    refresh();
    const verb = online ? "bật" : "tắt";
    if (done.length > 0) message.success(`Đã ${verb} bán online ${done.length} suất`);
    if (errors.length > 0) {
      message.error(
        `${errors.length} suất chưa ${verb} được bán online: ${getSafeApiErrorMessage(errors[0], "Cập nhật thất bại")}`
      );
    }
  };

  return { create, move, confirmDelete, confirmRemoveDay, setOnline };
};
export type PlanScheduler = ReturnType<typeof usePlanScheduler>;
