// Tab "Cấu hình giá vé gốc": bật/tắt tách phụ thu khỏi doanh thu chia với chủ phim và nhập một giá vé gốc chung.
// Mỗi lần lưu tạo một phiên bản mới áp dụng cho đơn tạo từ lúc lưu; vé đã bán không tính lại.
import RefreshButton from "@renderer/components/RefreshButton";
import { REVENUE_SPLIT_CONFIG_CHANGED } from "@renderer/api/revenueSplitConfig.api";
import {
  useRevenueSplitConfig,
  useUpdateRevenueSplitConfig
} from "@renderer/hooks/sharingRates/useRevenueSplitConfig";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorCode, getSafeApiErrorMessage } from "@renderer/lib/apiError";
import { formatMoney } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { RevenueSplitConfigVersion } from "@shared/types";
import {
  Alert,
  Button,
  Card,
  InputNumber,
  Skeleton,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography
} from "antd";
import type { TableProps } from "antd";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { useEffect, useMemo, useState } from "react";
import {
  DEFAULT_BASE_TICKET_PRICE_LIMITS,
  isConfigChanged,
  splitTicket,
  validateBaseTicketPrice
} from "./revenueSplit";

const { Text } = Typography;

const EXAMPLE_FILM_SURCHARGE = 10000;
const EXAMPLE_RATE = 0.5;
const EXAMPLE_SEATS = [
  { key: "normal", label: "Ghế thường", seatPrice: 85000 },
  { key: "vip", label: "Ghế VIP", seatPrice: 90000 }
];

const formatVersionState = (enabled: boolean | null, price: number | null) => {
  if (enabled === null) return "—";
  const priceLabel = price === null ? "chưa nhập giá" : formatMoney(price);
  return `${enabled ? "Bật" : "Tắt"} · ${priceLabel}`;
};

type ExampleRow = { key: string; label: string; values: number[]; strong?: boolean };

const ExampleTable = ({ baseTicketPrice }: { baseTicketPrice: number }) => {
  const splits = EXAMPLE_SEATS.map((seat) =>
    splitTicket({
      seatPrice: seat.seatPrice,
      filmSurcharge: EXAMPLE_FILM_SURCHARGE,
      baseTicketPrice,
      rate: EXAMPLE_RATE
    })
  );
  const rows: ExampleRow[] = [
    { key: "seat", label: "Giá ghế", values: EXAMPLE_SEATS.map((seat) => seat.seatPrice) },
    { key: "film", label: "Phụ thu phim dài", values: splits.map((split) => split.filmSurcharge) },
    {
      key: "pay",
      label: "Khách thanh toán",
      values: splits.map((split) => split.customerPays),
      strong: true
    },
    {
      key: "share",
      label: "Doanh thu tính chia (giá gốc)",
      values: splits.map((split) => split.shareable)
    },
    {
      key: "seatSurcharge",
      label: "Phụ thu chênh lệch ghế",
      values: splits.map((split) => split.seatSurcharge)
    },
    {
      key: "totalSurcharge",
      label: "Tổng phụ thu (NCC 100%)",
      values: splits.map((split) => split.totalSurcharge)
    },
    {
      key: "ncc",
      label: "NCC hưởng",
      values: splits.map((split) => split.nccRevenue),
      strong: true
    },
    {
      key: "owner",
      label: "Chủ phim hưởng",
      values: splits.map((split) => split.ownerRevenue),
      strong: true
    }
  ];
  return (
    <Table<ExampleRow>
      size="small"
      bordered
      pagination={false}
      rowKey="key"
      dataSource={rows}
      columns={[
        {
          title: "Nội dung",
          dataIndex: "label",
          render: (value: string, row) => (row.strong ? <strong>{value}</strong> : value)
        },
        ...EXAMPLE_SEATS.map((seat, index) => ({
          title: seat.label,
          key: seat.key,
          align: "right" as const,
          render: (_: unknown, row: ExampleRow) => (
            <span
              className={row.strong ? "font-semibold" : undefined}
              data-testid={`example-${row.key}-${seat.key}`}
            >
              {formatMoney(row.values[index])}
            </span>
          )
        }))
      ]}
    />
  );
};

const historyColumns: TableProps<RevenueSplitConfigVersion>["columns"] = [
  {
    title: "Áp dụng từ",
    dataIndex: "effectiveFrom",
    width: 170,
    render: (value: string) => dayjs(value).format("DD/MM/YYYY HH:mm:ss")
  },
  {
    title: "Trạng thái",
    dataIndex: "enabled",
    width: 100,
    render: (value: boolean) => (value ? <Tag color="green">Bật</Tag> : <Tag>Tắt</Tag>)
  },
  {
    title: "Giá vé gốc",
    dataIndex: "baseTicketPrice",
    align: "right",
    width: 140,
    render: (value: number | null) => (value === null ? "—" : formatMoney(value))
  },
  {
    title: "Trước đó",
    key: "previous",
    render: (_, row) => formatVersionState(row.previousEnabled, row.previousBaseTicketPrice)
  },
  { title: "Người lưu", dataIndex: "createdUser", width: 140 },
  {
    title: "Lưu lúc",
    dataIndex: "createdOnUtc",
    width: 170,
    render: (value: string) => dayjs(value).format("DD/MM/YYYY HH:mm:ss")
  }
];

interface BaseTicketPriceTabProps {
  onActionsChange?: (actions: ReactNode) => void;
}

const BaseTicketPriceTab = ({ onActionsChange }: BaseTicketPriceTabProps) => {
  const { message, modal } = useAntdApp();
  const { can } = usePermission();
  const canUpdate = can("revenue_sharing", "update");
  const { data: config, isLoading, isFetching, error, refetch } = useRevenueSplitConfig();
  const updateConfig = useUpdateRevenueSplitConfig();
  const [draftEnabled, setDraftEnabled] = useState(false);
  const [draftPrice, setDraftPrice] = useState<number | null>(null);

  useEffect(() => {
    if (!config) return;
    setDraftEnabled(config.enabled);
    setDraftPrice(config.baseTicketPrice);
  }, [config]);

  const limits = config?.limits ?? DEFAULT_BASE_TICKET_PRICE_LIMITS;
  const validationError = validateBaseTicketPrice(draftPrice, draftEnabled, limits);
  const saved = {
    enabled: config?.enabled ?? false,
    baseTicketPrice: config?.baseTicketPrice ?? null
  };
  const draft = { enabled: draftEnabled, baseTicketPrice: draftPrice };
  const hasChanges = isConfigChanged(saved, draft);
  const isEditable = canUpdate && !!config?.schemaReady;

  const tabBarActions = useMemo(
    () => (
      <div className="mb-1 flex items-center justify-end gap-2">
        <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
      </div>
    ),
    [isFetching, refetch]
  );

  useEffect(() => {
    onActionsChange?.(tabBarActions);
  }, [onActionsChange, tabBarActions]);

  const save = async () => {
    try {
      await updateConfig.mutateAsync({
        enabled: draftEnabled,
        baseTicketPrice: draftPrice ?? undefined,
        expectedVersionId: config?.current?.id ?? null
      });
      message.success("Đã lưu cấu hình giá vé gốc. Áp dụng cho các đơn tạo từ bây giờ.");
    } catch (saveError) {
      if (getApiErrorCode(saveError) === REVENUE_SPLIT_CONFIG_CHANGED) {
        message.warning(
          "Cấu hình vừa được người khác thay đổi. Đã tải lại, vui lòng kiểm tra rồi lưu lại."
        );
        refetch();
        return;
      }
      message.error(getSafeApiErrorMessage(saveError, "Lưu cấu hình giá vé gốc thất bại"));
    }
  };

  const confirmSave = () => {
    modal.confirm({
      title: "Lưu cấu hình giá vé gốc?",
      content: (
        <div className="flex flex-col gap-1">
          <span>
            Hiện hành: <strong>{formatVersionState(saved.enabled, saved.baseTicketPrice)}</strong>
          </span>
          <span>
            Sau khi lưu: <strong>{formatVersionState(draft.enabled, draft.baseTicketPrice)}</strong>
          </span>
          <Text type="secondary">
            Áp dụng cho các đơn tạo từ thời điểm lưu. Vé đã bán giữ nguyên cách chia doanh thu cũ.
          </Text>
        </div>
      ),
      okText: "Lưu",
      cancelText: "Hủy",
      onOk: save
    });
  };

  if (error) {
    return (
      <Alert
        type="error"
        showIcon
        title="Không tải được cấu hình giá vé gốc"
        description={getSafeApiErrorMessage(error, "Không tải được cấu hình giá vé gốc")}
        action={
          <Button size="small" onClick={() => refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  }

  if (isLoading || !config) return <Skeleton active />;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-auto pb-4">
      {!config.schemaReady && (
        <Alert
          type="warning"
          showIcon
          title="Cơ sở dữ liệu chưa có bảng cấu hình giá vé gốc (migration 20261130_01_revenue_split). Báo cáo vẫn chia doanh thu theo cách cũ."
        />
      )}
      <Alert
        type="info"
        showIcon
        title="Cách phân bổ doanh thu khi bật"
        description={
          <ul className="m-0 list-disc pl-5">
            <li>
              Phần giá vé đến mức giá vé gốc: chia với chủ phim theo tỷ lệ hiện hành của từng phim.
            </li>
            <li>Phần giá ghế vượt giá vé gốc (phụ thu ghế) và phụ thu phim dài: NCC hưởng 100%.</li>
            <li>Giá ghế thấp hơn giá vé gốc: không phát sinh phụ thu ghế, chia toàn bộ giá ghế.</li>
            <li>
              Vé giảm giá (U22, voucher...), suất giá nhập tay/đồng giá: giữ cách chia cũ và được
              thống kê riêng là &quot;chưa phân bổ&quot; trong báo cáo.
            </li>
            <li>
              Mỗi lần lưu áp dụng cho đơn tạo từ thời điểm lưu; vé đã bán không tính lại. Khi tắt,
              giá đã nhập vẫn được giữ.
            </li>
          </ul>
        }
      />
      <Card size="small" title="Cấu hình">
        <div className="flex flex-wrap items-end gap-6">
          <div className="flex flex-col items-start gap-1">
            <Text type="secondary">Tách phụ thu khỏi doanh thu chia</Text>
            <Tooltip
              title={canUpdate ? undefined : "Bạn không có quyền cập nhật (revenue_sharing.update)"}
            >
              <Switch
                checked={draftEnabled}
                onChange={setDraftEnabled}
                disabled={!isEditable}
                checkedChildren="Bật"
                unCheckedChildren="Tắt"
                aria-label="Tách phụ thu khỏi doanh thu chia"
              />
            </Tooltip>
          </div>
          <div className="flex flex-col gap-1">
            <Text type="secondary">Giá vé gốc (VNĐ, áp dụng mọi loại ghế)</Text>
            <InputNumber<number>
              className="w-48!"
              min={limits.min}
              max={limits.max}
              step={limits.step}
              precision={0}
              value={draftPrice}
              onChange={(value) => setDraftPrice(value ?? null)}
              disabled={!isEditable}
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
          <Button
            type="primary"
            onClick={confirmSave}
            disabled={!isEditable || !hasChanges || !!validationError}
            loading={updateConfig.isPending}
          >
            Lưu cấu hình
          </Button>
        </div>
        {validationError && (
          <Text type="danger" className="mt-2 block" data-testid="base-price-error">
            {validationError}
          </Text>
        )}
        <Text type="secondary" className="mt-3 block" data-testid="revenue-split-current">
          {config.current
            ? `Đang áp dụng: ${formatVersionState(config.current.enabled, config.current.baseTicketPrice)} từ ${dayjs(config.current.effectiveFrom).format("DD/MM/YYYY HH:mm:ss")} (${config.current.createdUser})`
            : "Chưa cấu hình: đang chia toàn bộ doanh thu vé theo tỷ lệ (cách cũ)."}
        </Text>
      </Card>
      {draftPrice !== null && !validationError && (
        <Card
          size="small"
          title={`Ví dụ: giá vé gốc ${formatMoney(draftPrice)}, phụ thu phim dài ${formatMoney(EXAMPLE_FILM_SURCHARGE)}, tỷ lệ chia 50/50`}
        >
          <ExampleTable baseTicketPrice={draftPrice} />
        </Card>
      )}
      <Card size="small" title="Lịch sử thay đổi">
        <Table<RevenueSplitConfigVersion>
          size="small"
          bordered
          rowKey="id"
          dataSource={config.history}
          columns={historyColumns}
          pagination={{ pageSize: 10, size: "small", hideOnSinglePage: true }}
          locale={{ emptyText: "Chưa có thay đổi" }}
        />
      </Card>
    </div>
  );
};

export default BaseTicketPriceTab;
