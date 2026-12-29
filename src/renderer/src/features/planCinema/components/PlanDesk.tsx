// Bàn xếp lịch: bốn chế độ xem trên cùng dữ liệu (Xếp lịch, Bảng tuần, Danh sách suất, Danh sách phim).
import {
  ArrowLeftOutlined,
  LeftOutlined,
  MenuUnfoldOutlined,
  PlusOutlined,
  RightOutlined,
  WarningFilled,
  ZoomInOutlined,
  ZoomOutOutlined
} from "@ant-design/icons";
import { Button, Drawer, Empty, Segmented, Space, Tooltip } from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import type { ComposerInitial } from "../hooks/useComposer";
import type { PlanScheduler } from "../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../hooks/usePlanWorkspace";
import { rangeOf, useScheduleDrag } from "../hooks/useScheduleDrag";
import { useScreeningSelection } from "../hooks/useScreeningSelection";
import { findBlocking, shiftDate, type Screening } from "../lib/schedule";
import ComposerForm from "./composer/ComposerForm";
import FilmTable from "./films/FilmTable";
import FilmTray from "./films/FilmTray";
import AddDayButton from "./schedule/AddDayButton";
import CopyModal from "./schedule/CopyModal";
import DayStrip from "./schedule/DayStrip";
import RepricingButton from "./schedule/RepricingButton";
import ScreeningDetail from "./schedule/ScreeningDetail";
import ScreeningTable from "./schedule/ScreeningTable";
import SelectionBar from "./schedule/SelectionBar";
import { DragHint, Timeline } from "./schedule/Timeline";
import TraySplit from "./schedule/TraySplit";
import { usePlanMenus } from "./schedule/usePlanMenus";
import WeekMatrix from "./schedule/WeekMatrix";

type View = "timeline" | "week" | "table" | "films";

/** Bảy ngày chứa `date`, tính theo tuần bắt đầu từ ngày đầu của kế hoạch (tuần phim từ thứ Sáu). */
const weekOf = (first: string, date: string) => {
  const start = shiftDate(first, Math.floor(dayjs(date).diff(dayjs(first), "day") / 7) * 7);
  return Array.from({ length: 7 }, (_, index) => shiftDate(start, index));
};

const PlanDesk = ({ ws, scheduler }: { ws: PlanWorkspace; scheduler: PlanScheduler }) => {
  // Component được mount lại theo từng kế hoạch: mặc định hôm nay nếu nằm trong kế hoạch, không thì ngày đầu tiên.
  // Kế hoạch mới chưa có ngày nào thì `date` trống cho tới khi người dùng thêm ngày.
  const { watchDays } = ws;
  const [picked, setPicked] = useState<string>();
  const today = dayjs().format("YYYY-MM-DD");
  const date: string | undefined = picked ?? (ws.days.includes(today) ? today : ws.days[0]);
  const setDate = setPicked;
  const [view, setView] = useState<View>("timeline");
  const [rowMode, setRowMode] = useState<"film" | "room">("film");
  const [panelOpen, setPanelOpen] = useState(true);
  const [zoom, setZoom] = useState(1);
  const [highlighted, setHighlighted] = useState<number>();
  const [bulk, setBulk] = useState<ComposerInitial | null>(null);
  const [copying, setCopying] = useState<Screening[] | null>(null);
  const [allDays, setAllDays] = useState(false);
  const selection = useScreeningSelection(ws);
  const ofDay = ws.screenings.filter((item) => item.date === date);
  const range = rangeOf(ofDay);
  const schedule = useScheduleDrag({
    ws,
    date,
    range,
    onMove: (item, target) => void scheduler.move(item, target),
    onCreate: (filmId, target) => date && void scheduler.create([{ filmId, date, ...target }])
  });
  const weekDate = date ?? shiftDate(today, 1);
  const week = weekOf(ws.days[0] ?? weekDate, weekDate);
  const [weekStart, weekEnd] = [week[0], week[6]];
  useEffect(() => {
    if (view === "week") watchDays(weekStart, weekEnd);
    else if (date) watchDays(date);
  }, [date, view, watchDays, weekEnd, weekStart]);
  const inView = view === "week" ? ws.screenings : ofDay;
  const conflicts = inView.filter((item) => item.conflictWith);
  const overlapped = inView.filter((item) => findBlocking(ws.others, item));
  const { items: selected, clear } = selection;
  const menus = usePlanMenus({
    ws,
    scheduler,
    selection,
    onCopy: setCopying,
    onBulkAdd: setBulk,
    onOpenDay: (day) => {
      setDate(day);
      setView("timeline");
      setPanelOpen(true);
    },
    onRemoveDay: (day) => removeDay(day)
  });
  const removeDay = (day: string) =>
    scheduler.confirmRemoveDay(day, () => {
      // Bảng tuần đang đứng ở tuần này thì giữ nguyên tuần.
      if (view !== "week") setPicked((current) => (current === day ? undefined : current));
      clear();
    });

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement;
      if (target.closest("input, textarea, .ant-modal, .ant-drawer, .ant-popover")) return;
      if (event.key === "Escape") {
        clear();
        setHighlighted(undefined);
      }
      if (event.key === "Delete" && selected.length && ws.can.delete) {
        scheduler.confirmDelete(selected, clear);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  /** Bảng tuần: chọn hết các suất lỗi, chuyển tới tuần có suất đầu tiên và cuộn tới đó. */
  const revealInWeek = (items: Screening[]) => {
    setDate(items[0].date);
    selection.set(items.map((item) => item.id));
    setTimeout(
      () =>
        document
          .querySelector(`[data-screening="${items[0].id}"]`)
          ?.scrollIntoView({ block: "center" }),
      50
    );
  };
  const tableItems = ws.screenings
    .filter((item) => allDays || item.date === date)
    .sort((a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.roomId - b.roomId);
  const single = view === "timeline" && selected.length === 1 ? selected[0] : null;

  const emptyDays = (
    <div className="flex h-full items-center justify-center rounded-md border border-app-border">
      <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Kế hoạch chưa có ngày chiếu nào">
        {ws.can.update && <AddDayButton ws={ws} onAdded={setDate} labeled />}
      </Empty>
    </div>
  );

  return (
    <>
      {/* Hàng chế độ xem: chiều cao cố định, thẻ ngày nằm ở hàng riêng nên đổi chế độ không làm nút xê dịch. */}
      <div className="flex h-8 shrink-0 items-center justify-between gap-6">
        <Segmented<View>
          className="shrink-0"
          value={view}
          onChange={(next) => {
            setView(next);
            clear();
            // Bảng tuần xem được tuần ngoài kế hoạch: rời đi thì về ngày của kế hoạch, không tự thêm ngày.
            if (picked && !ws.days.includes(picked)) setPicked(undefined);
          }}
          options={[
            { value: "timeline", label: "Xếp lịch" },
            { value: "week", label: "Bảng tuần" },
            { value: "table", label: "Danh sách suất" },
            { value: "films", label: "Danh sách phim" }
          ]}
        />
        {view !== "films" &&
          (selected.length > (view === "timeline" ? 1 : 0) ? (
            <SelectionBar
              ws={ws}
              scheduler={scheduler}
              items={selected}
              onClear={clear}
              onCopy={setCopying}
            />
          ) : (
            <div className="flex shrink-0 gap-3">
              <RepricingButton
                ws={ws}
                date={view === "week" ? week[0] : view === "table" && allDays ? ws.days[0] : date}
              />
              {ws.can.update && (
                <Button
                  icon={<PlusOutlined />}
                  onClick={() => setBulk(view === "week" || !date ? {} : { dates: [date] })}
                >
                  Thêm hàng loạt
                </Button>
              )}
            </div>
          ))}
      </div>
      {view !== "films" && (view === "week" || date) && (
        <div className="flex min-h-12 shrink-0 items-center justify-between gap-6">
          {view === "week" && (
            <div className="flex shrink-0 items-center gap-6">
              <Segmented<"film" | "room">
                value={rowMode}
                onChange={(next) => {
                  setRowMode(next);
                  clear();
                }}
                options={[
                  { value: "film", label: "Theo phim" },
                  { value: "room", label: "Theo phòng" }
                ]}
              />
              <div className="flex items-center gap-1">
                <Tooltip title="Tuần trước">
                  <Button
                    type="text"
                    icon={<LeftOutlined />}
                    onClick={() => setDate(shiftDate(week[0], -7))}
                    aria-label="Tuần trước"
                  />
                </Tooltip>
                <span className="text-sm font-semibold whitespace-nowrap tabular-nums">
                  {dayjs(week[0]).format("DD/MM")} – {dayjs(week[6]).format("DD/MM/YYYY")}
                </span>
                <Tooltip title="Tuần sau">
                  <Button
                    type="text"
                    icon={<RightOutlined />}
                    onClick={() => setDate(shiftDate(week[0], 7))}
                    aria-label="Tuần sau"
                  />
                </Tooltip>
              </div>
            </div>
          )}
          {view !== "week" && date && (
            <DayStrip
              ws={ws}
              date={view === "table" && allDays ? null : date}
              allowAll={view === "table"}
              onChange={(next) => {
                setAllDays(next === null);
                if (next) setDate(next);
                clear();
              }}
              onCopyDay={() => setCopying(ofDay)}
              onClearDay={() => scheduler.confirmDelete(ofDay)}
              onRemoveDay={removeDay}
              onDayMenu={(event, day) =>
                menus.day(
                  event,
                  day,
                  day === date && !(view === "table" && allDays)
                    ? undefined
                    : () => {
                        setAllDays(false);
                        setDate(day);
                        clear();
                      }
                )
              }
            />
          )}
          {view !== "table" && (
            <div className="flex h-12 shrink-0 items-center gap-3 self-start">
              {conflicts.length > 0 && (
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<WarningFilled />}
                  onClick={() =>
                    view === "week" ? revealInWeek(conflicts) : selection.set([conflicts[0].id])
                  }
                >
                  {conflicts.length} suất trùng giờ
                </Button>
              )}
              {overlapped.length > 0 && (
                <Tooltip title="Suất trùng phòng, trùng giờ với kế hoạch khác. Bấm để chọn các suất này.">
                  <Button
                    type="text"
                    size="small"
                    danger
                    icon={<WarningFilled />}
                    onClick={() => {
                      if (view === "week") {
                        revealInWeek(overlapped);
                        return;
                      }
                      selection.set(overlapped.map((item) => item.id));
                      setPanelOpen(true);
                    }}
                  >
                    {overlapped.length} suất trùng kế hoạch khác
                  </Button>
                </Tooltip>
              )}
              {view === "timeline" && (
                <Space.Compact>
                  <Button
                    icon={<ZoomOutOutlined />}
                    disabled={zoom === 1}
                    onClick={() => setZoom(zoom - 0.5)}
                    aria-label="Thu nhỏ"
                  />
                  <Button
                    icon={<ZoomInOutlined />}
                    disabled={zoom === 2.5}
                    onClick={() => setZoom(zoom + 0.5)}
                    aria-label="Phóng to"
                  />
                </Space.Compact>
              )}
            </div>
          )}
        </div>
      )}
      {view === "films" && (
        <div className="min-h-0 flex-1">
          <FilmTable
            ws={ws}
            menus={menus}
            onOpenFilm={(filmId) => {
              setHighlighted(filmId);
              setView("timeline");
            }}
          />
        </div>
      )}
      {view === "week" && (
        <div className="min-h-0 flex-1">
          <WeekMatrix
            key={rowMode}
            ws={ws}
            scheduler={scheduler}
            rowMode={rowMode}
            days={week}
            selection={selection}
            menus={menus}
            onCopy={setCopying}
            onOpenDay={(day) => {
              setDate(day);
              setView("timeline");
              clear();
            }}
          />
        </div>
      )}
      {view === "table" && (
        <div className="min-h-0 flex-1">
          {date ? (
            <ScreeningTable
              ws={ws}
              scheduler={scheduler}
              items={tableItems}
              menus={menus}
              showDate={allDays}
              selectedIds={selection.ids}
              onSelect={selection.set}
              onOpen={(item) => {
                setDate(item.date);
                setView("timeline");
                selection.set([item.id]);
              }}
            />
          ) : (
            emptyDays
          )}
        </div>
      )}
      {view === "timeline" && (
        <TraySplit
          open={panelOpen}
          collapsed={
            <Tooltip title="Hiện khay phim" placement="right">
              <Button
                className="h-full!"
                icon={<MenuUnfoldOutlined />}
                onClick={() => setPanelOpen(true)}
                aria-label="Hiện khay phim"
              />
            </Tooltip>
          }
          tray={
            single ? (
              <div className="flex h-full flex-col gap-2 overflow-y-auto">
                <Button
                  type="text"
                  size="small"
                  className="self-start"
                  icon={<ArrowLeftOutlined />}
                  onClick={clear}
                >
                  Danh sách phim
                </Button>
                <ScreeningDetail key={single.id} ws={ws} scheduler={scheduler} item={single} />
              </div>
            ) : (
              <FilmTray
                ws={ws}
                date={date}
                schedule={schedule}
                highlighted={highlighted}
                menus={menus}
                onHighlight={setHighlighted}
                onCollapse={() => setPanelOpen(false)}
              />
            )
          }
        >
          {date ? (
            <Timeline
              ws={ws}
              scheduler={scheduler}
              date={date}
              range={range}
              schedule={schedule}
              menus={menus}
              selectedIds={selection.ids}
              onSelect={(ids) => {
                selection.set(ids);
                if (ids.length === 1) setPanelOpen(true);
              }}
              highlightFilmId={highlighted}
              zoom={zoom}
              onMore={(slot) =>
                setBulk({
                  filmId: slot.filmId,
                  dates: [slot.date],
                  roomIds: [slot.roomId],
                  times: slot.start === undefined ? [] : [slot.start]
                })
              }
            />
          ) : (
            emptyDays
          )}
        </TraySplit>
      )}
      <DragHint ws={ws} schedule={schedule} />
      {menus.menu.node}
      <CopyModal ws={ws} scheduler={scheduler} items={copying} onClose={() => setCopying(null)} />
      <Drawer
        open={Boolean(bulk)}
        onClose={() => setBulk(null)}
        title="Thêm suất hàng loạt"
        size={400}
        destroyOnHidden
      >
        {bulk && <ComposerForm ws={ws} scheduler={scheduler} initial={bulk} />}
      </Drawer>
    </>
  );
};

export default PlanDesk;
