import { cn } from "@renderer/lib/utils";
import type {
  DayPartProps,
  SeatTypeProps,
  TicketPriceProps,
  TicketSurchargeConfig
} from "@shared/types";
import type { DatePickerProps } from "antd";
import { Alert, Button, DatePicker, Segmented, Tag, Tooltip } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { CircleHelp } from "lucide-react";
import { type ReactNode, useCallback, useMemo, useState } from "react";
import type { PriceCellActions, PriceCellTarget } from "./PriceCell";
import PriceMatrixTable from "./PriceMatrixTable";
import {
  buildDefaultPriceLookup,
  buildPriceMatrix,
  formatPricingDay,
  listPricingDays,
  pickDefaultPricingDay,
  PRICING_TIME_ZONE,
  type PriceViewMode
} from "./priceMatrix";
import { isSurchargeActive } from "./surchargedPrice";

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
  /** Nội dung thêm ở cuối hàng "Giá mặc định / Giá theo ngày cụ thể" (vd. nút Hiển thị giá cũ). */
  toolbarExtra?: ReactNode;
  /**
   * Cấu hình phụ thu đã lưu, chỉ truyền khi đang xem bảng giá mới: "Giá mặc định" thêm dòng giá đã gồm phụ thu. Không
   * có (bảng giá cũ, đang tải, lỗi): chỉ hiện giá cơ bản.
   */
  surchargeConfig?: TicketSurchargeConfig | null;
  /** Không tải được cấu hình phụ thu: báo lý do không có dòng giá đã gồm phụ thu. */
  surchargeUnavailable?: boolean;
}

/** Chú thích hai dòng giá trong ô; phụ thu chưa có hiệu lực thì ghi rõ là giá dự kiến. */
const SurchargeLegend = ({ config }: { config: TicketSurchargeConfig }) => {
  const active = isSurchargeActive(config);
  return (
    <span className="inline-flex flex-wrap items-center gap-x-3" data-testid="surcharge-legend">
      <span>Dòng trên là giá cơ bản (màu xám).</span>
      <span className="inline-flex items-center gap-1">
        <span>
          Dòng dưới là{" "}
          <span className="font-semibold text-app-text">
            {active ? "giá đã gồm phụ thu" : "giá dự kiến khi bật phụ thu (đang tắt)"}
          </span>
          , tô màu theo loại ghế.
        </span>
        <Tooltip
          styles={{ root: { maxWidth: 380 } }}
          title={
            <div className="flex flex-col gap-1.5">
              <span>
                Giá mỗi vé = giá cơ bản + phụ thu loại ghế + phụ thu phiên bản phim, theo Cấu hình
                phụ thu vé đã lưu. Ghế đôi: giá của một vé trong cặp.
              </span>
              <span>
                <b>Chưa bao gồm phụ thu phim dài</b> vì còn tùy thời lượng của từng phim.
              </span>
              {!active && (
                <span>
                  Phụ thu hiện chưa được áp dụng: đây là giá dự kiến, chưa phải giá đang bán.
                </span>
              )}
              <span>Chỉ để tham khảo, giá chính thức được tính khi tạo suất chiếu.</span>
            </div>
          }
        >
          <CircleHelp
            size={14}
            className="cursor-help text-slate-400"
            aria-label="Giải thích giá đã gồm phụ thu"
          />
        </Tooltip>
      </span>
    </span>
  );
};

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
  onCreate,
  toolbarExtra,
  surchargeConfig,
  surchargeUnavailable
}: RegularPriceMatrixProps) => {
  const [mode, setMode] = useState<PriceViewMode>("default");
  const [selectedDay, setSelectedDay] = useState<string | null>(null);
  const [collapsedKeys, setCollapsedKeys] = useState<Set<string>>(() => new Set());

  const pricingDays = useMemo(() => listPricingDays(records), [records]);
  const pricingDaySet = useMemo(() => new Set(pricingDays.map((item) => item.day)), [pricingDays]);
  const pricingDay =
    mode === "date" ? (selectedDay ?? pickDefaultPricingDay(pricingDays, today())) : null;
  const dayLabel = pricingDay ? formatPricingDay(pricingDay) : undefined;

  const matrix = useMemo(
    () =>
      buildPriceMatrix({
        records,
        dayparts,
        seatTypes,
        mode,
        pricingDay
      }),
    [records, dayparts, seatTypes, mode, pricingDay]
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
        : "Không có dữ liệu";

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
          <DatePicker
            value={pricingDay ? dayjs(pricingDay) : null}
            onChange={(value) => setSelectedDay(value ? value.format("YYYY-MM-DD") : null)}
            format="DD/MM/YYYY"
            placeholder="Chọn ngày áp dụng"
            allowClear={false}
            cellRender={cellRender}
            aria-label="Ngày áp dụng"
          />
        )}
        {toolbarExtra && <div className="ml-auto flex items-center gap-2">{toolbarExtra}</div>}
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
        {mode === "default" && surchargeConfig && <SurchargeLegend config={surchargeConfig} />}
        {mode === "default" && surchargeUnavailable && (
          <span data-testid="surcharge-unavailable">
            Không tải được cấu hình phụ thu nên chỉ hiển thị giá cơ bản.
          </span>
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
          surchargeConfig={mode === "default" ? surchargeConfig : null}
          emptyText={emptyText}
        />
      )}
    </div>
  );
};

export default RegularPriceMatrix;
