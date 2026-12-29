import { MenuFoldOutlined } from "@ant-design/icons";
import { cn } from "@renderer/lib/utils";
import { Button, Empty, Tooltip } from "antd";
import { useMemo } from "react";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import type { ScheduleDrag } from "../../hooks/useScheduleDrag";
import type { PlanMenus } from "../schedule/usePlanMenus";
import { AddFilmsButton } from "./FilmLibrary";
import VersionTag from "./VersionTag";

/** Khay phim: kéo phim vào phòng để tạo suất, bấm để làm nổi các suất của phim. */
const FilmTray = ({
  ws,
  date,
  schedule,
  highlighted,
  menus,
  onHighlight,
  onCollapse
}: {
  ws: PlanWorkspace;
  date?: string;
  schedule: ScheduleDrag;
  highlighted?: number;
  menus: PlanMenus;
  onHighlight: (filmId?: number) => void;
  onCollapse: () => void;
}) => {
  const counts = useMemo(() => {
    const map = new Map<number, { day: number; all: number }>();
    ws.screenings.forEach((item) => {
      const entry = map.get(item.filmId) ?? { day: 0, all: 0 };
      entry.all += 1;
      if (item.date === date) entry.day += 1;
      map.set(item.filmId, entry);
    });
    return map;
  }, [date, ws.screenings]);
  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex h-8 shrink-0 items-center gap-1">
        <Tooltip title="Ẩn khay phim">
          <Button
            type="text"
            size="small"
            icon={<MenuFoldOutlined />}
            onClick={onCollapse}
            aria-label="Ẩn khay phim"
          />
        </Tooltip>
        <span className="mr-auto text-sm font-semibold">Phim ({ws.films.length})</span>
        <AddFilmsButton ws={ws} type="default" label="Thêm" />
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto">
        {ws.films.map((film) => {
          const count = counts.get(film.filmId);
          const active = highlighted === film.filmId;
          return (
            <button
              key={film.filmId}
              type="button"
              data-tray-film={film.filmId}
              onPointerDown={(event) =>
                ws.can.update && schedule.startNew(event, film.filmId, film.film?.duration ?? 0)
              }
              onClick={() => onHighlight(active ? undefined : film.filmId)}
              onContextMenu={(event) =>
                menus.film(event, film.filmId, {
                  items: ws.screenings.filter(
                    (item) => item.filmId === film.filmId && item.date === date
                  ),
                  scope: "trong ngày",
                  dates: date ? [date] : [],
                  highlighted: active,
                  onHighlight: () => onHighlight(active ? undefined : film.filmId)
                })
              }
              className={cn(
                "mb-1 flex w-full touch-none items-center gap-2 rounded-md border px-2 py-1 text-left select-none",
                ws.can.update ? "cursor-grab" : "cursor-pointer",
                active || menus.menu.activeKey === `film-${film.filmId}`
                  ? "border-primary bg-primary/10 dark:bg-primary/30"
                  : "border-(--ant-color-border-secondary) hover:border-primary"
              )}
            >
              <span
                className="min-h-8 w-1 shrink-0 self-stretch rounded-full"
                style={{ background: ws.colorOf(film.filmId) }}
              />
              <span className="min-w-0 flex-1">
                {/* Hiện đủ tên: các bản của một phim (3D, INFINITY VISION…) chỉ khác nhau ở cuối tên. */}
                <span className="block text-[13px] leading-4.5 wrap-break-word">
                  {film.film?.filmName}
                </span>
                <span className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-xs leading-4 text-(--ant-color-text-secondary)">
                  {film.film?.duration} phút
                  {film.film?.versionCode === "3D" && <VersionTag code="3D" />}
                  <span className="ml-auto tabular-nums">
                    {count ? (
                      <>
                        Hiển thị{" "}
                        <b
                          className={cn(
                            "font-bold",
                            count.day > 0 && "text-primary dark:text-indigo-300"
                          )}
                        >
                          {count.day}
                        </b>
                        /{count.all} suất
                      </>
                    ) : (
                      <span className="text-(--ant-color-warning)">Chưa xếp suất</span>
                    )}
                  </span>
                </span>
              </span>
            </button>
          );
        })}
        {ws.films.length === 0 && (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="Chưa có phim trong kế hoạch" />
        )}
      </div>
      <div className="flex shrink-0 flex-col gap-1 text-xs text-(--ant-color-text-secondary)">
        <span>
          {ws.can.update && "Kéo phim vào phòng để xếp suất. "}Số suất: ngày đang xem / cả kế hoạch.
        </span>
        <span className="flex items-center gap-1.5">
          <span className="h-3.5 w-6 shrink-0 border-x border-dashed border-(--ant-color-text-tertiary) bg-[repeating-linear-gradient(135deg,var(--ant-color-fill-secondary)_0_4px,transparent_4px_9px)]" />
          Kế hoạch khác đã giữ phòng
        </span>
      </div>
    </div>
  );
};

export default FilmTray;
