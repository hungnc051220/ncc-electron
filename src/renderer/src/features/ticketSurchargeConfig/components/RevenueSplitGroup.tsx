import { formatMoney } from "@renderer/lib/utils";
import type { RevenueSplitConfig } from "@shared/types";
import { Button, Card, DatePicker, InputNumber, Popover, Switch, Tag, Typography } from "antd";
import dayjs from "dayjs";
import { Split } from "lucide-react";
import { type BaseTicketPriceLimits, formatDay } from "../../revenueSharing/revenueSplit";
import RevenueSplitExampleTable, { EXAMPLE_FILM_SURCHARGE } from "./RevenueSplitExampleTable";

const { Text } = Typography;

const dayOf = (instant: string | null | undefined) => (instant ? instant.slice(0, 10) : null);

/** Block đang bật: viền và nền nổi bật; đang tắt: nội dung mờ đi (công tắc vẫn rõ ở góc phải). */
export const blockClassNames = (active: boolean) => ({
  root: active
    ? "border-blue-400! bg-blue-50/40 shadow-sm dark:border-blue-500! dark:bg-blue-950/20"
    : undefined,
  body: active ? undefined : "opacity-60"
});

/** Trạng thái phân chia doanh thu: Đang tắt / Chờ áp dụng / Đang áp dụng. */
export const RevenueSplitStatusTag = ({ config }: { config: RevenueSplitConfig }) => {
  if (config.status === "ACTIVE")
    return (
      <Tag color="green" data-testid="revenue-split-status">
        Đang áp dụng từ {formatDay(dayOf(config.active?.effectiveFrom))}
      </Tag>
    );
  if (config.status === "PENDING")
    return (
      <Tag color="gold" data-testid="revenue-split-status">
        Chờ áp dụng từ {formatDay(dayOf(config.pending?.effectiveFrom))}
      </Tag>
    );
  return <Tag data-testid="revenue-split-status">Đang tắt</Tag>;
};

interface RevenueSplitGroupProps {
  config: RevenueSplitConfig;
  enabled: boolean;
  baseTicketPrice: number | null;
  effectiveDate: string | null;
  limits: BaseTicketPriceLimits;
  validationError: string | null;
  disabled: boolean;
  onChange: (patch: {
    enabled?: boolean;
    baseTicketPrice?: number | null;
    effectiveDate?: string | null;
  }) => void;
  onCancelPending: () => void;
}

/** Nhóm 1 — Phân chia doanh thu phụ thu: chỉ ảnh hưởng báo cáo, có ngày bắt đầu áp dụng. */
const RevenueSplitGroup = ({
  config,
  enabled,
  baseTicketPrice,
  effectiveDate,
  limits,
  validationError,
  disabled,
  onChange,
  onCancelPending
}: RevenueSplitGroupProps) => {
  const { pending } = config;
  const showPendingChange = pending && config.status === "ACTIVE";
  return (
    <Card
      size="small"
      data-testid="revenue-split-group"
      classNames={blockClassNames(enabled)}
      extra={
        <Switch
          checked={enabled}
          onChange={(value) => onChange({ enabled: value })}
          disabled={disabled}
          checkedChildren="Bật"
          unCheckedChildren="Tắt"
          aria-label="Phân chia doanh thu phụ thu"
        />
      }
      title={
        <span className="flex items-center gap-2">
          <Split size={16} aria-hidden />
          Phân chia doanh thu phụ thu
          <RevenueSplitStatusTag config={config} />
        </span>
      }
    >
      <div className="flex flex-col gap-3">
        <Text type="secondary">
          Phần giá vé đến <strong>giá vé gốc</strong> chia với chủ phim; phụ thu ghế và phụ thu phim
          dài <strong>NCC hưởng 100%</strong>. Không tính lại vé đã bán.
        </Text>
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1">
            <Text strong>Giá vé gốc</Text>
            <InputNumber<number>
              className="w-36!"
              min={limits.min}
              max={limits.max}
              step={limits.step}
              precision={0}
              value={baseTicketPrice}
              onChange={(value) => onChange({ baseTicketPrice: value ?? null })}
              disabled={disabled}
              status={validationError ? "error" : undefined}
              aria-label="Giá vé gốc"
              placeholder="VD: 70.000"
              suffix="đ"
              formatter={(input) =>
                input === undefined || input === null || `${input}` === ""
                  ? ""
                  : Number(input).toLocaleString("vi-VN")
              }
              parser={(input) =>
                input ? Number(String(input).replace(/[^\d]/g, "")) : (null as unknown as number)
              }
            />
          </div>
          <div className="flex flex-col gap-1">
            <Text strong>Ngày bắt đầu áp dụng</Text>
            <DatePicker
              className="w-40"
              format="DD/MM/YYYY"
              allowClear={false}
              value={effectiveDate ? dayjs(effectiveDate) : dayjs(config.today)}
              disabledDate={(day) => day.format("YYYY-MM-DD") < config.today}
              onChange={(day) => onChange({ effectiveDate: day ? day.format("YYYY-MM-DD") : null })}
              disabled={disabled}
              aria-label="Ngày bắt đầu áp dụng"
            />
          </div>
          {baseTicketPrice !== null && !validationError && (
            <Popover
              trigger="click"
              placement="bottomRight"
              title={`Ví dụ: giá vé gốc ${formatMoney(baseTicketPrice)}, phụ thu phim dài ${formatMoney(EXAMPLE_FILM_SURCHARGE)}, chia 50/50`}
              content={
                <div className="w-105">
                  <RevenueSplitExampleTable baseTicketPrice={baseTicketPrice} />
                </div>
              }
            >
              <Button type="link" className="px-0!">
                Xem ví dụ
              </Button>
            </Popover>
          )}
        </div>
        {validationError && (
          <Text type="danger" data-testid="base-price-error">
            {validationError}
          </Text>
        )}
        {pending && (
          <div
            className="flex flex-wrap items-center gap-2 rounded-md border border-amber-300 bg-amber-50 px-3 py-2 dark:border-amber-700 dark:bg-amber-950/30"
            data-testid="revenue-split-pending"
          >
            <Text>
              {showPendingChange ? "Đã lên lịch thay đổi: " : "Chờ áp dụng: "}
              <strong>
                {pending.enabled ? "Bật" : "Tắt"}
                {pending.baseTicketPrice !== null &&
                  ` · ${formatMoney(pending.baseTicketPrice)}`}{" "}
                từ {formatDay(dayOf(pending.effectiveFrom))}
              </strong>
              {showPendingChange && " (cấu hình hiện tại vẫn áp dụng đến ngày này)"}
            </Text>
            <Button size="small" danger onClick={onCancelPending} disabled={disabled}>
              Hủy lịch
            </Button>
          </div>
        )}
      </div>
    </Card>
  );
};

export default RevenueSplitGroup;
