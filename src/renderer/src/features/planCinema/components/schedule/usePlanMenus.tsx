// Menu chuột phải của "Bàn xếp lịch". Chỉ gọi lại các thao tác đã có, cùng quyền và cùng hộp thoại xác nhận.
import {
  AimOutlined,
  ArrowRightOutlined,
  CheckSquareOutlined,
  CloseOutlined,
  CopyOutlined,
  DeleteOutlined,
  EditOutlined,
  GlobalOutlined,
  PlusOutlined,
  StopOutlined,
  SwapOutlined,
  UnorderedListOutlined,
  VerticalAlignTopOutlined
} from "@ant-design/icons";
import { useContextMenu, type ContextMenuItems } from "@renderer/components/useContextMenu";
import dayjs from "dayjs";
import type { ComposerInitial } from "../../hooks/useComposer";
import { useFilmActions } from "../../hooks/useFilmActions";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import type { ScreeningSelection } from "../../hooks/useScreeningSelection";
import {
  findBlocking,
  formatDay,
  formatMinutes,
  formatRange,
  type Screening
} from "../../lib/schedule";
import type { QuickSlot } from "../composer/QuickAddPopover";

const DIVIDER = { type: "divider" as const };
const isPast = (date: string) => dayjs().isAfter(dayjs(date), "day");

const Title = ({ main, sub }: { main: string; sub?: string }) => (
  <span className="block max-w-72">
    <span className="block truncate text-[13px] font-semibold text-app-text">{main}</span>
    {sub && <span className="block truncate text-xs">{sub}</span>}
  </span>
);

export const usePlanMenus = ({
  ws,
  scheduler,
  selection,
  onCopy,
  onBulkAdd,
  onOpenDay,
  onRemoveDay
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  selection: ScreeningSelection;
  onCopy: (items: Screening[]) => void;
  onBulkAdd: (initial: ComposerInitial) => void;
  onOpenDay: (date: string) => void;
  onRemoveDay: (date: string) => void;
}) => {
  const menu = useContextMenu();
  const { confirmRemove } = useFilmActions(ws);
  const { can } = ws;
  const select = (items: Screening[]) =>
    selection.set(items.filter((item) => !item.isPastDay).map((item) => item.id));

  /** Chọn, sao chép và xóa một nhóm suất. Không có `removeLabel` thì không có mục xóa. */
  const groupItems = (items: Screening[], removeLabel?: string): ContextMenuItems =>
    items.length === 0
      ? []
      : [
          DIVIDER,
          ...(can.update || can.delete
            ? [
                {
                  key: "select",
                  icon: <CheckSquareOutlined />,
                  label: `Chọn ${items.length} suất`,
                  disabled: items.every((item) => item.isPastDay),
                  onClick: () => select(items)
                }
              ]
            : []),
          ...(can.update
            ? [
                {
                  key: "copy",
                  icon: <CopyOutlined />,
                  label: "Sao chép sang ngày khác…",
                  onClick: () => onCopy(items)
                }
              ]
            : []),
          ...(can.delete && removeLabel
            ? [
                DIVIDER,
                {
                  key: "delete",
                  danger: true,
                  icon: <DeleteOutlined />,
                  label: removeLabel,
                  disabled: items.every((item) => item.isPastDay),
                  onClick: () => scheduler.confirmDelete(items)
                }
              ]
            : [])
        ];

  const selectionItems = (items: Screening[]): ContextMenuItems => [
    ...(can.update
      ? [
          {
            key: "copy",
            icon: <CopyOutlined />,
            label: "Sao chép sang ngày khác…",
            onClick: () => onCopy(items)
          }
        ]
      : []),
    ...(can.online
      ? [
          {
            key: "online",
            icon: <GlobalOutlined />,
            label: "Bật bán online",
            onClick: () => void scheduler.setOnline(items, true)
          },
          {
            key: "offline",
            icon: <StopOutlined />,
            label: "Tắt bán online",
            onClick: () => void scheduler.setOnline(items, false)
          }
        ]
      : []),
    {
      key: "clear",
      icon: <CloseOutlined />,
      label: "Bỏ chọn",
      extra: "Esc",
      onClick: selection.clear
    },
    ...(can.delete
      ? [
          DIVIDER,
          {
            key: "delete",
            danger: true,
            icon: <DeleteOutlined />,
            label: `Xóa ${items.length} suất`,
            extra: "Delete",
            onClick: () => scheduler.confirmDelete(items, selection.clear)
          }
        ]
      : [])
  ];

  /** Suất chiếu. Bấm vào suất nằm trong nhóm đang chọn thì menu áp dụng cho cả nhóm. */
  const screening = (
    event: React.MouseEvent,
    item: Screening,
    actions: { onDetail?: () => void; onAddAfter?: (slot: QuickSlot) => void; isTimeline?: boolean }
  ) => {
    if (selection.items.length > 1 && selection.ids.includes(item.id)) {
      menu.show(event, {
        key: "selection",
        title: <Title main={`${selection.items.length} suất đang chọn`} />,
        items: selectionItems(selection.items)
      });
      return;
    }
    const after = Math.ceil((item.end + 10) / 5) * 5;
    const nextSlot = { roomId: item.roomId, date: item.date, start: after, filmId: item.filmId };
    const nextBusy = findBlocking(ws.busy, { ...nextSlot, end: after + item.duration });
    const targets = ws.rooms
      .filter((room) => room.id !== item.roomId)
      .map((room) => ({
        room,
        blocking: findBlocking(ws.busy, { ...item, roomId: room.id }, [item.id])
      }));
    const hasFreeRoom = targets.some((target) => !target.blocking);
    const sameFilm = ws.screenings.filter((s) => s.filmId === item.filmId && s.date === item.date);
    menu.show(event, {
      key: `screening-${item.id}`,
      title: (
        <Title
          main={item.filmName}
          sub={`${formatDay(item.date)} · ${formatRange(item.start, item.end)} · ${item.roomName}${item.isPastDay ? " · Đã qua ngày chiếu" : ""}`}
        />
      ),
      items: [
        ...(actions.onDetail
          ? [
              {
                key: "detail",
                icon: <EditOutlined />,
                label: can.update && !item.isPastDay ? "Xem, sửa chi tiết" : "Xem chi tiết",
                onClick: actions.onDetail
              }
            ]
          : []),
        ...(actions.isTimeline
          ? []
          : [
              {
                key: "open",
                icon: <AimOutlined />,
                label: "Mở trong Xếp lịch",
                onClick: () => {
                  onOpenDay(item.date);
                  selection.set([item.id]);
                }
              }
            ]),
        DIVIDER,
        ...(can.update
          ? [
              {
                key: "room",
                icon: <SwapOutlined />,
                label: "Chuyển sang phòng",
                ...(hasFreeRoom && !item.isPastDay
                  ? {
                      children: targets.map(({ room, blocking }) => ({
                        key: `room-${room.id}`,
                        label: room.name,
                        extra: blocking ? `Vướng suất ${formatMinutes(blocking.start)}` : "Trống",
                        disabled: Boolean(blocking),
                        onClick: () => void scheduler.move(item, { roomId: room.id })
                      }))
                    }
                  : { disabled: true, extra: item.isPastDay ? undefined : "Không có phòng trống" })
              },
              {
                key: "copy",
                icon: <CopyOutlined />,
                label: "Sao chép sang ngày khác…",
                onClick: () => onCopy([item])
              },
              {
                key: "after",
                icon: <PlusOutlined />,
                label: "Thêm suất kế tiếp",
                extra: `${nextBusy ? "Vướng " : ""}${formatMinutes(after)}`,
                disabled: item.isPastDay || after >= 1440 || Boolean(nextBusy),
                onClick: () =>
                  actions.onAddAfter
                    ? actions.onAddAfter(nextSlot)
                    : onBulkAdd({
                        filmId: item.filmId,
                        dates: [item.date],
                        roomIds: [item.roomId],
                        times: [after]
                      })
              }
            ]
          : []),
        ...(can.online
          ? [
              {
                key: "online",
                icon: item.online ? <StopOutlined /> : <GlobalOutlined />,
                label: item.online ? "Tắt bán online" : "Bật bán online",
                disabled: item.isPastDay,
                onClick: () => void scheduler.setOnline([item], !item.online)
              }
            ]
          : []),
        ...(sameFilm.length > 1 && (can.update || can.delete)
          ? [
              {
                key: "same",
                icon: <CheckSquareOutlined />,
                label: `Chọn ${sameFilm.length} suất của phim trong ngày`,
                disabled: item.isPastDay,
                onClick: () => select(sameFilm)
              }
            ]
          : []),
        ...(can.delete
          ? [
              DIVIDER,
              {
                key: "delete",
                danger: true,
                icon: <DeleteOutlined />,
                label: "Xóa suất chiếu",
                disabled: item.isPastDay,
                onClick: () => scheduler.confirmDelete([item])
              }
            ]
          : [])
      ]
    });
  };

  /** Chỗ trống, tên phòng hoặc ô của Bảng tuần. */
  const slot = (
    event: React.MouseEvent,
    target: { roomId?: number; filmId?: number; date: string; start?: number },
    onAdd?: () => void
  ) => {
    const { roomId, filmId, date, start } = target;
    const room = ws.rooms.find((item) => item.id === roomId);
    const film = filmId === undefined ? undefined : ws.slotFilms.get(filmId);
    const items = ws.screenings.filter(
      (item) =>
        item.date === date &&
        (roomId === undefined || item.roomId === roomId) &&
        (filmId === undefined || item.filmId === filmId)
    );
    const blocking =
      start === undefined || roomId === undefined
        ? null
        : findBlocking(ws.busy, { roomId, date, start, end: start + 1 });
    menu.show(event, {
      key: `slot-${roomId ?? ""}-${filmId ?? ""}-${date}-${start ?? ""}`,
      title: (
        <Title
          main={room?.name ?? film?.name ?? ""}
          sub={`${formatDay(date)}${isPast(date) ? " · Đã qua ngày chiếu" : ""}`}
        />
      ),
      items: [
        ...(can.update
          ? [
              ...(onAdd
                ? [
                    {
                      key: "add",
                      icon: <PlusOutlined />,
                      label:
                        start === undefined
                          ? "Thêm suất…"
                          : `Thêm suất lúc ${formatMinutes(start)}`,
                      extra: blocking ? "Phòng đang bận" : undefined,
                      disabled: isPast(date) || Boolean(blocking),
                      onClick: onAdd
                    }
                  ]
                : []),
              {
                key: "bulk",
                icon: <UnorderedListOutlined />,
                label: "Thêm hàng loạt…",
                disabled: isPast(date),
                onClick: () =>
                  onBulkAdd({
                    filmId,
                    dates: [date],
                    roomIds: roomId === undefined ? undefined : [roomId]
                  })
              }
            ]
          : []),
        ...groupItems(items, `Xóa ${items.length} suất ${room ? "của phòng" : "trong ô"}`)
      ]
    });
  };

  const day = (event: React.MouseEvent, date: string, onOpen?: () => void) => {
    const items = ws.screenings.filter((item) => item.date === date);
    menu.show(event, {
      key: `day-${date}`,
      title: (
        <Title
          main={formatDay(date)}
          sub={items.length ? `${items.length} suất` : "Chưa có suất"}
        />
      ),
      items: [
        ...(onOpen
          ? [{ key: "open", icon: <ArrowRightOutlined />, label: "Mở ngày này", onClick: onOpen }]
          : []),
        ...(can.update
          ? [
              {
                key: "bulk",
                icon: <UnorderedListOutlined />,
                label: "Thêm hàng loạt…",
                disabled: isPast(date),
                onClick: () => onBulkAdd({ dates: [date] })
              }
            ]
          : []),
        ...groupItems(items),
        // Ngày trống là thứ người lập tự thêm nên chỉ cần quyền sửa; ngày còn suất phải có quyền xóa.
        ...(ws.days.includes(date) && (items.length ? can.delete : can.update)
          ? [
              DIVIDER,
              {
                key: "remove",
                danger: true,
                icon: <DeleteOutlined />,
                label: "Xóa ngày",
                extra: items.length ? `Còn ${items.length} suất` : undefined,
                disabled: items.length > 0 && isPast(date),
                onClick: () => onRemoveDay(date)
              }
            ]
          : [])
      ]
    });
  };

  const film = (
    event: React.MouseEvent,
    filmId: number,
    options: {
      /** Các suất mà "Chọn" áp dụng: trong ngày (Xếp lịch) hoặc cả kế hoạch (Bảng tuần). */
      items?: Screening[];
      scope?: string;
      highlighted?: boolean;
      onHighlight?: () => void;
      onOpen?: () => void;
      onTop?: () => void;
      dates?: string[];
    }
  ) => {
    const info = ws.films.find((item) => item.filmId === filmId);
    const total = ws.screenings.filter((item) => item.filmId === filmId).length;
    const { items = [] } = options;
    menu.show(event, {
      key: `film-${filmId}`,
      title: (
        <Title
          main={info?.film?.filmName ?? ""}
          sub={`${info?.film?.duration} phút · ${total ? `${total} suất trong kế hoạch` : "Chưa xếp suất"}`}
        />
      ),
      items: [
        ...(options.onHighlight
          ? [
              {
                key: "highlight",
                icon: <AimOutlined />,
                label: options.highlighted ? "Bỏ làm nổi" : "Làm nổi suất của phim",
                onClick: options.onHighlight
              }
            ]
          : []),
        ...(options.onOpen
          ? [
              {
                key: "open",
                icon: <AimOutlined />,
                label: "Mở trong Xếp lịch",
                onClick: options.onOpen
              }
            ]
          : []),
        ...(can.update
          ? [
              {
                key: "bulk",
                icon: <UnorderedListOutlined />,
                label: "Thêm suất cho phim này…",
                onClick: () => onBulkAdd({ filmId, dates: options.dates })
              }
            ]
          : []),
        ...(items.length && (can.update || can.delete)
          ? [
              {
                key: "select",
                icon: <CheckSquareOutlined />,
                label: `Chọn ${items.length} suất ${options.scope}`,
                onClick: () => select(items)
              }
            ]
          : []),
        ...(options.onTop
          ? [
              {
                key: "top",
                icon: <VerticalAlignTopOutlined />,
                label: "Đưa lên đầu danh sách",
                onClick: options.onTop
              }
            ]
          : []),
        ...(can.delete
          ? [
              DIVIDER,
              {
                key: "remove",
                danger: true,
                icon: <DeleteOutlined />,
                label: "Xóa phim khỏi kế hoạch",
                extra: total ? "Còn suất" : undefined,
                disabled: total > 0,
                onClick: () => confirmRemove([filmId])
              }
            ]
          : [])
      ]
    });
  };

  return { menu, screening, slot, day, film };
};
export type PlanMenus = ReturnType<typeof usePlanMenus>;
