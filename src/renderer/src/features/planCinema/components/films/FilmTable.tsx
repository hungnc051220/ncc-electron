import {
  DeleteOutlined,
  HolderOutlined,
  SearchOutlined,
  VerticalAlignTopOutlined
} from "@ant-design/icons";
import type { DragEndEvent } from "@dnd-kit/core";
import { closestCenter, DndContext, PointerSensor, useSensor, useSensors } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import {
  arrayMove,
  SortableContext,
  useSortable,
  verticalListSortingStrategy
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import type { PlanFilmProps } from "@shared/types";
import type { TableProps } from "antd";
import { Button, Input } from "antd";
import { createContext, useContext, useMemo, useState } from "react";
import { useFilmActions } from "../../hooks/useFilmActions";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { formatDay, includesText } from "../../lib/schedule";
import type { PlanMenus } from "../schedule/usePlanMenus";
import { AddFilmsButton } from "./FilmLibrary";
import VersionTag from "./VersionTag";

type DragContextValue = Pick<
  ReturnType<typeof useSortable>,
  "attributes" | "listeners" | "setActivatorNodeRef"
> | null;
const RowDragContext = createContext<DragContextValue>(null);

/** Chỉ kéo bằng tay nắm để bấm dòng không bị nhầm thành kéo. */
const DragHandle = () => {
  const drag = useContext(RowDragContext);
  return (
    <button
      type="button"
      ref={drag?.setActivatorNodeRef}
      {...drag?.attributes}
      {...drag?.listeners}
      aria-label="Kéo để đổi thứ tự"
      className="cursor-grab touch-none text-(--ant-color-text-tertiary) hover:text-app-text"
    >
      <HolderOutlined />
    </button>
  );
};
const SortableRow = (
  props: React.HTMLAttributes<HTMLTableRowElement> & { "data-row-key": string }
) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: Number(props["data-row-key"]) });
  const value = useMemo(
    () => ({ attributes, listeners, setActivatorNodeRef }),
    [attributes, listeners, setActivatorNodeRef]
  );
  return (
    <RowDragContext.Provider value={value}>
      <tr
        {...props}
        ref={setNodeRef}
        style={{
          ...props.style,
          transform: CSS.Translate.toString(transform),
          transition,
          ...(isDragging
            ? { position: "relative", zIndex: 5, background: "var(--ant-color-bg-elevated)" }
            : {})
        }}
      />
    </RowDragContext.Provider>
  );
};
const PlainRow = (props: React.HTMLAttributes<HTMLTableRowElement>) => <tr {...props} />;

/** Danh sách phim của kế hoạch: kéo đổi thứ tự, đưa lên đầu, xóa nhiều, xem số suất và khoảng ngày chiếu. */
const FilmTable = ({
  ws,
  menus,
  onOpenFilm
}: {
  ws: PlanWorkspace;
  menus: PlanMenus;
  onOpenFilm: (filmId: number) => void;
}) => {
  const { reorder, confirmRemove } = useFilmActions(ws);
  const [selected, setSelected] = useState<number[]>([]);
  const [search, setSearch] = useState("");
  const [optimistic, setOptimistic] = useState<{ base: PlanFilmProps[]; list: PlanFilmProps[] }>();
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));

  const ordered = optimistic?.base === ws.films ? optimistic.list : ws.films;
  const films = search
    ? ordered.filter((film) => includesText(film.film?.filmName ?? "", search))
    : ordered;
  const canSort = ws.can.update && !search;
  const stats = useMemo(() => {
    const map = new Map<number, { count: number; from: string; to: string }>();
    ws.screenings.forEach((item) => {
      const stat = map.get(item.filmId) ?? { count: 0, from: item.date, to: item.date };
      stat.count += 1;
      if (item.date < stat.from) stat.from = item.date;
      if (item.date > stat.to) stat.to = item.date;
      map.set(item.filmId, stat);
    });
    return map;
  }, [ws.screenings]);
  const validSelected = selected.filter((id) => ws.films.some((film) => film.filmId === id));

  const apply = (list: PlanFilmProps[]) => {
    setOptimistic({ base: ws.films, list });
    void reorder(list).then((isSaved) => {
      if (!isSaved) setOptimistic(undefined);
    });
  };
  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    const from = ordered.findIndex((film) => film.filmId === active.id);
    const to = ordered.findIndex((film) => film.filmId === over.id);
    apply(arrayMove(ordered, from, to));
  };

  const columns: TableProps<PlanFilmProps>["columns"] = [
    ...(canSort ? [{ key: "drag", width: 36, render: () => <DragHandle /> }] : []),
    {
      title: "STT",
      key: "order",
      width: 56,
      align: "center" as const,
      render: (_, film) => ordered.indexOf(film) + 1
    },
    {
      title: "Tên phim",
      key: "filmName",
      render: (_, film) => (
        <span className="flex items-center gap-2">
          <span
            className="h-4 w-1 shrink-0 rounded-full"
            style={{ background: ws.colorOf(film.filmId) }}
          />
          <button
            type="button"
            className="cursor-pointer text-left hover:text-(--ant-color-link) hover:underline"
            onClick={() => onOpenFilm(film.filmId)}
          >
            {film.film?.filmName}
          </button>
        </span>
      )
    },
    {
      title: "Phiên bản",
      key: "versionCode",
      width: 96,
      render: (_, film) => <VersionTag code={film.film?.versionCode} />
    },
    {
      title: "Thời lượng",
      key: "duration",
      width: 104,
      align: "right" as const,
      render: (_, film) => `${film.film?.duration} phút`
    },
    {
      title: "Số suất",
      key: "count",
      width: 96,
      align: "right" as const,
      render: (_, film) => {
        const count = stats.get(film.filmId)?.count ?? 0;
        return count ? count : <span className="text-(--ant-color-warning)">Chưa có</span>;
      }
    },
    {
      title: "Ngày chiếu",
      key: "range",
      width: 170,
      render: (_, film) => {
        const stat = stats.get(film.filmId);
        if (!stat) return "–";
        return stat.from === stat.to
          ? formatDay(stat.from)
          : `${formatDay(stat.from)} – ${formatDay(stat.to)}`;
      }
    }
  ];

  const table = (
    <AutoHeightTable<PlanFilmProps>
      rowKey="filmId"
      size="small"
      bordered
      columns={columns}
      dataSource={films}
      loading={ws.isLoading}
      pagination={false}
      components={{ body: { row: canSort ? SortableRow : PlainRow } }}
      rowClassName={(film) => (menus.menu.activeKey === `film-${film.filmId}` ? "context-row" : "")}
      onRow={(film) => ({
        onContextMenu: (event) =>
          menus.film(event, film.filmId, {
            onOpen: () => onOpenFilm(film.filmId),
            onTop:
              canSort && ordered[0] !== film
                ? () => apply([film, ...ordered.filter((item) => item !== film)])
                : undefined
          })
      })}
      rowSelection={
        ws.can.delete || ws.can.update
          ? { selectedRowKeys: validSelected, onChange: (keys) => setSelected(keys as number[]) }
          : undefined
      }
    />
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <div className="flex min-h-8 shrink-0 flex-wrap items-center gap-2">
        {validSelected.length > 0 ? (
          <>
            <span className="text-sm">
              Đã chọn <b>{validSelected.length}</b> phim
            </span>
            {ws.can.update && (
              <Button
                icon={<VerticalAlignTopOutlined />}
                onClick={() => {
                  const top = ordered.filter((film) => validSelected.includes(film.filmId));
                  apply([
                    ...top,
                    ...ordered.filter((film) => !validSelected.includes(film.filmId))
                  ]);
                }}
              >
                Đưa lên đầu
              </Button>
            )}
            {ws.can.delete && (
              <Button
                danger
                icon={<DeleteOutlined />}
                onClick={() => confirmRemove(validSelected, () => setSelected([]))}
              >
                Xóa khỏi kế hoạch
              </Button>
            )}
            <Button type="text" onClick={() => setSelected([])}>
              Bỏ chọn
            </Button>
          </>
        ) : (
          <Input
            allowClear
            className="w-64"
            prefix={<SearchOutlined />}
            placeholder="Tìm trong danh sách phim"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
          />
        )}
        <div className="ml-auto">
          <AddFilmsButton ws={ws} />
        </div>
      </div>
      <div className="min-h-0 flex-1">
        {canSort ? (
          <DndContext
            sensors={sensors}
            collisionDetection={closestCenter}
            modifiers={[restrictToVerticalAxis]}
            onDragEnd={onDragEnd}
          >
            <SortableContext
              items={films.map((film) => film.filmId)}
              strategy={verticalListSortingStrategy}
            >
              {table}
            </SortableContext>
          </DndContext>
        ) : (
          table
        )}
      </div>
    </div>
  );
};

export default FilmTable;
