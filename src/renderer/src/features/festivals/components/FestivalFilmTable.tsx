import { HolderOutlined } from "@ant-design/icons";
import { DndContext, PointerSensor, useSensor, useSensors, type DragEndEvent } from "@dnd-kit/core";
import { restrictToVerticalAxis } from "@dnd-kit/modifiers";
import { SortableContext, useSortable, verticalListSortingStrategy } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import type { FestivalIneligibleFilm } from "@shared/types";
import { Button, Switch, Table, Tag, Tooltip, type TableProps } from "antd";
import { ArrowDown, ArrowUp, Trash2 } from "lucide-react";
import { createContext, useContext, useMemo, type CSSProperties, type HTMLAttributes } from "react";
import {
  FILM_WARNING_LABEL,
  filmDisplayName,
  getIneligibleReasonLabel,
  moveFilmRow,
  type FestivalFilmRow
} from "../festival.utils";
import { FilmPoster, ScheduleCell } from "./FestivalFilmPickerModal";

type HandleProps = Pick<
  ReturnType<typeof useSortable>,
  "attributes" | "listeners" | "setActivatorNodeRef"
>;

const RowHandleContext = createContext<HandleProps | null>(null);

/** Tay nắm kéo thả: chỉ kéo từ nút này để công tắc/nút xóa trong dòng vẫn bấm bình thường. */
const DragHandle = ({ disabled, label }: { disabled: boolean; label: string }) => {
  const handle = useContext(RowHandleContext);
  return (
    <Button
      type="text"
      size="small"
      aria-label={label}
      disabled={disabled}
      icon={<HolderOutlined />}
      className={disabled ? "" : "cursor-grab!"}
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
      <tr {...props} ref={setNodeRef} style={style} />
    </RowHandleContext.Provider>
  );
};

interface FestivalFilmTableProps {
  rows: FestivalFilmRow[];
  editable: boolean;
  ineligible: FestivalIneligibleFilm[];
  onChange: (rows: FestivalFilmRow[]) => void;
}

const FestivalFilmTable = ({ rows, editable, ineligible, onChange }: FestivalFilmTableProps) => {
  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 4 } }));
  const ineligibleById = useMemo(
    () => new Map(ineligible.map((item) => [item.filmId, item.reason])),
    [ineligible]
  );

  const move = (from: number, to: number) => onChange(moveFilmRow(rows, from, to));
  const update = (filmId: number, patch: Partial<FestivalFilmRow>) =>
    onChange(rows.map((row) => (row.filmId === filmId ? { ...row, ...patch } : row)));
  const remove = (filmId: number) => onChange(rows.filter((row) => row.filmId !== filmId));

  const onDragEnd = ({ active, over }: DragEndEvent) => {
    if (!over || active.id === over.id) return;
    move(
      rows.findIndex((row) => row.filmId === active.id),
      rows.findIndex((row) => row.filmId === over.id)
    );
  };

  const columns: TableProps<FestivalFilmRow>["columns"] = [
    {
      title: "Thứ tự",
      key: "order",
      width: 76,
      align: "center",
      render: (_, row, index) => (
        <div className="flex items-center justify-center gap-0.5">
          <DragHandle disabled={!editable} label={`Kéo để đổi thứ tự ${filmDisplayName(row)}`} />
          <span className="min-w-5 tabular-nums">{index + 1}</span>
        </div>
      )
    },
    {
      title: "Phim",
      key: "film",
      render: (_, row) => {
        const reason = ineligibleById.get(row.filmId);
        return (
          <div className="flex min-w-0 items-center gap-2">
            <FilmPoster url={row.imageUrl} name={row.filmName ?? ""} />
            <div className="min-w-0">
              <div className={`font-medium wrap-break-word ${row.isPublished ? "" : "opacity-60"}`}>
                {row.filmName ?? "(Không có tên)"}
              </div>
              <div className="text-xs text-slate-500 dark:text-slate-400">
                Mã phim #{row.filmId}
              </div>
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
          </div>
        );
      }
    },
    {
      title: "Lịch chiếu",
      key: "schedule",
      width: 180,
      render: (_, row) => <ScheduleCell film={row} />
    },
    {
      title: "Hiện trong LHP",
      key: "isPublished",
      width: 100,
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
            key: "actions",
            width: 104,
            align: "center" as const,
            render: (_: unknown, row: FestivalFilmRow, index: number) => (
              <div className="flex items-center justify-center">
                <Button
                  type="text"
                  size="small"
                  aria-label={`Đưa ${filmDisplayName(row)} lên`}
                  disabled={index === 0}
                  icon={<ArrowUp size={14} />}
                  onClick={() => move(index, index - 1)}
                />
                <Button
                  type="text"
                  size="small"
                  aria-label={`Đưa ${filmDisplayName(row)} xuống`}
                  disabled={index === rows.length - 1}
                  icon={<ArrowDown size={14} />}
                  onClick={() => move(index, index + 1)}
                />
                <Button
                  type="text"
                  size="small"
                  danger
                  aria-label={`Bỏ ${filmDisplayName(row)} khỏi Liên hoan phim`}
                  icon={<Trash2 size={14} />}
                  onClick={() => remove(row.filmId)}
                />
              </div>
            )
          }
        ]
      : [])
  ];

  return (
    <DndContext sensors={sensors} modifiers={[restrictToVerticalAxis]} onDragEnd={onDragEnd}>
      <SortableContext items={rows.map((row) => row.filmId)} strategy={verticalListSortingStrategy}>
        <div data-testid="festival-film-table">
          <Table<FestivalFilmRow>
            rowKey="filmId"
            size="small"
            bordered
            columns={columns}
            dataSource={rows}
            pagination={false}
            scroll={{ x: 620, y: 360 }}
            components={{ body: { row: SortableRow } }}
            locale={{ emptyText: "Chưa có phim nào. Bấm “Thêm phim” để chọn phim Liên hoan phim." }}
          />
        </div>
      </SortableContext>
    </DndContext>
  );
};

export default FestivalFilmTable;
