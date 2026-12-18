import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { cn } from "@renderer/lib/utils";
import type { TicketSurchargeConfig } from "@shared/types";
import type { TableColumnsType } from "antd";
import { Empty, Tag, Tooltip } from "antd";
import { ChevronRight } from "lucide-react";
import { memo, useCallback, useMemo } from "react";
import PriceCell, { type PriceCellActions } from "./PriceCell";
import {
  formatTimeRange,
  getCellKey,
  getDateTypeLabel,
  type DateTypeRow,
  type DaypartRow,
  type PriceCellData,
  type PriceMatrixRow,
  type SeatColumn,
  type VersionRow
} from "./priceMatrix";
import { getSurchargedPrice, getSurchargeSeatKind } from "./surchargedPrice";

const DAYPART_COLUMN_WIDTH = 220;
const PRICE_COLUMN_WIDTH = 128;

interface PriceMatrixTableProps {
  rows: VersionRow[];
  seatColumns: SeatColumn[];
  expandedRowKeys: string[];
  onToggle: (key: string) => void;
  loading: boolean;
  actions: PriceCellActions;
  /** Chế độ giá theo ngày: giá mặc định đang áp dụng theo khóa ô, để giải thích ô trống. */
  defaultLookup?: Map<string, PriceCellData>;
  dayLabel?: string;
  /** Có giá trị: ô ghế thường, VIP, ghế đôi thêm dòng giá đã gồm phụ thu. */
  surchargeConfig?: TicketSurchargeConfig | null;
  emptyText: string;
}

const versionLabel = (versionCode: string) => versionCode.trim() || "(Không có mã phiên bản)";

const GroupToggle = ({
  expanded,
  onClick,
  label
}: {
  expanded: boolean;
  onClick: () => void;
  label: string;
}) => (
  <button
    type="button"
    className="tpm-toggle"
    aria-expanded={expanded}
    aria-label={`${expanded ? "Thu gọn" : "Mở rộng"} ${label}`}
    onClick={(event) => {
      event.stopPropagation();
      onClick();
    }}
  >
    <ChevronRight size={16} className={cn("transition-transform", expanded && "rotate-90")} />
  </button>
);

const VersionCell = ({
  row,
  expanded,
  onToggle
}: {
  row: VersionRow;
  expanded: boolean;
  onToggle: (key: string) => void;
}) => (
  <div className="tpm-sticky-label flex items-center gap-2">
    <GroupToggle
      expanded={expanded}
      label={`phiên bản ${versionLabel(row.versionCode)}`}
      onClick={() => onToggle(row.key)}
    />
    <span className="font-bold text-primary dark:text-indigo-300">
      {versionLabel(row.versionCode)}
    </span>
  </div>
);

const DateTypeCell = ({
  row,
  expanded,
  onToggle
}: {
  row: DateTypeRow;
  expanded: boolean;
  onToggle: (key: string) => void;
}) => (
  <div className="tpm-sticky-label flex items-center gap-2 pl-4">
    <GroupToggle
      expanded={expanded}
      label={`${getDateTypeLabel(row.dateTypeId)} của ${versionLabel(row.versionCode)}`}
      onClick={() => onToggle(row.key)}
    />
    <span className="tpm-date-dot" aria-hidden />
    <span className="font-semibold">{getDateTypeLabel(row.dateTypeId)}</span>
  </div>
);

const DaypartCell = ({ row }: { row: DaypartRow }) => {
  const range = formatTimeRange(row.daypart);
  return (
    <div className="flex min-w-0 flex-col pl-12 leading-tight">
      <span className="truncate font-medium" title={row.daypart.name}>
        {row.daypart.name}
      </span>
      <span className="flex items-center gap-1 text-xs text-slate-500 tabular-nums dark:text-slate-400">
        {range}
        {row.daypart.missing && (
          <Tooltip title="Khung giờ này không còn trong danh mục Khung giờ nhưng vẫn có cấu hình giá.">
            <Tag color="warning" className="m-0">
              Khung giờ đã xóa
            </Tag>
          </Tooltip>
        )}
      </span>
    </div>
  );
};

const dateTypeClass = (dateTypeId: number) =>
  dateTypeId === 1 ? "tpm-row-date-normal" : dateTypeId === 2 ? "tpm-row-date-holiday" : "";

const groupClass = (row: VersionRow | DateTypeRow) =>
  row.kind === "version" ? "tpm-row-version" : dateTypeClass(row.dateTypeId);

const PriceMatrixTable = ({
  rows,
  seatColumns,
  expandedRowKeys,
  onToggle,
  loading,
  actions,
  defaultLookup,
  dayLabel,
  surchargeConfig,
  emptyText
}: PriceMatrixTableProps) => {
  const expandedSet = useMemo(() => new Set(expandedRowKeys), [expandedRowKeys]);
  const seatCount = seatColumns.length;

  const columns = useMemo<TableColumnsType<PriceMatrixRow>>(
    () => [
      {
        title: "Ca chiếu",
        key: "daypart",
        fixed: "left",
        width: DAYPART_COLUMN_WIDTH,
        // Hàng nhóm: ô cố định chỉ chiếm cột này (giữ nhãn khi cuộn ngang); phần nền phía sau do một ô
        // colSpan không cố định ở cột loại ghế đầu tiên đảm nhận. Ô sticky colSpan cả bảng bị đẩy theo khi
        // cuộn ngang, làm thân bảng rộng hơn header.
        onCell: (row) =>
          row.kind === "daypart"
            ? { className: "tpm-daypart-td" }
            : { className: cn("tpm-group-td tpm-group-label", groupClass(row)) },
        render: (_, row) => {
          if (row.kind === "version") {
            return (
              <VersionCell row={row} expanded={expandedSet.has(row.key)} onToggle={onToggle} />
            );
          }
          if (row.kind === "dateType") {
            return (
              <DateTypeCell row={row} expanded={expandedSet.has(row.key)} onToggle={onToggle} />
            );
          }
          return <DaypartCell row={row} />;
        }
      },
      ...seatColumns.map<TableColumnsType<PriceMatrixRow>[number]>((seat, index) => ({
        title: (
          <span className="inline-flex items-center gap-1.5" title={seat.positionCode}>
            {seat.color && (
              <span
                className="inline-block size-2.5 shrink-0 rounded-sm border border-black/10"
                style={{ backgroundColor: seat.color }}
                aria-hidden
              />
            )}
            {seat.name}
          </span>
        ),
        key: `position-${seat.positionId}`,
        width: PRICE_COLUMN_WIDTH,
        align: "right",
        onCell: (row: PriceMatrixRow) => {
          if (row.kind === "daypart") {
            const kind = surchargeConfig && getSurchargeSeatKind(seat.positionCode);
            return { className: cn("tpm-price-td", kind && `tpm-seat-${kind.toLowerCase()}`) };
          }
          return index === 0
            ? { colSpan: seatCount, className: cn("tpm-group-td tpm-group-fill", groupClass(row)) }
            : { colSpan: 0 };
        },
        render: (_: unknown, row: PriceMatrixRow) => {
          if (row.kind !== "daypart") return null;
          const label = [
            versionLabel(row.versionCode),
            getDateTypeLabel(row.dateTypeId),
            row.daypart.name,
            seat.name
          ].join(" · ");
          const cell = row.cells[seat.positionId];
          return (
            <PriceCell
              cell={cell}
              surchargedPrice={
                cell &&
                getSurchargedPrice({
                  basePrice: cell.effective.price,
                  positionCode: seat.positionCode,
                  versionCode: row.versionCode,
                  dateTypeId: row.dateTypeId,
                  config: surchargeConfig
                })
              }
              label={dayLabel ? `${label} · ngày ${dayLabel}` : label}
              actions={actions}
              versionCode={row.versionCode}
              daypartId={row.daypart.id}
              positionId={seat.positionId}
              dayLabel={dayLabel}
              fallbackDefault={
                defaultLookup?.get(getCellKey(row.versionCode, row.daypart.id, seat.positionId))
                  ?.effective
              }
            />
          );
        }
      }))
    ],
    [
      seatColumns,
      seatCount,
      expandedSet,
      onToggle,
      actions,
      defaultLookup,
      dayLabel,
      surchargeConfig
    ]
  );

  const rowClassName = useCallback(
    (row: PriceMatrixRow) =>
      cn(
        "tpm-row",
        row.kind === "version" && "tpm-tr-version",
        row.kind === "dateType" && "tpm-tr-date",
        row.kind === "daypart" && "tpm-tr-daypart"
      ),
    []
  );

  const onRow = useCallback(
    (row: PriceMatrixRow) =>
      row.kind === "daypart"
        ? {}
        : { onClick: () => onToggle(row.key), className: "cursor-pointer" },
    [onToggle]
  );

  return (
    <AutoHeightTable<PriceMatrixRow>
      containerClassName="ticket-price-matrix"
      rowKey="key"
      dataSource={rows}
      columns={columns}
      bordered
      size="small"
      tableLayout="fixed"
      scroll={{ x: DAYPART_COLUMN_WIDTH + seatColumns.length * PRICE_COLUMN_WIDTH }}
      loading={loading}
      pagination={false}
      rowClassName={rowClassName}
      onRow={onRow}
      expandable={{
        expandedRowKeys,
        expandIcon: () => null,
        indentSize: 0
      }}
      locale={{ emptyText: <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description={emptyText} /> }}
    />
  );
};

export default memo(PriceMatrixTable);
