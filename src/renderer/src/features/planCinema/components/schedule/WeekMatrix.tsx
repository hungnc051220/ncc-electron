// Bảng tuần: ma trận phim × ngày hoặc phòng × ngày, nhập trực tiếp trong ô như bảng tính.
import {
  CopyOutlined,
  DeleteOutlined,
  MoreOutlined,
  PlusOutlined,
  WarningFilled
} from "@ant-design/icons";
import { cn } from "@renderer/lib/utils";
import type { InputRef } from "antd";
import { Button, Dropdown, Input, Popover, Tooltip } from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import type { ScreeningSelection } from "../../hooks/useScreeningSelection";
import {
  blockLabel,
  dayBadge,
  findBlocking,
  formatDay,
  formatMinutes,
  formatRange,
  planSlots,
  roomShort,
  type Screening,
  type SlotDraft
} from "../../lib/schedule";
import { parseCellEntry } from "../../lib/weekEntry";
import QuickAddPopover, { type QuickSlot } from "../composer/QuickAddPopover";
import VersionTag from "../films/VersionTag";
import ScreeningDetail from "./ScreeningDetail";
import type { PlanMenus } from "./usePlanMenus";

const CellInput = ({
  ws,
  scheduler,
  filmId,
  date,
  onClose
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  filmId: number;
  date: string;
  onClose: () => void;
}) => {
  const ref = useRef<InputRef>(null);
  const [text, setText] = useState("");
  const [saving, setSaving] = useState(false);
  useEffect(() => ref.current?.focus(), []);
  const { slots, errors } = parseCellEntry(text, ws.rooms);
  const drafts: SlotDraft[] = slots.map((slot) => ({ ...slot, filmId, date }));
  const planned = planSlots(drafts, ws.slotFilms, ws.busy);
  const conflict = planned.find((slot) => slot.conflict);
  return (
    <div className="w-full">
      <Input
        ref={ref}
        size="small"
        value={text}
        disabled={saving}
        placeholder="9h30 p3, 14h p1-3"
        status={conflict ? "error" : undefined}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={async (event) => {
          if (event.key === "Escape") onClose();
          if (event.key !== "Enter") return;
          if (!text.trim()) {
            onClose();
            return;
          }
          if (errors.length || !planned.length) return;
          setSaving(true);
          const count = await scheduler.create(drafts);
          setSaving(false);
          if (count) {
            setText("");
            setTimeout(() => ref.current?.focus(), 0);
          }
        }}
        onBlur={() => !text.trim() && onClose()}
      />
      {conflict ? (
        <span className="block text-[11px] leading-3.5 text-(--ant-color-error)">
          {formatMinutes(conflict.start)} trùng {conflict.conflict!.label}
        </span>
      ) : errors.length > 0 && text.includes(" ") ? (
        <span className="block text-[11px] leading-3.5 text-(--ant-color-warning)">
          Chưa hiểu: {errors[0]}
        </span>
      ) : (
        planned.length > 0 && (
          <span className="block text-[11px] leading-3.5 text-(--ant-color-text-secondary)">
            Enter để thêm {planned.length} suất
          </span>
        )
      )}
    </div>
  );
};

/** Phòng đã bị kế hoạch khác giữ trong ngày: chỉ ghi số suất, rê chuột để xem giờ. */
const OtherPlans = ({ ws, roomId, date }: { ws: PlanWorkspace; roomId: number; date: string }) => {
  const items = ws.others.filter((item) => item.roomId === roomId && item.date === date);
  if (!items.length) return null;
  return (
    <Tooltip
      title={
        <div className="space-y-0.5 text-xs">
          <div className="font-medium">Kế hoạch khác đã giữ phòng</div>
          {[...items]
            .sort((left, right) => left.start - right.start)
            .map((item) => (
              <div key={item.id}>
                {formatRange(item.start, item.end)} · {item.filmName}
              </div>
            ))}
        </div>
      }
    >
      <span className="w-full truncate rounded-sm bg-[repeating-linear-gradient(135deg,var(--ant-color-fill-secondary)_0_4px,transparent_4px_9px)] px-1 leading-4.5 text-(--ant-color-text-secondary)">
        {items.length} suất kế hoạch khác
      </span>
    </Tooltip>
  );
};

const WeekMatrix = ({
  ws,
  scheduler,
  rowMode,
  days,
  selection,
  menus,
  onCopy,
  onOpenDay
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  rowMode: "film" | "room";
  days: string[];
  selection: ScreeningSelection;
  menus: PlanMenus;
  onCopy: (items: Screening[]) => void;
  onOpenDay: (date: string) => void;
}) => {
  const [editing, setEditing] = useState<{ row: number; date: string } | null>(null);
  const [adding, setAdding] = useState<QuickSlot | null>(null);
  const [opened, setOpened] = useState<number>();
  const [dropTarget, setDropTarget] = useState<string>();
  const clashes = useMemo(
    () =>
      new Map(
        ws.screenings.flatMap((item) => {
          const other = item.conflictWith ?? findBlocking(ws.others, item);
          return other ? [[item.id, blockLabel(other)] as const] : [];
        })
      ),
    [ws.others, ws.screenings]
  );
  const rows =
    rowMode === "film"
      ? ws.films.map((film) => ({
          id: film.filmId,
          name: film.film?.filmName ?? "",
          note: `${film.film?.duration} phút`,
          version: film.film?.versionCode
        }))
      : ws.rooms.map((room) => ({ id: room.id, name: room.name, note: "", version: undefined }));
  const itemsOf = (rowId: number, date?: string) =>
    ws.screenings
      .filter(
        (item) =>
          (rowMode === "film" ? item.filmId : item.roomId) === rowId &&
          (!date || item.date === date)
      )
      .sort((a, b) => a.start - b.start || a.roomId - b.roomId);

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-app-border">
        <table className="w-full table-fixed border-separate border-spacing-0 text-xs">
          <colgroup>
            <col style={{ width: rowMode === "film" ? 188 : 84 }} />
            {days.map((day) => (
              <col key={day} />
            ))}
          </colgroup>
          <thead>
            <tr>
              <th className="sticky top-0 left-0 z-30 border-r border-b border-app-border bg-app-bg-container px-2 text-left font-semibold">
                {rowMode === "film" ? `${ws.films.length} phim` : `${ws.rooms.length} phòng`}
              </th>
              {days.map((day) => {
                const items = ws.screenings.filter((item) => item.date === day);
                const badge = dayBadge(ws.dayInfo.get(day));
                return (
                  <th
                    key={day}
                    onContextMenu={(event) => menus.day(event, day, () => onOpenDay(day))}
                    className="sticky top-0 z-20 border-r border-b border-app-border bg-app-bg-container px-2 py-1 text-left font-normal last:border-r-0"
                  >
                    <span className="flex items-center justify-between">
                      <span className="whitespace-nowrap">
                        <Tooltip title={badge?.text}>
                          <button
                            type="button"
                            title="Mở lịch ngày này"
                            onClick={() => onOpenDay(day)}
                            className="cursor-pointer font-semibold hover:text-(--ant-color-link) hover:underline"
                          >
                            {formatDay(day)}
                          </button>
                          {badge && (
                            <span className="ml-1 text-(--ant-color-error)">{badge.short}</span>
                          )}
                        </Tooltip>
                        <span className="block text-(--ant-color-text-secondary)">
                          {items.length ? `${items.length} suất` : "Trống"}
                        </span>
                      </span>
                      <Dropdown
                        trigger={["click"]}
                        menu={{
                          items: [
                            {
                              key: "copy",
                              icon: <CopyOutlined />,
                              label: "Sao chép cả ngày sang ngày khác",
                              disabled: !items.length || !ws.can.update
                            },
                            {
                              key: "clear",
                              danger: true,
                              icon: <DeleteOutlined />,
                              label: "Xóa mọi suất trong ngày",
                              disabled: !items.length || !ws.can.delete
                            }
                          ],
                          onClick: ({ key }) =>
                            key === "copy" ? onCopy(items) : scheduler.confirmDelete(items)
                        }}
                      >
                        <Button
                          size="small"
                          type="text"
                          icon={<MoreOutlined />}
                          aria-label={`Thao tác ngày ${formatDay(day)}`}
                        />
                      </Dropdown>
                    </span>
                  </th>
                );
              })}
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id}>
                <th className="sticky left-0 z-10 border-r border-b border-app-border bg-app-bg-container p-0 text-left align-top font-normal">
                  <button
                    type="button"
                    title="Chọn mọi suất của hàng này"
                    onContextMenu={(event) => {
                      if (rowMode === "film") {
                        menus.film(event, row.id, {
                          items: itemsOf(row.id).filter((item) => days.includes(item.date)),
                          scope: "trong tuần"
                        });
                      }
                    }}
                    onClick={() =>
                      selection.set(
                        itemsOf(row.id)
                          .filter((item) => !item.isPastDay)
                          .map((item) => item.id)
                      )
                    }
                    className="flex w-full cursor-pointer gap-2 px-2 py-1.5 text-left hover:bg-(--ant-color-fill-tertiary)"
                  >
                    {rowMode === "film" && (
                      <span
                        className="w-1 shrink-0 rounded-full"
                        style={{ background: ws.colorOf(row.id) }}
                      />
                    )}
                    <span className="min-w-0">
                      <span className="line-clamp-2 text-[13px] leading-4 font-medium">
                        {row.name}
                      </span>
                      <span className="flex items-center gap-1 text-(--ant-color-text-secondary)">
                        {row.note && `${row.note} · `}
                        {itemsOf(row.id).length} suất
                        {row.version === "3D" && <VersionTag code="3D" />}
                      </span>
                    </span>
                  </button>
                </th>
                {days.map((day) => {
                  const cellKey = `${row.id}-${day}`;
                  const isEditing = editing?.row === row.id && editing?.date === day;
                  return (
                    <td
                      key={day}
                      data-cell={cellKey}
                      onContextMenu={(event) =>
                        menus.slot(
                          event,
                          rowMode === "film"
                            ? { filmId: row.id, date: day }
                            : { roomId: row.id, date: day },
                          () =>
                            rowMode === "film"
                              ? setEditing({ row: row.id, date: day })
                              : setAdding({ roomId: row.id, date: day })
                        )
                      }
                      className={cn(
                        "group h-12 border-r border-b border-(--ant-color-border-secondary) p-1 align-top last:border-r-0",
                        ws.can.update && "cursor-text",
                        (dropTarget === cellKey ||
                          menus.menu.activeKey ===
                            `slot-${rowMode === "film" ? "" : row.id}-${rowMode === "film" ? row.id : ""}-${day}-`) &&
                          "bg-primary/15"
                      )}
                      onClick={(event) => {
                        if (
                          !ws.can.update ||
                          (event.target as HTMLElement).closest("button, input")
                        ) {
                          return;
                        }
                        if (rowMode === "film") setEditing({ row: row.id, date: day });
                        else setAdding({ roomId: row.id, date: day });
                      }}
                      onDragOver={(event) => {
                        if (!ws.can.update) return;
                        event.preventDefault();
                        setDropTarget(cellKey);
                      }}
                      onDragLeave={() => setDropTarget(undefined)}
                      onDrop={(event) => {
                        event.preventDefault();
                        setDropTarget(undefined);
                        const item = ws.screenings.find(
                          (s) => s.id === Number(event.dataTransfer.getData("text/plain"))
                        );
                        if (!item) return;
                        const target =
                          rowMode === "film"
                            ? { date: day, filmId: row.id }
                            : { date: day, roomId: row.id };
                        if (event.ctrlKey) {
                          void scheduler.create([
                            {
                              filmId: item.filmId,
                              roomId: item.roomId,
                              start: item.start,
                              ...target
                            }
                          ]);
                        } else void scheduler.move(item, target);
                      }}
                    >
                      <div className="flex flex-wrap gap-1">
                        {itemsOf(row.id, day).map((item) => (
                          <Popover
                            key={item.id}
                            open={opened === item.id}
                            onOpenChange={(open) => !open && setOpened(undefined)}
                            trigger="click"
                            placement="rightTop"
                            destroyOnHidden
                            content={
                              <div className="max-h-120 w-64 overflow-y-auto">
                                <ScreeningDetail
                                  ws={ws}
                                  scheduler={scheduler}
                                  item={item}
                                  onDeleted={() => setOpened(undefined)}
                                />
                              </div>
                            }
                          >
                            <button
                              type="button"
                              data-screening={item.id}
                              onContextMenu={(event) =>
                                menus.screening(event, item, { onDetail: () => setOpened(item.id) })
                              }
                              draggable={ws.can.update && !item.isPastDay}
                              onDragStart={(event) =>
                                event.dataTransfer.setData("text/plain", String(item.id))
                              }
                              title={`${item.filmName} · ${item.roomName} · ${formatRange(item.start, item.end)}${clashes.has(item.id) ? ` · Trùng giờ với ${clashes.get(item.id)}` : ""}`}
                              onClick={(event) => {
                                if (event.ctrlKey || event.shiftKey) {
                                  selection.set(
                                    selection.ids.includes(item.id)
                                      ? selection.ids.filter((id) => id !== item.id)
                                      : [...selection.ids, item.id]
                                  );
                                } else setOpened(item.id);
                              }}
                              className={cn(
                                "cursor-pointer rounded-sm border px-1 text-xs leading-4.5 whitespace-nowrap tabular-nums hover:border-primary",
                                selection.ids.includes(item.id) ||
                                  menus.menu.activeKey === `screening-${item.id}`
                                  ? "border-primary bg-primary/15 dark:bg-primary/35"
                                  : "border-app-border bg-(--ant-color-fill-quaternary)",
                                clashes.has(item.id) &&
                                  "border-(--ant-color-error) bg-(--ant-color-error-bg)",
                                rowMode === "room" && "w-full truncate text-left"
                              )}
                              style={
                                rowMode === "room"
                                  ? { borderLeft: `3px solid ${ws.colorOf(item.filmId)}` }
                                  : undefined
                              }
                            >
                              <b className="font-semibold">{formatMinutes(item.start)}</b>{" "}
                              {clashes.has(item.id) && (
                                <WarningFilled className="mr-1 text-(--ant-color-error)" />
                              )}
                              {rowMode === "room" && ws.editionOf(item.filmId) && (
                                <b className="mr-1 text-[10px] font-semibold">
                                  {ws.editionOf(item.filmId)}
                                </b>
                              )}
                              <span className="text-(--ant-color-text-secondary)">
                                {rowMode === "film" ? roomShort(item.roomName) : item.filmName}
                              </span>
                            </button>
                          </Popover>
                        ))}
                        {rowMode === "room" && <OtherPlans ws={ws} roomId={row.id} date={day} />}
                        {isEditing ? (
                          <CellInput
                            ws={ws}
                            scheduler={scheduler}
                            filmId={row.id}
                            date={day}
                            onClose={() => setEditing(null)}
                          />
                        ) : (
                          ws.can.update && (
                            <span className="px-1 leading-4.5 text-(--ant-color-link) opacity-0 group-hover:opacity-100">
                              <PlusOutlined />
                            </span>
                          )
                        )}
                        {adding &&
                          adding.roomId === row.id &&
                          adding.date === day &&
                          rowMode === "room" && (
                            <QuickAddPopover
                              ws={ws}
                              scheduler={scheduler}
                              slot={adding}
                              onClose={() =>
                                setAdding((current) => (current === adding ? null : current))
                              }
                            >
                              <span className="h-4.5 w-1 rounded-full bg-primary" />
                            </QuickAddPopover>
                          )}
                      </div>
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <span className="shrink-0 text-xs text-(--ant-color-text-secondary)">
        {!ws.can.update
          ? "Bấm vào suất để xem chi tiết."
          : rowMode === "film"
            ? 'Bấm vào ô rồi gõ giờ và phòng, ví dụ "9h30 p3, 14h p1-3", Enter để thêm. Kéo suất sang ô khác để dời, giữ Ctrl để sao chép.'
            : "Bấm vào ô để thêm suất cho phòng. Kéo suất sang ô khác để dời, giữ Ctrl để sao chép."}
      </span>
    </div>
  );
};

export default WeekMatrix;
