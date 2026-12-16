import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { useCustomerHistory } from "@renderer/hooks/customers/useCustomers";
import { formatNumber } from "@renderer/lib/utils";
import type { CustomerHistoryItems, CustomerHistoryKind } from "@shared/types";
import { Alert, Button, type TableProps } from "antd";
import { useState, type ReactNode } from "react";
import { getCustomerErrorMessage } from "../customer.utils";
import { CUSTOMER_PAGE_SIZES } from "../customerListState";

interface CustomerHistoryTabProps<K extends CustomerHistoryKind> {
  kind: K;
  customerId: number;
  columns: TableProps<CustomerHistoryItems[K]>["columns"];
  scrollX: number;
  emptyText: string;
  /** Đơn vị ở dòng tổng, vd "lần đổi hạng". */
  unit: string;
  header?: ReactNode;
  /** Bảng có thể đổi sau một lần đồng bộ: đọc lại khi giá trị này đổi. */
  syncMark?: string;
}

/** Một bảng lịch sử phân trang phía server trong chi tiết khách hàng. */
const CustomerHistoryTab = <K extends CustomerHistoryKind>({
  kind,
  customerId,
  columns,
  scrollX,
  emptyText,
  unit,
  header,
  syncMark
}: CustomerHistoryTabProps<K>) => {
  const [paging, setPaging] = useState({ current: 1, pageSize: CUSTOMER_PAGE_SIZES[0] });
  const history = useCustomerHistory(kind, customerId, paging, syncMark);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {header}
      {history.isError && (
        <Alert
          type="error"
          showIcon
          title={getCustomerErrorMessage(history.error, "Không tải được lịch sử")}
          action={
            <Button size="small" onClick={() => void history.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      <AutoHeightTable<CustomerHistoryItems[K]>
        rowKey="id"
        size="small"
        bordered
        loading={history.isFetching}
        dataSource={history.isError ? [] : (history.data?.data ?? [])}
        columns={columns}
        scroll={{ x: scrollX }}
        locale={{ emptyText: history.isError ? " " : emptyText }}
        pagination={{
          ...paging,
          total: history.data?.total ?? 0,
          size: "middle",
          showSizeChanger: true,
          pageSizeOptions: CUSTOMER_PAGE_SIZES,
          showTotal: (total) => `Tổng ${formatNumber(total)} ${unit}`,
          onChange: (current, pageSize) =>
            setPaging({ current: pageSize === paging.pageSize ? current : 1, pageSize })
        }}
      />
    </div>
  );
};

export default CustomerHistoryTab;
