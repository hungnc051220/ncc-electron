// Dòng thời gian ngang: mỗi phòng một hàng, trọn ngày trên một màn hình.
import { StopOutlined, WarningFilled } from "@ant-design/icons";
import { cn } from "@renderer/lib/utils";
import { Tooltip } from "antd";
import dayjs from "dayjs";
import { memo, useState } from "react";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import type { ScheduleDrag, TimeRange } from "../../hooks/useScheduleDrag";
import {
  blockLabel,
  findBlocking,
  formatMinutes,
  formatRange,
  snap,
  type Screening
} from "../../lib/schedule";
import QuickAddPopover, { type QuickSlot } from "../composer/QuickAddPopover";
import type { PlanMenus } from "./usePlanMenus";

const percent = (minutes: number, range: TimeRange) =>
  ((minutes - range.from) / (range.to - range.from)) * 100;

const blockStyle = (color: string): React.CSSProperties => ({
  background: `color-mix(in srgb, ${color} 18%, var(--app-bg-container))`,
  borderColor: `color-mix(in srgb, ${color} 45%, var(--app-bg-container))`,
  borderLeftColor: color
});

const Block = memo(
  ({
    item,
    color,
    edition,
    range,
    selected,
    dimmed,
    dragging,
    draggable,
    menuOpen,
    active,
    onPointerDown,
    onClick,
    onContextMenu
  }: {
    item: Screening;
    color: string;
    edition?: string;
    range: TimeRange;
    selected: boolean;
    dimmed: boolean;
    dragging: boolean;
    draggable: boolean;
    /** Menu chuột phải đang mở: ẩn chú thích để không che menu. */
    menuOpen: boolean;
    active: boolean;
    onPointerDown: (event: React.PointerEvent) => void;
    onClick: (event: React.MouseEvent) => void;
    onContextMenu: (event: React.MouseEvent) => void;
  }) => (
    <Tooltip
      mouseEnterDelay={0.5}
      title={
        dragging || menuOpen
          ? undefined
          : `${item.filmName} (${item.versionCode}) · ${formatRange(item.start, item.end)}${item.online ? "" : " · Chỉ bán tại quầy"}${item.conflictWith ? ` · Trùng giờ với ${item.conflictWith.filmName}` : ""}`
      }
    >
      <button
        type="button"
        data-screening={item.id}
        onPointerDown={draggable ? onPointerDown : undefined}
        onClick={onClick}
        onContextMenu={onContextMenu}
        aria-pressed={selected}
        className={cn(
          "absolute inset-y-0.5 flex touch-none flex-col justify-center overflow-hidden rounded-md border border-l-3 px-1.5 text-left text-app-text transition-opacity",
          draggable ? "cursor-grab" : "cursor-pointer",
          dimmed && "opacity-25",
          dragging && "opacity-30",
          item.isPastDay && "opacity-60",
          (selected || active) && "z-10 ring-2 ring-(--ant-color-primary-text)",
          item.conflictWith && "border-(--ant-color-error)! ring-1 ring-(--ant-color-error)"
        )}
        style={{
          ...blockStyle(color),
          left: `${percent(item.start, range)}%`,
          width: `${percent(item.end, range) - percent(item.start, range)}%`
        }}
      >
        {/* Phần nào không đủ chỗ thì xuống dòng và ẩn trọn vẹn, không bị cắt ngang chữ. */}
        <span className="flex h-4 flex-wrap items-center gap-x-1 overflow-hidden text-xs leading-4 font-semibold whitespace-nowrap tabular-nums">
          {formatMinutes(item.start)}
          {item.conflictWith && <WarningFilled className="text-(--ant-color-error)" />}
          {!item.online && <StopOutlined className="text-[10px]" />}
          {item.versionCode === "3D" && <span className="font-medium opacity-80">3D</span>}
          <span className="font-normal opacity-70">{formatMinutes(item.end)}</span>
        </span>
        <span className="flex min-w-0 items-center gap-1 text-xs leading-4">
          <span className="truncate">{item.filmName}</span>
          {/* Tên bị cắt ở cuối, đúng chỗ các bản của một phim khác nhau, nên bản phim có nhãn riêng. */}
          {edition && (
            <span className="max-w-3/5 shrink-0 truncate rounded-sm bg-app-bg-container/70 px-1 text-[10px] leading-3.5 font-semibold">
              {edition}
            </span>
          )}
        </span>
      </button>
    </Tooltip>
  )
);
Block.displayName = "Block";

export const Timeline = ({
  ws,
  scheduler,
  date,
  range,
  schedule,
  menus,
  selectedIds,
  onSelect,
  highlightFilmId,
  zoom,
  onMore
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  date: string;
  range: TimeRange;
  schedule: ScheduleDrag;
  menus: PlanMenus;
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  highlightFilmId?: number;
  zoom: number;
  onMore: (slot: QuickSlot) => void;
}) => {
  const [adding, setAdding] = useState<QuickSlot | null>(null);
  const [hover, setHover] = useState<{ roomId: number; start: number } | null>(null);
  const items = ws.screenings.filter((item) => item.date === date);
  const others = ws.others.filter((item) => item.date === date);
  const hours = Array.from(
    { length: Math.floor((range.to - range.from) / 60) + 1 },
    (_, index) => range.from + index * 60
  );
  const editable = ws.can.update && !dayjs().isAfter(dayjs(date), "day");
  const isToday = dayjs(date).isSame(dayjs(), "day");
  const now = dayjs().hour() * 60 + dayjs().minute();
  const { drag } = schedule;
  const draggedId = drag?.source.kind === "move" ? drag.source.item.id : undefined;

  /** Giờ của chỗ trống đang mở menu, giữ vạch đánh dấu trong lúc chọn. */
  const [menuSlot, setMenuSlot] = useState<{ roomId: number; start: number } | null>(null);
  const marker = menus.menu.isOpen ? menuSlot : hover;
  const openAdd = (slot: QuickSlot) => {
    onSelect([]);
    setHover(null);
    setAdding(slot);
  };

  const startAt = (event: React.MouseEvent<HTMLElement>, roomId: number) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const raw = range.from + ((event.clientX - rect.left) / rect.width) * (range.to - range.from);
    const before = [...items, ...others]
      .filter((item) => item.roomId === roomId && item.end <= raw + 10)
      .sort((left, right) => right.end - left.end)[0];
    // Bấm sát suất trước thì tự chừa 10 phút dọn phòng.
    const start =
      before && raw - before.end < 10 ? Math.ceil((before.end + 10) / 5) * 5 : snap(raw);
    return Math.min(start, 24 * 60 - 5);
  };

  return (
    <div className="relative h-full min-h-0 overflow-auto rounded-md border border-app-border bg-app-bg-container">
      <div className="flex h-full min-h-fit flex-col" style={{ width: `${zoom * 100}%` }}>
        <div className="sticky top-0 z-20 flex h-6 shrink-0 border-b border-app-border bg-app-bg-container">
          <div className="sticky left-0 z-30 w-20 shrink-0 border-r border-app-border bg-app-bg-container" />
          <div className="relative flex-1">
            {hours.slice(0, -1).map((hour) => (
              <span
                key={hour}
                className="absolute top-1 pl-1 text-[11px] leading-4 text-(--ant-color-text-secondary) tabular-nums"
                style={{ left: `${percent(hour, range)}%` }}
              >
                {formatMinutes(hour)}
              </span>
            ))}
          </div>
        </div>
        {ws.rooms.map((room) => {
          const inRoom = items.filter((item) => item.roomId === room.id);
          const target = drag?.target?.roomId === room.id ? drag.target : null;
          return (
            <div
              key={room.id}
              className="flex min-h-10 flex-1 border-b border-(--ant-color-border-secondary) last:border-b-0"
            >
              <button
                type="button"
                onClick={() => onSelect(inRoom.filter((item) => !item.isPastDay).map((i) => i.id))}
                onContextMenu={(event) => {
                  setMenuSlot(null);
                  menus.slot(event, { roomId: room.id, date });
                }}
                title="Chọn mọi suất của phòng trong ngày"
                className="sticky left-0 z-20 flex w-20 shrink-0 cursor-pointer flex-col justify-center border-r border-app-border bg-app-bg-container px-2 text-left hover:bg-(--ant-color-fill-tertiary)"
              >
                <span className="text-xs leading-4 font-semibold">{room.name}</span>
                <span className="text-[11px] leading-4 text-(--ant-color-text-secondary)">
                  {inRoom.length ? `${inRoom.length} suất` : "Trống"}
                </span>
              </button>
              <div
                data-track-room={room.id}
                className={cn("relative flex-1", editable && "cursor-copy")}
                onMouseMove={(event) =>
                  editable &&
                  event.target === event.currentTarget &&
                  setHover({ roomId: room.id, start: startAt(event, room.id) })
                }
                onMouseLeave={() => setHover(null)}
                onContextMenu={(event) => {
                  if (drag) return;
                  const start = startAt(event, room.id);
                  setMenuSlot(editable ? { roomId: room.id, start } : null);
                  menus.slot(event, { roomId: room.id, date, start }, () =>
                    openAdd({ roomId: room.id, date, start })
                  );
                }}
                onClick={(event) => {
                  if (event.target !== event.currentTarget) return;
                  onSelect([]);
                  if (editable) {
                    setHover(null);
                    setAdding({ roomId: room.id, date, start: startAt(event, room.id) });
                  }
                }}
              >
                {hours.slice(1).map((hour) => (
                  <span
                    key={hour}
                    className="pointer-events-none absolute inset-y-0 w-px bg-(--ant-color-border-secondary)"
                    style={{ left: `${percent(hour, range)}%` }}
                  />
                ))}
                {others
                  .filter((item) => item.roomId === room.id)
                  .map((item) => (
                    <Tooltip
                      key={item.id}
                      title={
                        drag || menus.menu.isOpen
                          ? undefined
                          : `Phòng đã có suất ${blockLabel(item)}`
                      }
                    >
                      <span
                        className="absolute inset-y-0 cursor-not-allowed border-x border-dashed border-(--ant-color-text-tertiary) bg-[repeating-linear-gradient(135deg,var(--ant-color-fill-secondary)_0_4px,transparent_4px_9px)]"
                        style={{
                          left: `${percent(item.start, range)}%`,
                          width: `${percent(item.end, range) - percent(item.start, range)}%`
                        }}
                      >
                        {/* Trùng với kế hoạch khác (dữ liệu có từ trước): vạch đỏ ở mép dưới, không che chữ của suất. */}
                        {findBlocking(items, item) && (
                          <span className="absolute inset-x-0 bottom-0 z-1 h-1.5 bg-[repeating-linear-gradient(135deg,var(--ant-color-error)_0_4px,var(--app-bg-container)_4px_8px)]" />
                        )}
                      </span>
                    </Tooltip>
                  ))}
                {inRoom.map((item) => (
                  <Block
                    key={item.id}
                    item={item}
                    color={ws.colorOf(item.filmId)}
                    edition={ws.editionOf(item.filmId)}
                    range={range}
                    selected={selectedIds.includes(item.id)}
                    dimmed={highlightFilmId !== undefined && highlightFilmId !== item.filmId}
                    dragging={draggedId === item.id}
                    draggable={editable}
                    menuOpen={menus.menu.isOpen}
                    active={menus.menu.activeKey === `screening-${item.id}`}
                    onContextMenu={(event) => {
                      setMenuSlot(null);
                      menus.screening(event, item, {
                        isTimeline: true,
                        onDetail: () => onSelect([item.id]),
                        onAddAfter: openAdd
                      });
                    }}
                    onPointerDown={(event) => schedule.startMove(event, item)}
                    onClick={(event) => {
                      event.stopPropagation();
                      if (event.ctrlKey || event.shiftKey || event.metaKey) {
                        onSelect(
                          selectedIds.includes(item.id)
                            ? selectedIds.filter((id) => id !== item.id)
                            : [...selectedIds, item.id]
                        );
                      } else onSelect([item.id]);
                    }}
                  />
                ))}
                {marker?.roomId === room.id && !adding && !drag && (
                  <span
                    className="pointer-events-none absolute inset-y-0 border-l border-dashed border-(--ant-color-primary-text)"
                    style={{ left: `${percent(marker.start, range)}%` }}
                  >
                    <span className="absolute top-1/2 left-1 -translate-y-1/2 rounded-sm bg-primary px-1 text-[11px] leading-4 whitespace-nowrap text-white tabular-nums">
                      + {formatMinutes(marker.start)}
                    </span>
                  </span>
                )}
                {target && drag && (
                  <span
                    className={cn(
                      "pointer-events-none absolute inset-y-0.5 z-20 rounded-md border-2 px-1.5 text-xs font-semibold tabular-nums",
                      target.blocked
                        ? "border-(--ant-color-error) bg-(--ant-color-error-bg)/80 text-(--ant-color-error)"
                        : "border-primary bg-primary/25 text-app-text"
                    )}
                    style={{
                      left: `${percent(target.start, range)}%`,
                      width: `${percent(target.start + drag.duration, range) - percent(target.start, range)}%`
                    }}
                  >
                    {formatMinutes(target.start)}
                  </span>
                )}
                {adding?.roomId === room.id && adding.date === date && (
                  <QuickAddPopover
                    ws={ws}
                    scheduler={scheduler}
                    slot={adding}
                    onClose={() => setAdding((current) => (current === adding ? null : current))}
                    onMore={(slot) => {
                      setAdding(null);
                      onMore(slot);
                    }}
                  >
                    <span
                      className="absolute inset-y-0.5 w-1 rounded-full bg-primary"
                      style={{ left: `${percent(adding.start ?? range.from, range)}%` }}
                    />
                  </QuickAddPopover>
                )}
                {isToday && now >= range.from && (
                  <span
                    className="pointer-events-none absolute inset-y-0 z-10 w-0.5 bg-(--ant-color-error)"
                    style={{ left: `${percent(now, range)}%` }}
                  />
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
};

/** Nhãn đi theo con trỏ khi kéo: phòng, giờ và lý do không thả được. */
export const DragHint = ({ ws, schedule }: { ws: PlanWorkspace; schedule: ScheduleDrag }) => {
  const { drag } = schedule;
  if (!drag) return null;
  const film = ws.slotFilms.get(drag.filmId);
  return (
    <div
      className="pointer-events-none fixed z-1000 max-w-72 rounded-md bg-(--ant-color-bg-spotlight) px-2 py-1 text-xs text-white shadow-lg"
      style={{ left: drag.x + 14, top: drag.y + 16 }}
    >
      <div className="font-medium">{film?.name}</div>
      {drag.target ? (
        <>
          <div className="tabular-nums">
            {ws.rooms.find((room) => room.id === drag.target?.roomId)?.name} ·{" "}
            {formatRange(drag.target.start, drag.target.start + drag.duration)}
          </div>
          {drag.target.blocked && (
            <div className="font-medium">Không thả được, trùng với {drag.target.blocked}</div>
          )}
        </>
      ) : (
        <div>Thả vào hàng của phòng chiếu</div>
      )}
    </div>
  );
};
