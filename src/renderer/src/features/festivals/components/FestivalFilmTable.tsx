import { HolderOutlined } from "@ant-design/icons";
import { DndContext, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import type { FestivalIneligibleFilm } from "@shared/types";
import { Button, Switch, Table, Tag, Tooltip, type TableProps } from "antd";
import { Trash2 } from "lucide-react";
import { createContext, useContext, useMemo, type CSSProperties, type HTMLAttributes } from "react";
import {
  FILM_WARNING_LABEL,
  filmDisplayName,
  getIneligibleReasonLabel,
  moveFilmRow,
  type FestivalFilmRow
} from "../festival.utils";
import { FilmPoster, ScheduleCell } from "./FestivalFilmPickerModal";
import { createSortAccessibility, useFestivalSortSensors } from "./festivalSortable";

type HandleProps = Pick<
  ReturnType<typeof useSortable>,
  "attributes" | "listeners" | "setActivatorNodeRef"
>;

const RowHandleContext = createContext<HandleProps | null>(null);

/** Drag handle: rows are only dragged from here so the switch / remove button keep working. */
const DragHandle = ({ disabled, label }: { disabled: boolean; label: string }) => {
  const handle = useContext(RowHandleContext);
  return (
    <Button
      type="text"
      size="small"
      aria-label={label}
      disabled={disabled}
      icon={<HolderOutlined />}
      className={disabled ? "" : "cursor-grab! touch-none"}
      ref={handle?.setActivatorNodeRef}
      {...(disabled ? {} : { ...handle?.attributes, ...handle?.listeners })}
    />
  );
};

interface SortableRowProps extends HTMLAttributes<HTMLTableRowElement> {
  "data-row-key": string;
}

const SortableRow = (props: SortableRowProps) => {
  const {
    attributes,
    listeners,
    setNodeRef,
    setActivatorNodeRef,
    transform,
    transition,
    isDragging
  } = useSortable({ id: Number(props["data-row-key"]) });
  const style: CSSProperties = {
    ...props.style,
    transform: CSS.Translate.toString(transform),
    transition,
    ...(isDragging ? { position: "relative", zIndex: 20 } : {})
  };
  const handle = useMemo(
    () => ({ attributes, listeners, setActivatorNodeRef }),
    [attributes, listeners, setActivatorNodeRef]
  );

  return (
    <RowHandleContext.Provider value={handle}>
      <tr
        {...props}
        ref={setNodeRef}
        style={style}
        className={`${props.className ?? ""} ${isDragging ? "bg-blue-50 shadow-md dark:bg-slate-800" : ""}`}
      />
    </RowHandleContext.Provider>
  );
};

interface FestivalFilmTableProps {
  rows: FestivalFilmRow[];
  editable: boolean;
  ineligible: FestivalIneligibleFilm[];
  onChange: (rows: FestivalFilmRow[]) => void;
}

const EMPTY_TEXT = "Chưa có phim nào. Bấm “Thêm phim” để chọn phim Liên hoan phim.";

/** One full frame around the table (antd `bordered` only draws the left edge below the last row). */
const TABLE_FRAME =
  "min-w-0 overflow-hidden rounded-md border border-slate-200 dark:border-app-border";

/**
 * Films of the festival form. With films it fills the height its parent gives it (flex child) and scrolls inside
 * the table body; with no film it keeps its natural height (header + empty message, not stretched). Order changes
 * only by dragging the handle (mouse or keyboard) and is sent when the form is saved.
 */
const FestivalFilmTable = ({ rows, editable, ineligible, onChange }: FestivalFilmTableProps) => {
  const sensors = useFestivalSortSensors();
  const ineligibleById = useMemo(
    () => new Map(ineligible.map((item) => [item.filmId, item.reason])),
    [ineligible]
  );

  const update = (filmId: number, patch: Partial<FestivalFilmRow>) =>
    onChange(rows.map((row) => (row.filmId === filmId ? { ...row, ...patch } : row)));
  const remove = (filmId: number) => onChange(rows.filter((row) => row.filmId !== filmId));

  const positionOf = (id: unknown) => rows.findIndex((row) => row.filmId === id);
  const accessibility = createSortAccessibility(
    (id) => {
      const row = rows[positionOf(id)];
      return row ? filmDisplayName(row) : `phim #${id}`;
    },
    (id) => positionOf(id) + 1
  );

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    onChange(moveFilmRow(rows, positionOf(active.id), positionOf(over.id)));
  };

  const columns: TableProps<FestivalFilmRow>["columns"] = [
    {
      title: "#",
      key: "order",
      width: 64,
      align: "center",
      render: (_, row, index) => (
        <div className="flex items-center justify-center gap-0.5">
          <DragHandle disabled={!editable} label={`Kéo để đổi thứ tự ${filmDisplayName(row)}`} />
          <span className="min-w-4 text-xs text-slate-500 tabular-nums dark:text-slate-400">
            {index + 1}
          </span>
        </div>
      )
    },
    {
      title: "Poster",
      key: "poster",
      width: 56,
      align: "center",
      render: (_, row) => (
        <div className="flex justify-center">
          <FilmPoster url={row.imageUrl} name={row.filmName ?? ""} />
        </div>
      )
    },
    {
      title: "Phim",
      key: "film",
      render: (_, row) => {
        const reason = ineligibleById.get(row.filmId);
        return (
          <div className="min-w-0">
            <div className={`font-medium wrap-break-word ${row.isPublished ? "" : "opacity-60"}`}>
              {row.filmName ?? "(Không có tên)"}
            </div>
            <div className="text-xs text-slate-500 dark:text-slate-400">Mã phim #{row.filmId}</div>
            {(row.warnings.length > 0 || reason) && (
              <div className="mt-0.5 flex flex-wrap gap-1">
                {row.warnings.map((warning) => (
                  <Tooltip
                    key={warning}
                    title="Phim vẫn nằm trong danh sách nhưng không hiện trên website cho tới khi dữ liệu phim được sửa. Có thể bỏ phim nếu không cần nữa."
                  >
                    <Tag color={warning === "FILM_NOT_PUBLIC" ? "warning" : "error"}>
                      {FILM_WARNING_LABEL[warning]}
                    </Tag>
                  </Tooltip>
                ))}
                {reason && (
                  <Tag color="error">Không thêm được: {getIneligibleReasonLabel(reason)}</Tag>
                )}
              </div>
            )}
          </div>
        );
      }
    },
    {
      title: "Lịch chiếu",
      key: "schedule",
      width: 170,
      render: (_, row) => <ScheduleCell film={row} />
    },
    {
      title: "Hiện",
      key: "isPublished",
      width: 72,
      align: "center",
      render: (_, row) => (
        <Switch
          size="small"
          checked={row.isPublished}
          disabled={!editable}
          aria-label={`Hiện ${filmDisplayName(row)} trong Liên hoan phim`}
          onChange={(checked) => update(row.filmId, { isPublished: checked })}
        />
      )
    },
    ...(editable
      ? [
          {
            title: "",
            key: "remove",
            width: 48,
            align: "center" as const,
            render: (_: unknown, row: FestivalFilmRow) => (
              <Tooltip title="Bỏ khỏi Liên hoan phim">
                <Button
                  type="text"
                  size="small"
                  danger
                  aria-label={`Bỏ ${filmDisplayName(row)} khỏi Liên hoan phim`}
                  icon={<Trash2 size={14} />}
                  onClick={() => remove(row.filmId)}
                />
              </Tooltip>
            )
          }
        ]
      : [])
  ];

  return (
    <DndContext
      sensors={sensors}
      modifiers={[restrictToVerticalAxis]}
      accessibility={accessibility}
      onDragEnd={onDragEnd}
    >
      <SortableContext items={rows.map((row) => row.filmId)} strategy={verticalListSortingStrategy}>
        {rows.length === 0 ? (
          <div data-testid="festival-film-table" className={TABLE_FRAME}>
            <Table<FestivalFilmRow>
              rowKey="filmId"
              size="small"
              columns={columns}
              dataSource={rows}
              pagination={false}
              locale={{ emptyText: EMPTY_TEXT }}
            />
          </div>
        ) : (
          <div
            data-testid="festival-film-table"
            className={`flex min-h-0 flex-1 flex-col ${TABLE_FRAME}`}
          >
            <AutoHeightTable<FestivalFilmRow>
              rowKey="filmId"
              size="small"
              columns={columns}
              dataSource={rows}
              pagination={false}
              minBodyHeight={72}
              scroll={{ x: 600 }}
              components={{ body: { row: SortableRow } }}
              locale={{ emptyText: EMPTY_TEXT }}
            />
          </div>
        )}
      </SortableContext>
    </DndContext>
  );
};

export default FestivalFilmTable;
