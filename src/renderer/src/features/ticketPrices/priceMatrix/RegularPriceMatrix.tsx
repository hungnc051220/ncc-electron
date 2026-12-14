import { cn } from "@renderer/lib/utils";
import type { DayPartProps, SeatTypeProps, TicketPriceProps } from "@shared/types";
import type { DatePickerProps } from "antd";
import { Alert, Button, DatePicker, Segmented, Select, Tag, Tooltip } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { CircleHelp } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import type { PriceCellActions, PriceCellTarget } from "./PriceCell";
import PriceMatrixTable from "./PriceMatrixTable";
import {
  buildDefaultPriceLookup,
  buildPriceMatrix,
  collectDayparts,
  collectSeatColumns,
  compareDateTypeIds,
  formatPricingDay,
  getDateTypeLabel,
  listPricingDays,
  listVersionCodes,
  pickDefaultPricingDay,
  PRICING_TIME_ZONE,
  type PriceViewMode
} from "./priceMatrix";

export interface CreatePriceTarget extends PriceCellTarget {
  /** YYYY-MM-DD khi thêm từ chế độ giá theo ngày; không có là giá mặc định. */
  pricingDay?: string;
}

interface RegularPriceMatrixProps {
  records: TicketPriceProps[];
  dayparts?: DayPartProps[];
  seatTypes?: SeatTypeProps[];
  loading: boolean;
  /** Không tải được danh sách giá: không hiển thị ma trận rỗng như thể chưa có giá. */
  error?: unknown;
  /** Đã có dữ liệu từ lần tải trước: lỗi làm mới chỉ cảnh báo, vẫn giữ bảng. */
  hasData: boolean;
  onRetry: () => void;
  /** Không tải được danh mục khung giờ/loại ghế: ma trận vẫn hiển thị các ô đã có giá. */
  catalogError?: boolean;
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onEdit: (record: TicketPriceProps) => void;
  onDelete: (record: TicketPriceProps) => void;
  onCreate: (target: CreatePriceTarget) => void;
}

const VIEW_OPTIONS = [
  { label: "Giá mặc định", value: "default" },
  { label: "Giá theo ngày cụ thể", value: "date" }
];

const PRICING_DATE_HELP = (
  <div className="flex flex-col gap-1.5">
    <span>
      <b>Giá mặc định</b>: không có Ngày áp dụng, dùng cho mọi ngày chiếu.
    </span>
    <span>
      <b>Giá theo ngày cụ thể</b>: chỉ áp dụng cho suất chiếu diễn ra đúng ngày đó, không phải ngày
      bắt đầu hiệu lực, ngày bán vé hay ngày tạo suất chiếu. Có giá riêng thì giá riêng được ưu tiên
      hơn giá mặc định cùng phiên bản, ca chiếu, loại ghế.
    </span>
  </div>
);

const today = () => dayjs().tz(PRICING_TIME_ZONE).format("YYYY-MM-DD");

const RegularPriceMatrix = ({
  records,
  dayparts,
  seatTypes,
  loading,
  error,
  hasData,
  onRetry,
  catalogError,
  canCreate,
  canUpdate,
  canDelete,
  onEdit,
  onDelete,
  onCreate
}: RegularPriceMatrixProps) => {
  const [mode, setMode] = useState<PriceViewMode>("default");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [versionCodes, setVersionCodes] = useState<string[]>([]);
  const [dateTypeIds, setDateTypeIds] = useState<number[]>([]);
  const [positionIds, setPositionIds] = useState<number[]>([]);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());

  const pricingDays = useMemo(() => listPricingDays(records), [records]);
  const pricingDaySet = useMemo(() => new Set(pricingDays.map((item) => item.day)), [pricingDays]);
  const pricingDay =
    mode === "date" ? (selectedDay ?? pickDefaultPricingDay(pricingDays, today())) : null;
  const dayLabel = pricingDay ? formatPricingDay(pricingDay) : undefined;

  const versionOptions = useMemo(
    () =>
      listVersionCodes(records).map((code) => ({
        value: code,
        label: code.trim() || "(Không có mã)"
      })),
    [records]
  );
  const dateTypeOptions = useMemo(
    () =>
      [...new Set(collectDayparts(records, dayparts).map((item) => item.dateTypeId))]
        .sort(compareDateTypeIds)
        .map((id) => ({ value: id, label: getDateTypeLabel(id) })),
    [records, dayparts]
  );
  const seatOptions = useMemo(
    () =>
      collectSeatColumns(records, seatTypes).map((seat) => ({
        value: seat.positionId,
        label: seat.name
      })),
    [records, seatTypes]
  );

  const matrix = useMemo(
    () =>
      buildPriceMatrix({
        records,
        dayparts,
        seatTypes,
        mode,
        pricingDay,
        filters: { versionCodes, dateTypeIds, positionIds }
      }),
    [records, dayparts, seatTypes, mode, pricingDay, versionCodes, dateTypeIds, positionIds]
  );
  const defaultLookup = useMemo(
    () => (mode === "date" ? buildDefaultPriceLookup(records) : undefined),
    [mode, records]
  );

  const expandedRowKeys = useMemo(
    () => matrix.groupKeys.filter((key) => !collapsedKeys.has(key)),
    [matrix.groupKeys, collapsedKeys]
  );

  const toggleRow = useCallback((key: string) => {
    setCollapsedKeys((prev) => {
      const next = new Set(prev);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });
  }, []);

  const actions = useMemo<PriceCellActions>(
    () => ({
      canCreate,
      canUpdate,
      canDelete,
      onEdit,
      onDelete,
      onCreate: (target) => onCreate({ ...target, pricingDay: pricingDay ?? undefined })
    }),
    [canCreate, canUpdate, canDelete, onEdit, onDelete, onCreate, pricingDay]
  );

  const cellRender: DatePickerProps<Dayjs>["cellRender"] = (current, info) => {
    if (info.type !== "date") return info.originNode;
    const day = (current as Dayjs).format("YYYY-MM-DD");
    return (
      <div
        className={cn(
          "ant-picker-cell-inner",
          pricingDaySet.has(day) && "font-bold text-orange-500"
        )}
      >
        {(current as Dayjs).date()}
      </div>
    );
  };

  const emptyText =
    mode === "date" && !pricingDay
      ? "Chưa có giá theo ngày cụ thể. Chọn một ngày để xem hoặc thêm giá riêng."
      : records.length === 0
        ? "Chưa có cấu hình giá vé"
        : "Không có dữ liệu phù hợp bộ lọc";

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex flex-wrap items-center gap-2">
        <Segmented
          value={mode}
          options={VIEW_OPTIONS}
          onChange={(value) => setMode(value as PriceViewMode)}
        />
        <Tooltip
          title={PRICING_DATE_HELP}
          placement="bottomLeft"
          styles={{ root: { maxWidth: 420 } }}
        >
          <CircleHelp
            size={16}
            className="cursor-help text-slate-400"
            aria-label="Giải thích Ngày áp dụng"
          />
        </Tooltip>
        {mode === "date" && (
          <>
            <DatePicker
              value={pricingDay ? dayjs(pricingDay) : null}
              onChange={(value) => setSelectedDay(value ? value.format("YYYY-MM-DD") : null)}
              format="DD/MM/YYYY"
              placeholder="Chọn ngày áp dụng"
              allowClear={false}
              cellRender={cellRender}
              aria-label="Ngày áp dụng"
            />
            <Select
              className="w-56"
              placeholder="Ngày đã có giá riêng"
              value={pricingDay && pricingDaySet.has(pricingDay) ? pricingDay : undefined}
              onChange={(value: string) => setSelectedDay(value)}
              options={pricingDays.map(({ day, count }) => ({
                value: day,
                label: `${formatPricingDay(day)} · ${count} giá`
              }))}
              notFoundContent="Chưa có ngày nào có giá riêng"
              aria-label="Ngày đã có giá riêng"
            />
          </>
        )}
        <div className="mx-1 hidden h-5 w-px bg-app-border lg:block" />
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          className="w-44"
          placeholder="Tất cả phiên bản"
          value={versionCodes}
          onChange={setVersionCodes}
          options={versionOptions}
          aria-label="Lọc phiên bản phim"
        />
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          className="w-48"
          placeholder="Tất cả loại ngày"
          value={dateTypeIds}
          onChange={setDateTypeIds}
          options={dateTypeOptions}
          showSearch={{ optionFilterProp: "label" }}
          aria-label="Lọc loại ngày"
        />
        <Select
          mode="multiple"
          allowClear
          maxTagCount="responsive"
          className="w-52"
          placeholder="Tất cả loại ghế"
          value={positionIds}
          onChange={setPositionIds}
          options={seatOptions}
          showSearch={{ optionFilterProp: "label" }}
          aria-label="Lọc loại ghế"
        />
      </div>

      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
        {mode === "date" ? (
          <span>
            {pricingDay ? (
              <>
                Giá riêng cho suất chiếu diễn ra ngày <b>{dayLabel}</b>. Ô trống: ngày này dùng giá
                mặc định của ô đó.
              </>
            ) : (
              "Chọn ngày áp dụng để xem hoặc thêm giá riêng."
            )}
          </span>
        ) : (
          <span>Giá áp dụng cho mọi ngày chiếu khi không có giá riêng theo ngày.</span>
        )}
        {matrix.duplicateCellCount > 0 && (
          <Tooltip title="Ô có nhiều bản ghi cùng phiên bản, ca chiếu, loại ghế và ngày áp dụng. Bấm vào ô (có dấu ×) để xem và quản lý từng bản ghi.">
            <Tag color="warning" className="m-0">
              {matrix.duplicateCellCount} ô trùng cấu hình
            </Tag>
          </Tooltip>
        )}
      </div>

      {catalogError && (
        <Alert
          type="warning"
          showIcon
          title="Không tải được danh mục khung giờ hoặc loại ghế. Bảng chỉ hiển thị các ca chiếu và loại ghế đã có giá."
        />
      )}

      {!!error && hasData && (
        <Alert
          type="warning"
          showIcon
          title="Không làm mới được danh sách giá vé, bảng đang hiển thị dữ liệu của lần tải trước."
          action={
            <Button size="small" onClick={onRetry}>
              Thử lại
            </Button>
          }
        />
      )}

      {error && !hasData ? (
        <Alert
          type="error"
          showIcon
          title="Không tải được danh sách giá vé"
          action={
            <Button size="small" onClick={onRetry}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <PriceMatrixTable
          rows={mode === "date" && !pricingDay ? [] : matrix.rows}
          seatColumns={matrix.seatColumns}
          expandedRowKeys={expandedRowKeys}
          onToggle={toggleRow}
          loading={loading}
          actions={actions}
          defaultLookup={defaultLookup}
          dayLabel={dayLabel}
          emptyText={emptyText}
        />
      )}
    </div>
  );
};

export default RegularPriceMatrix;
