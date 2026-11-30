import Icon, { MoreOutlined, WarningOutlined } from "@ant-design/icons";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import RefreshButton from "@renderer/components/RefreshButton";
import { useReportRevenueSharing } from "@renderer/hooks/reports/useReportRevenueSharing";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import {
  compareNumber,
  compareText,
  filterEmptyValues,
  formatMoney,
  formatNumber
} from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import { ReportRevenueSharingProps } from "@shared/types";
import type { PaginationProps, TableProps } from "antd";
import { Alert, Button, Dropdown, Table, Tooltip } from "antd";
import dayjs from "dayjs";
import { DownloadIcon, FileSpreadsheet, PlusIcon, SquarePen } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RevenueSharingFilterValues } from "../../types";
import { addSharingSplitFields, toSharingSplitFields } from "../baseTicketPriceTab/revenueSplit";
import { exportRevenueSharingExcel } from "../ExportExcel";
import { exportRevenueSharingListExcel } from "../ExportListExcel";
import Filter from "../Filter";
import RevenueSharingDialog from "./RevenueSharingDialog";

interface RevenueSharingTabProps {
  onActionsChange?: (actions: ReactNode) => void;
}

const RevenueSharingTab = ({ onActionsChange }: RevenueSharingTabProps) => {
  const { message } = useAntdApp();
  const { can } = usePermission();
  const canCreate = can("revenue_sharing", "create");
  const canUpdate = can("revenue_sharing", "update");
  const canExport = can("revenue_sharing", "export");

  const [dialogOpen, setDialogOpen] = useState(false);
  const [selectedRevenueSharing, setSelectedRevenueSharing] =
    useState<ReportRevenueSharingProps | null>(null);
  const [filterValues, setFilterValues] = useState<RevenueSharingFilterValues>({});
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);

  const params = useMemo(() => {
    const { dateRange, ...rest } = filterValues;
    const filtered = filterEmptyValues(rest as Record<string, unknown>);

    if (filtered.manufacturerId) {
      filtered.manufacturerIds = [filtered.manufacturerId];
      delete filtered.manufacturerId;
    }

    if (filtered.filmId) {
      filtered.filmIds = [filtered.filmId];
      delete filtered.filmId;
    }

    if (dateRange && dateRange.length === 2) {
      filtered.fromDate = dayjs(dateRange[0]).startOf("day").toISOString();
      filtered.toDate = dayjs(dateRange[1]).endOf("day").toISOString();
    }

    return filtered;
  }, [filterValues]);

  const { data: revenueSharings, isFetching, refetch } = useReportRevenueSharing(params);

  const groupedRevenueSharings = useMemo(() => {
    if (!revenueSharings) {
      return [];
    }

    const grouped = new Map<number, ReportRevenueSharingProps>();

    revenueSharings.forEach((item) => {
      const existing = grouped.get(item.filmId);

      if (!existing) {
        grouped.set(item.filmId, { ...item, ...toSharingSplitFields(item) });
        return;
      }

      grouped.set(item.filmId, {
        ...existing,
        ...addSharingSplitFields(toSharingSplitFields(existing), toSharingSplitFields(item)),
        totalRevenue: existing.totalRevenue + item.totalRevenue,
        sharedRevenue: existing.sharedRevenue + item.sharedRevenue,
        totalTickets: existing.totalTickets + item.totalTickets
      });
    });

    return Array.from(grouped.values());
  }, [revenueSharings]);

  const revenueSummary = useMemo(() => {
    return groupedRevenueSharings.reduce(
      (totals, item) => {
        const split = toSharingSplitFields(item);
        totals.totalRevenueNCC += item.totalRevenue - item.sharedRevenue;
        totals.totalSharedRevenue += item.sharedRevenue;
        totals.allRevenue += item.totalRevenue;
        totals.shareableRevenue += split.shareableRevenue;
        totals.totalSurcharge += split.totalSurcharge;
        totals.unallocatedRevenue += split.unallocatedRevenue;
        totals.unallocatedTickets += split.unallocatedTickets;
        return totals;
      },
      {
        totalRevenueNCC: 0,
        totalSharedRevenue: 0,
        allRevenue: 0,
        shareableRevenue: 0,
        totalSurcharge: 0,
        unallocatedRevenue: 0,
        unallocatedTickets: 0
      }
    );
  }, [groupedRevenueSharings]);

  const hasRevenueSharingData = groupedRevenueSharings.length > 0;

  const handleAdd = useCallback(() => {
    setSelectedRevenueSharing(null);
    setDialogOpen(true);
  }, []);

  const handleSearch = useCallback((values: RevenueSharingFilterValues) => {
    setCurrent(1);
    setFilterValues(values);
  }, []);

  const handleEdit = useCallback((item: ReportRevenueSharingProps) => {
    setSelectedRevenueSharing(item);
    setDialogOpen(true);
  }, []);

  const handleDialogClose = useCallback((open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setSelectedRevenueSharing(null);
    }
  }, []);

  const handleExport = useCallback(
    async (item: ReportRevenueSharingProps) => {
      const messageKey = `export-revenue-sharing-${item.filmId}`;
      const [fromDate, toDate] = filterValues.dateRange ?? [];

      message.open({
        key: messageKey,
        type: "loading",
        content: "Đang xuất file excel...",
        duration: 0
      });

      try {
        const result = await exportRevenueSharingExcel({
          ...item,
          fromDate: fromDate ? dayjs(fromDate).format("YYYY-MM-DD") : undefined,
          toDate: toDate ? dayjs(toDate).format("YYYY-MM-DD") : undefined
        });

        if (result.canceled) {
          message.open({
            key: messageKey,
            type: "warning",
            content: "Bạn đã hủy lưu file excel"
          });
          return;
        }

        message.open({
          key: messageKey,
          type: "success",
          content: "Xuất file excel thành công"
        });
      } catch (error) {
        message.open({
          key: messageKey,
          type: "error",
          content: getApiErrorMessage(error, "Xuất excel thất bại")
        });
      }
    },
    [filterValues.dateRange, message]
  );

  const handleExportList = useCallback(async () => {
    const messageKey = "export-revenue-sharing-list";
    const [fromDate, toDate] = filterValues.dateRange ?? [];

    message.open({
      key: messageKey,
      type: "loading",
      content: "Đang xuất file excel...",
      duration: 0
    });

    try {
      const result = await exportRevenueSharingListExcel({
        data: groupedRevenueSharings,
        summary: revenueSummary,
        fromDate,
        toDate
      });

      if (result.canceled) {
        message.open({
          key: messageKey,
          type: "warning",
          content: "Bạn đã hủy lưu file excel"
        });
        return;
      }

      message.open({
        key: messageKey,
        type: "success",
        content: "Xuất file excel thành công"
      });
    } catch (error) {
      message.open({
        key: messageKey,
        type: "error",
        content: getApiErrorMessage(error, "Xuất excel thất bại")
      });
    }
  }, [filterValues.dateRange, groupedRevenueSharings, message, revenueSummary]);

  const actionItems = [
    ...(canUpdate ? [{ key: "1", icon: <SquarePen size={16} />, label: "Cập nhật" }] : []),
    ...(canExport ? [{ key: "2", icon: <FileSpreadsheet size={16} />, label: "Xuất excel" }] : [])
  ];

  const columns: TableProps<ReportRevenueSharingProps>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      render: (_, __, index) => (current - 1) * pageSize + index + 1,
      width: 50,
      fixed: "left"
    },
    {
      title: "Hãng phim",
      key: "manufacturerName",
      dataIndex: "manufacturerName",
      sorter: (a, b) => compareText(a.manufacturerName, b.manufacturerName)
    },
    {
      title: "Tên phim",
      key: "filmName",
      dataIndex: "filmName",
      sorter: (a, b) => compareText(a.filmName, b.filmName)
    },
    {
      title: "Ngày phát hành",
      key: "premieredDay",
      dataIndex: "premieredDay",
      sorter: (a, b) => dayjs(a.premieredDay).valueOf() - dayjs(b.premieredDay).valueOf(),
      render: (value: string) => dayjs(value).format("DD/MM/YYYY")
    },
    {
      title: "Doanh thu NCC",
      key: "revenueNCC",
      dataIndex: "revenueNCC",
      sorter: (a, b) =>
        compareNumber(a.totalRevenue - a.sharedRevenue, b.totalRevenue - b.sharedRevenue),
      render: (_, record) => formatMoney(record.totalRevenue - record.sharedRevenue),
      align: "right"
    },
    {
      title: "Doanh thu chủ phim",
      key: "sharedRevenue",
      dataIndex: "sharedRevenue",
      sorter: (a, b) => compareNumber(a.sharedRevenue, b.sharedRevenue),
      render: (value: number) => formatMoney(value),
      align: "right"
    },
    {
      title: "Doanh thu",
      key: "totalRevenue",
      dataIndex: "totalRevenue",
      sorter: (a, b) => compareNumber(a.totalRevenue, b.totalRevenue),
      render: (value: number) => formatMoney(value),
      align: "right"
    },
    {
      title: "Doanh thu tính chia",
      key: "shareableRevenue",
      sorter: (a, b) =>
        compareNumber(
          toSharingSplitFields(a).shareableRevenue,
          toSharingSplitFields(b).shareableRevenue
        ),
      render: (_, record) => {
        const split = toSharingSplitFields(record);
        if (!split.unallocatedTickets) return formatMoney(split.shareableRevenue);
        return (
          <Tooltip
            title={`${formatNumber(split.unallocatedTickets)} vé (${formatMoney(split.unallocatedRevenue)}) bán khi đã bật nhưng giữ cách chia cũ: vé giảm giá (U22, voucher...), suất giá nhập tay/đồng giá hoặc suất chưa có dữ liệu phụ thu.`}
          >
            <span data-testid={`unallocated-${record.filmId}`}>
              <WarningOutlined className="mr-1 text-orange-500" />
              {formatMoney(split.shareableRevenue)}
            </span>
          </Tooltip>
        );
      },
      align: "right"
    },
    {
      title: "Tổng phụ thu",
      key: "totalSurcharge",
      sorter: (a, b) =>
        compareNumber(
          toSharingSplitFields(a).totalSurcharge,
          toSharingSplitFields(b).totalSurcharge
        ),
      render: (_, record) => formatMoney(toSharingSplitFields(record).totalSurcharge),
      align: "right"
    },
    ...(actionItems.length
      ? [
          {
            title: "",
            key: "operation",
            width: 50,
            render: (_: unknown, record: ReportRevenueSharingProps) => (
              <Dropdown
                menu={{
                  items: actionItems,
                  onClick: (e) => {
                    if (e.key === "1") {
                      handleEdit(record);
                    }
                    if (e.key === "2") {
                      handleExport(record);
                    }
                  }
                }}
                arrow
                trigger={["click"]}
              >
                <MoreOutlined />
              </Dropdown>
            ),
            align: "center" as const,
            fixed: "right" as const
          }
        ]
      : [])
  ];

  const tabBarActions = useMemo(
    () => (
      <div className="flex items-center justify-end gap-2 mb-1">
        <Filter filterValues={filterValues} onSearch={handleSearch} />
        <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
        {canExport && (
          <Button
            variant="solid"
            color="green"
            disabled={!hasRevenueSharingData}
            onClick={handleExportList}
            icon={<Icon component={DownloadIcon} />}
          >
            Xuất excel
          </Button>
        )}
        {canCreate && (
          <Button type="primary" onClick={handleAdd} icon={<Icon component={PlusIcon} />}>
            Thêm mới
          </Button>
        )}
      </div>
    ),
    [
      canCreate,
      canExport,
      filterValues,
      handleAdd,
      handleExportList,
      handleSearch,
      hasRevenueSharingData,
      isFetching,
      refetch
    ]
  );

  useEffect(() => {
    onActionsChange?.(tabBarActions);
  }, [onActionsChange, tabBarActions]);

  const handlePaginationChange = useCallback<NonNullable<PaginationProps["onChange"]>>(
    (page, nextPageSize) => {
      setCurrent(page);
      setPageSize(nextPageSize);
    },
    []
  );

  const handlePageSizeChange = useCallback<NonNullable<PaginationProps["onShowSizeChange"]>>(
    (page, nextPageSize) => {
      setCurrent(page);
      setPageSize(nextPageSize);
    },
    []
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      {revenueSummary.unallocatedTickets > 0 && (
        <Alert
          type="warning"
          showIcon
          data-testid="unallocated-warning"
          title={`${formatNumber(revenueSummary.unallocatedTickets)} vé (${formatMoney(revenueSummary.unallocatedRevenue)}) bán khi đã bật giá vé gốc nhưng chưa đủ căn cứ phân bổ: toàn bộ doanh thu các vé này vẫn chia theo tỷ lệ như cũ.`}
          description="Gồm vé giảm giá chính sách/khuyến mại, suất đồng giá và suất chưa có dữ liệu định giá. Lý do chi tiết từng phim có trong file Excel chi tiết."
        />
      )}
      <AutoHeightTable
        rowKey={(record) => record.filmId}
        dataSource={groupedRevenueSharings}
        columns={columns}
        bordered
        size="small"
        loading={isFetching}
        pagination={{
          current,
          pageSize,
          onChange: handlePaginationChange,
          onShowSizeChange: handlePageSizeChange,
          total: groupedRevenueSharings.length,
          size: "middle",
          pageSizeOptions: [20, 50, 100],
          showSizeChanger: true,
          showTotal: (total) => `Tổng ${formatNumber(total)} bản ghi`
        }}
        summary={() => {
          return revenueSharings && revenueSharings.length > 0 ? (
            // fixed: dòng Tổng luôn dính đáy vùng cuộn của bảng
            <Table.Summary fixed>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={4} align="center" className="font-bold">
                  Tổng
                </Table.Summary.Cell>
                <Table.Summary.Cell align="right" index={4} className="font-bold">
                  {formatMoney(revenueSummary.totalRevenueNCC)}
                </Table.Summary.Cell>
                <Table.Summary.Cell align="right" index={5} className="font-bold">
                  {formatMoney(revenueSummary.totalSharedRevenue)}
                </Table.Summary.Cell>
                <Table.Summary.Cell align="right" index={6} className="font-bold">
                  {formatMoney(revenueSummary.allRevenue)}
                </Table.Summary.Cell>
                <Table.Summary.Cell align="right" index={7} className="font-bold">
                  {formatMoney(revenueSummary.shareableRevenue)}
                </Table.Summary.Cell>
                <Table.Summary.Cell align="right" index={8} className="font-bold">
                  {formatMoney(revenueSummary.totalSurcharge)}
                </Table.Summary.Cell>
              </Table.Summary.Row>
            </Table.Summary>
          ) : null;
        }}
      />

      {dialogOpen && (
        <RevenueSharingDialog
          open={dialogOpen}
          onOpenChange={handleDialogClose}
          editingRevenueSharing={selectedRevenueSharing}
        />
      )}
    </div>
  );
};

export default RevenueSharingTab;
