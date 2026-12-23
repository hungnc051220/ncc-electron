import Icon, { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { usePaymentMethodRevenueReport } from "@renderer/hooks/reports/usePaymentMethodRevenueReport";
import { formatMoney, formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { PaymentMethodRevenueReportItem } from "@shared/types";
import type { TableProps } from "antd";
import { Dropdown, Table } from "antd";
import dayjs from "dayjs";
import { DownloadIcon } from "lucide-react";
import { useMemo, useState } from "react";
import ExportExcelButton from "./components/ExportExcel";
import Filter from "./components/Filter";
import { useExportPaymentMethodOrders } from "./components/useExportPaymentMethodOrders";

export type FilterValues = {
  dateRange?: [string, string];
};

/** Một dòng = một cổng thanh toán của một loại vé (cùng tên có thể có cả Online và Offline). */
export const getPaymentMethodRowKey = (item: PaymentMethodRevenueReportItem) =>
  `${item.sourceName ?? ""}-${item.isOnline ? "online" : "offline"}`;

export const getDefaultFilterValues = (): FilterValues => ({
  dateRange: [dayjs().startOf("day").format(), dayjs().endOf("day").format()]
});

type SummaryTotals = {
  countEticket: number;
  countOrder: number;
  totalChair: number;
  totalPrice: number;
};

const SoldTicketsPage = () => {
  const [filterValues, setFilterValues] = useState<FilterValues>(() => getDefaultFilterValues());

  const dto = useMemo(
    () => ({
      storeId: 0,
      fromDate: dayjs(filterValues.dateRange?.[0]).startOf("day").format(),
      toDate: dayjs(filterValues.dateRange?.[1]).endOf("day").format()
    }),
    [filterValues.dateRange]
  );

  const { data, isFetching, refetch } = usePaymentMethodRevenueReport(dto);
  const { can } = usePermission();
  const canExport = can("sold_tickets", "export");
  const exportOrders = useExportPaymentMethodOrders();
  const tableData = useMemo(() => data?.data || [], [data?.data]);

  const summary = useMemo(
    () =>
      tableData.reduce<SummaryTotals>(
        (total, item) => ({
          countEticket: total.countEticket + (item.countEticket || 0),
          countOrder: total.countOrder + (item.countOrder || 0),
          totalChair: total.totalChair + (item.totalChair || 0),
          totalPrice: total.totalPrice + (item.totalPrice || 0)
        }),
        {
          countEticket: 0,
          countOrder: 0,
          totalChair: 0,
          totalPrice: 0
        }
      ),
    [tableData]
  );

  const columns: TableProps<PaymentMethodRevenueReportItem>["columns"] = [
    {
      title: "STT",
      key: "index",
      align: "left",
      width: 50,
      render: (_, __, index) => index + 1
    },
    {
      title: "Cổng thanh toán",
      dataIndex: "sourceName",
      key: "sourceName",
      width: 260
    },
    {
      title: "Loại vé",
      dataIndex: "isOnline",
      key: "isOnline",
      width: 140,
      render: (value) => (value ? "Online" : "Offline")
    },
    {
      title: "Số lượng đơn hàng điện tử đã xuất",
      key: "countEticket",
      dataIndex: "countEticket",
      align: "right",
      width: 220,
      render: (value) => formatNumber(value || 0)
    },
    {
      title: "Số lượng đơn hàng đã bán",
      dataIndex: "countOrder",
      key: "countOrder",
      align: "right",
      width: 180,
      render: (value) => formatNumber(value || 0)
    },
    {
      title: "Số lượng ghế đã bán",
      dataIndex: "totalChair",
      key: "totalChair",
      align: "right",
      width: 180,
      render: (value) => formatNumber(value || 0)
    },
    {
      title: "Tổng tiền thanh toán",
      dataIndex: "totalPrice",
      key: "totalPrice",
      align: "right",
      width: 200,
      render: (value) => formatMoney(value || 0)
    },
    ...(canExport
      ? [
          {
            title: "",
            key: "operation",
            width: 50,
            render: (_: unknown, record: PaymentMethodRevenueReportItem) => (
              <Dropdown
                menu={{
                  items: [
                    {
                      key: "export-orders",
                      icon: <Icon component={DownloadIcon} />,
                      label: "Xuất Excel danh sách đơn"
                    }
                  ],
                  onClick: () =>
                    void exportOrders({ item: record, fromDate: dto.fromDate, toDate: dto.toDate })
                }}
                arrow
                trigger={["click"]}
              >
                <MoreOutlined aria-label={`Thao tác ${record.sourceName ?? ""}`} />
              </Dropdown>
            ),
            align: "center" as const,
            fixed: "right" as const
          }
        ]
      : [])
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4 pb-3">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          <>
            <ExportExcelButton
              tableData={tableData}
              dateRange={filterValues.dateRange}
              loading={isFetching}
            />
            <Filter filterValues={filterValues} onSearch={setFilterValues} />
            <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
          </>
        }
      />

      <AutoHeightTable
        rowKey={getPaymentMethodRowKey}
        dataSource={tableData}
        columns={columns}
        bordered
        loading={isFetching}
        pagination={false}
        size="small"
        summary={
          tableData.length > 0
            ? () => (
                <Table.Summary fixed>
                  <Table.Summary.Row>
                    <Table.Summary.Cell index={0} colSpan={3} align="center" className="font-bold">
                      Tổng
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={3} align="right" className="font-bold">
                      {formatNumber(summary.countEticket)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={4} align="right" className="font-bold">
                      {formatNumber(summary.countOrder)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={5} align="right" className="font-bold">
                      {formatNumber(summary.totalChair)}
                    </Table.Summary.Cell>
                    <Table.Summary.Cell index={6} align="right" className="font-bold">
                      {formatNumber(summary.totalPrice)}
                    </Table.Summary.Cell>
                    {canExport && <Table.Summary.Cell index={7} />}
                  </Table.Summary.Row>
                </Table.Summary>
              )
            : undefined
        }
      />
    </div>
  );
};

export default SoldTicketsPage;
