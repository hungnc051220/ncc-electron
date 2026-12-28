// Thêm nhanh tại chỗ: phòng, ngày, giờ lấy từ vị trí bấm trên lịch; chỉ còn chọn phim rồi Thêm.
import { WarningFilled } from "@ant-design/icons";
import { Button, Popover, type PopoverProps } from "antd";
import { useComposer } from "../../hooks/useComposer";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { formatDay, formatRange } from "../../lib/schedule";
import { FilmSelect, PriceSection, TimesInput, U22AndOnline } from "./ComposerFields";
import StalePriceModal from "./StalePriceModal";

export type QuickSlot = { roomId: number; date: string; start?: number; filmId?: number };

const QuickForm = ({
  ws,
  scheduler,
  slot,
  onClose,
  onMore
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  slot: QuickSlot;
  onClose: () => void;
  onMore?: (slot: QuickSlot) => void;
}) => {
  const composer = useComposer(ws, scheduler, {
    filmId: slot.filmId,
    roomIds: [slot.roomId],
    dates: [slot.date],
    times: slot.start === undefined ? [] : [slot.start]
  });
  const room = ws.rooms.find((item) => item.id === slot.roomId);
  const conflict = composer.planned.find((item) => item.conflict)?.conflict;
  const first = composer.planned[0];
  const save = async () => {
    if (await composer.submit()) onClose();
  };
  return (
    <div
      className="flex w-76 flex-col gap-2.5"
      onKeyDown={(event) => {
        if (event.key === "Escape") onClose();
        if (event.key === "Enter" && event.ctrlKey && !composer.reasonMissing) void save();
      }}
    >
      <div className="text-sm font-semibold">
        {room?.name} · {formatDay(slot.date)}
        {first && (
          <span className="font-normal text-(--ant-color-text-secondary)">
            {" "}
            · {formatRange(first.start, first.end)}
          </span>
        )}
      </div>
      <FilmSelect
        ws={ws}
        value={composer.filmId}
        onChange={composer.setFilmId}
        autoFocus={!slot.filmId}
      />
      <TimesInput value={composer.times} onChange={composer.setTimes} />
      {conflict && (
        <span className="text-xs text-(--ant-color-error)">
          <WarningFilled /> Trùng với {conflict.label}
        </span>
      )}
      <U22AndOnline composer={composer} />
      {composer.planned.length > 0 && <PriceSection composer={composer} compact />}
      <div className="flex justify-between gap-2">
        {onMore ? (
          <Button
            type="link"
            className="px-0!"
            onClick={() => onMore({ ...slot, filmId: composer.filmId })}
          >
            Thêm hàng loạt…
          </Button>
        ) : (
          <span />
        )}
        <Button
          type="primary"
          loading={composer.saving}
          disabled={Boolean(composer.reasonMissing)}
          onClick={() => void save()}
        >
          Thêm suất chiếu
        </Button>
      </div>
      <StalePriceModal details={composer.stale} onClose={composer.closeStale} />
    </div>
  );
};

/** Neo popover vào đúng vị trí vừa bấm. */
const QuickAddPopover = ({
  ws,
  scheduler,
  slot,
  onClose,
  onMore,
  children
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  slot: QuickSlot | null;
  onClose: () => void;
  onMore?: (slot: QuickSlot) => void;
  children: React.ReactNode;
}) => (
  <Popover
    open={Boolean(slot)}
    trigger="click"
    onOpenChange={(open) => !open && onClose()}
    placement="rightTop"
    // Tự trượt lên khi gần đáy màn hình để nút Thêm luôn nhìn thấy.
    align={{ overflow: { adjustX: true, shiftY: true } } as PopoverProps["align"]}
    destroyOnHidden
    content={
      slot && (
        <QuickForm
          key={`${slot.date}-${slot.roomId}-${slot.start}`}
          ws={ws}
          scheduler={scheduler}
          slot={slot}
          onClose={onClose}
          onMore={onMore}
        />
      )
    }
  >
    {children}
  </Popover>
);

export default QuickAddPopover;
