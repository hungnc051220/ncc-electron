import { WarningFilled } from "@ant-design/icons";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { cn, compareNaturalText, formatNumber } from "@renderer/lib/utils";
import type { TableProps } from "antd";
import { Switch, Tooltip } from "antd";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { formatDay, formatMinutes, includesText, type Screening } from "../../lib/schedule";
import { pricesOf, SEAT_LABELS } from "../../lib/screeningPrice";
import VersionTag from "../films/VersionTag";
import ScreeningU22PolicyCell from "../tabScheduling/ScreeningU22PolicyCell";
import type { PlanMenus } from "./usePlanMenus";

/** Danh sách suất: bật tắt bán online, giá theo loại ghế, chọn nhiều, đánh dấu trùng giờ. */
const ScreeningTable = ({
  ws,
  items,
  selectedIds,
  onSelect,
  showDate,
  scheduler,
  menus,
  onOpen
}: {
  ws: PlanWorkspace;
  items: Screening[];
  selectedIds: number[];
  onSelect: (ids: number[]) => void;
  showDate?: boolean;
  scheduler: PlanScheduler;
  menus: PlanMenus;
  onOpen: (item: Screening) => void;
}) => {
  const priceColumn = (code: string) => ({
    title: SEAT_LABELS[code],
    key: `price-${code}`,
    width: 94,
    align: "right" as const,
    render: (_: unknown, item: Screening) => {
      const price = pricesOf(item.raw).find((cell) => cell.code === code);
      return price ? formatNumber(price.amount) : "–";
    },
    sorter: (a: Screening, b: Screening) =>
      (pricesOf(a.raw).find((cell) => cell.code === code)?.amount ?? 0) -
      (pricesOf(b.raw).find((cell) => cell.code === code)?.amount ?? 0)
  });
  const columns: TableProps<Screening>["columns"] = [
    ...(showDate
      ? [
          {
            title: "Ngày",
            key: "date",
            width: 104,
            render: (_: unknown, item: Screening) => formatDay(item.date),
            sorter: (a: Screening, b: Screening) =>
              a.date.localeCompare(b.date) || a.start - b.start
          }
        ]
      : []),
    {
      title: "Giờ chiếu",
      key: "time",
      width: 128,
      render: (_, item) => (
        <span className="flex items-center gap-1.5 whitespace-nowrap tabular-nums">
          <b className="font-semibold">{formatMinutes(item.start)}</b>
          <span className="text-(--ant-color-text-secondary)">– {formatMinutes(item.end)}</span>
          {item.conflictWith && (
            <Tooltip title={`Trùng giờ với ${item.conflictWith.filmName}`}>
              <WarningFilled className="text-(--ant-color-error)" />
            </Tooltip>
          )}
        </span>
      ),
      sorter: (a, b) => a.start - b.start
    },
    {
      title: "Phòng",
      key: "room",
      width: 104,
      render: (_, item) => item.roomName,
      sorter: (a, b) => compareNaturalText(a.roomName, b.roomName),
      filters: ws.rooms.map((room) => ({ text: room.name, value: room.id })),
      onFilter: (value, item) => item.roomId === value
    },
    {
      title: "Tên phim",
      key: "film",
      width: 240,
      filters: ws.films.map((film) => ({
        text: `${film.film?.filmName} (${film.film?.versionCode})`,
        value: film.filmId
      })),
      filterSearch: (input, record) => includesText(String(record.text), input),
      onFilter: (value, item) => item.filmId === value,
      render: (_, item) => (
        <span className="flex items-center gap-2">
          <span
            className="h-4 w-1 shrink-0 rounded-full"
            style={{ background: ws.colorOf(item.filmId) }}
          />
          <button
            type="button"
            onClick={() => onOpen(item)}
            className="cursor-pointer truncate text-left hover:text-(--ant-color-link) hover:underline"
          >
            {item.filmName}
          </button>
          {item.versionCode === "3D" && <VersionTag code="3D" />}
        </span>
      ),
      sorter: (a, b) => compareNaturalText(a.filmName, b.filmName)
    },
    priceColumn("T"),
    priceColumn("V"),
    priceColumn("D"),
    {
      title: "Online",
      key: "online",
      width: 80,
      align: "center",
      render: (_, item) => (
        <Switch
          size="small"
          checked={item.online}
          disabled={!ws.can.online || item.isPastDay}
          onChange={(online) => void scheduler.setOnline([item], online)}
          aria-label="Bán online"
        />
      ),
      sorter: (a, b) => Number(a.online) - Number(b.online)
    },
    ...(ws.rules?.schema.screeningPolicy
      ? [
          {
            title: "Ưu đãi U22",
            key: "u22",
            width: 210,
            // Nhãn và lý do nằm trên một dòng để mỗi suất chỉ cao một hàng.
            render: (_: unknown, item: Screening) => (
              <div className="overflow-hidden whitespace-nowrap [&>div]:flex-row [&>div]:items-center [&>div]:justify-start [&>div]:gap-2">
                <ScreeningU22PolicyCell
                  screening={item.raw}
                  canUpdate={ws.can.update}
                  canToggle={ws.rules?.ready === true}
                  day={ws.dayInfo.get(item.date)}
                  versionCode={item.versionCode || undefined}
                />
              </div>
            )
          }
        ]
      : [])
  ];
  return (
    <AutoHeightTable<Screening>
      rowKey="id"
      size="small"
      bordered
      columns={columns}
      dataSource={items}
      loading={ws.isLoading}
      pagination={false}
      rowClassName={(item) =>
        cn(
          item.conflictWith && "bg-(--ant-color-error-bg)",
          menus.menu.activeKey === `screening-${item.id}` && "context-row"
        )
      }
      onRow={(item) => ({ onContextMenu: (event) => menus.screening(event, item, {}) })}
      rowSelection={
        ws.can.delete || ws.can.update
          ? {
              selectedRowKeys: selectedIds,
              onChange: (keys) => onSelect(keys as number[]),
              getCheckboxProps: (item) => ({ disabled: item.isPastDay })
            }
          : undefined
      }
    />
  );
};

export default ScreeningTable;
