import Icon from "@ant-design/icons";
import type { MissingInvoicesQuery } from "@renderer/api/invoice.api";
import { useMissingInvoices } from "@renderer/hooks/invoices/useMissingInvoices";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { formatMoney, formatNumber } from "@renderer/lib/utils";
import { Alert, Button, DatePicker, Typography } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { DownloadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import { MISSING_INVOICES_MAX_DAYS } from "../missingInvoice.utils";
import { exportMissingInvoicesExcel } from "./exportMissingInvoicesExcel";
import MissingInvoicesTable from "./MissingInvoicesTable";

const API_DATE_FORMAT = "YYYY-MM-DD";

interface MissingInvoicesTabProps {
  canView: boolean;
  canExport: boolean;
  onViewOrder: (orderId: number) => void;
}

/** Đối soát: mọi đơn đã thanh toán trong khoảng ngày mà không có hóa đơn. */
const MissingInvoicesTab = ({ canView, canExport, onViewOrder }: MissingInvoicesTabProps) => {
  const { message } = useAntdApp();
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => [dayjs().subtract(29, "day"), dayjs()]);
  const [isExporting, setIsExporting] = useState(false);
  const params = useMemo<MissingInvoicesQuery>(
    () => ({
      fromDate: range[0].format(API_DATE_FORMAT),
      toDate: range[1].format(API_DATE_FORMAT)
    }),
    [range]
  );
  const { data, error, isFetching } = useMissingInvoices(params);
  const items = data?.items ?? [];

  const handleExport = async () => {
    if (!data) return;
    setIsExporting(true);
    try {
      const result = await exportMissingInvoicesExcel(data);
      if (!result.canceled) message.success("Xuất file Excel thành công");
    } catch (exportError) {
      message.error(
        exportError instanceof Error ? exportError.message : "Xuất file Excel thất bại"
      );
    } finally {
      setIsExporting(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <div className="flex shrink-0 flex-wrap items-center gap-3">
        <DatePicker.RangePicker
          value={range}
          format="DD/MM/YYYY"
          allowClear={false}
          aria-label="Ngày bán"
          disabledDate={(current, { from }) =>
            current.isAfter(dayjs(), "day") ||
            (!!from && Math.abs(current.diff(from, "day")) >= MISSING_INVOICES_MAX_DAYS)
          }
          onChange={(value) => {
            if (value?.[0] && value[1]) setRange([value[0], value[1]]);
          }}
        />
        {data && (
          <Typography.Text strong>
            {formatNumber(data.total)} đơn, tổng {formatMoney(data.totalAmount)}
          </Typography.Text>
        )}
        {canView && (
          <Button
            className="ml-auto"
            variant="solid"
            color="green"
            icon={<Icon component={DownloadIcon} />}
            loading={isExporting}
            disabled={items.length === 0}
            onClick={() => void handleExport()}
          >
            Xuất Excel
          </Button>
        )}
      </div>
      {error && (
        <Alert
          type="error"
          showIcon
          title={getApiErrorMessage(error, "Không tải được danh sách đơn chưa có hóa đơn")}
        />
      )}
      {data && data.total > items.length && (
        <Alert
          type="warning"
          showIcon
          title={`Chỉ hiện ${items.length} đơn mới nhất, hãy chọn khoảng ngày ngắn hơn để xem đủ`}
        />
      )}
      <MissingInvoicesTable
        items={items}
        loading={isFetching}
        emptyText="Mọi đơn đã thanh toán trong khoảng này đều có hóa đơn"
        canView={canView}
        canExport={canExport}
        onViewOrder={onViewOrder}
      />
    </div>
  );
};

export default MissingInvoicesTab;
