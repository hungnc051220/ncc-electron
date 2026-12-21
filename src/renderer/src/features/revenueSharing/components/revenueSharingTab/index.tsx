import Icon, { MoreOutlined } from "@ant-design/icons";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import RefreshButton from "@renderer/components/RefreshButton";
import { useReportRevenueSharing } from "@renderer/hooks/reports/useReportRevenueSharing";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { compareNumber, compareText, filterEmptyValues, formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import { RevenueSharingFilmProps } from "@shared/types";
import type { PaginationProps, TableProps } from "antd";
import { Alert, Button, Dropdown, Popover, Table, Tooltip } from "antd";
import dayjs from "dayjs";
import { DownloadIcon, FileSpreadsheet, PlusIcon, SquarePen, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useState } from "react";
import { RevenueSharingFilterValues } from "../../types";
import { exportRevenueSharingExcel } from "../ExportExcel";
import { exportRevenueSharingListExcel } from "../ExportListExcel";
import Filter from "../Filter";
import {
  getBlockingIssues,
  getRevenueSharingValue,
  renderRevenueSharingAmount,
  REVENUE_SHARING_AMOUNT_COLUMNS,
  type RevenueSharingAmountKey
} from "../revenueSharingColumns";
import RevenueSharingDialog from "./RevenueSharingDialog";

type SortKey = "manufacturerName" | "filmName" | "premieredDay" | RevenueSharingAmountKey;
type SortState = { key: SortKey; order: "ascend" | "descend" };

const BLOCKED_EXPORT_MESSAGE =
  "Còn phim chưa xác định được doanh thu phân chia, chưa thể xuất excel tổng hợp.";
const MAX_FILMS_IN_POPOVER = 20;

const compareFilms = (
  left: RevenueSharingFilmProps,
  right: RevenueSharingFilmProps,
  key: SortKey
): number => {
  if (key === "manufacturerName" || key === "filmName") return compareText(left[key], right[key]);
  if (key === "premieredDay") {
    return dayjs(left.premieredDay ?? 0).valueOf() - dayjs(right.premieredDay ?? 0).valueOf();
  }
  return compareNumber(getRevenueSharingValue(left, key), getRevenueSharingValue(right, key));
};

/** Một thứ tự cho cả bảng và Excel. */
const sortFilms = (films: RevenueSharingFilmProps[], sort: SortState | null) => {
  if (!sort) return films;
  const direction = sort.order === "descend" ? -1 : 1;
  return [...films].sort((left, right) => direction * compareFilms(left, right, sort.key));
};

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
    useState<RevenueSharingFilmProps | null>(null);
  const [filterValues, setFilterValues] = useState<RevenueSharingFilterValues>({});
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [sort, setSort] = useState<SortState | null>(null);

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

  const { data: report, isFetching, isPlaceholderData, refetch } = useReportRevenueSharing(params);
  const films = useMemo(() => sortFilms(report?.films ?? [], sort), [report, sort]);
  const totals = report?.totals;
  const filmsWithoutRate = report?.filmsWithoutRate ?? [];
  const hasRevenueSharingData = films.length > 0;
  const isExportBlocked = hasRevenueSharingData && report?.canExport === false;
  // Đang hiện số liệu của bộ lọc trước: chưa cho xuất, tránh file sai kỳ.
  const canExportList = hasRevenueSharingData && !isExportBlocked && !isPlaceholderData;

  const handleAdd = useCallback(() => {
    setSelectedRevenueSharing(null);
    setDialogOpen(true);
  }, []);

  const handleSearch = useCallback((values: RevenueSharingFilterValues) => {
    setCurrent(1);
    setFilterValues(values);
  }, []);

  const handleEdit = useCallback((item: RevenueSharingFilmProps) => {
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
    async (item: RevenueSharingFilmProps) => {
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
    if (!totals) return;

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
        films,
        totals,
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
  }, [films, filterValues.dateRange, message, totals]);

  const actionItems = [
    ...(canUpdate ? [{ key: "1", icon: <SquarePen size={16} />, label: "Cập nhật" }] : []),
    ...(canExport ? [{ key: "2", icon: <FileSpreadsheet size={16} />, label: "Xuất excel" }] : [])
  ];

  const sortable = (key: SortKey) => ({
    sorter: true,
    showSorterTooltip: false,
    sortOrder: sort?.key === key ? sort.order : null
  });

  const columns: TableProps<RevenueSharingFilmProps>["columns"] = [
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
      width: 160,
      ...sortable("manufacturerName")
    },
    {
      title: "Tên phim",
      key: "filmName",
      dataIndex: "filmName",
      width: 200,
      ...sortable("filmName"),
      render: (value: string, record) => (
        <span>
          {value}
          {record.issues.length > 0 && (
            <Tooltip
              title={record.issues.map((issue) => (
                <div key={`${issue.code}-${issue.message}`}>{issue.message}</div>
              ))}
            >
              <TriangleAlert
                size={16}
                aria-label="Cảnh báo phân chia doanh thu"
                className={`ml-1 inline cursor-help align-text-bottom ${getBlockingIssues(record).length > 0 ? "text-red-600" : "text-amber-600"}`}
              />
            </Tooltip>
          )}
        </span>
      )
    },
    {
      title: "Ngày phát hành",
      key: "premieredDay",
      dataIndex: "premieredDay",
      width: 135,
      ...sortable("premieredDay"),
      render: (value: string | null) => (value ? dayjs(value).format("DD/MM/YYYY") : "")
    },
    ...REVENUE_SHARING_AMOUNT_COLUMNS.map((column) => ({
      title: (
        <Tooltip title={column.description}>
          <span className="cursor-help">{column.title}</span>
        </Tooltip>
      ),
      key: column.key,
      dataIndex: column.key,
      width: column.width,
      align: "right" as const,
      ...sortable(column.key),
      render: (_: unknown, record: RevenueSharingFilmProps) =>
        renderRevenueSharingAmount(record, column.key)
    })),
    ...(actionItems.length
      ? [
          {
            title: "",
            key: "operation",
            width: 50,
            render: (_: unknown, record: RevenueSharingFilmProps) => (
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

  // Bề rộng cố định: tiêu đề (nhiều cột, không xuống dòng) và phần thân luôn thẳng cột.
  const tableWidth = columns.reduce((total, column) => total + Number(column.width ?? 0), 0);

  const tabBarActions = useMemo(
    () => (
      <div className="flex items-center justify-end gap-2 mb-1">
        <Filter filterValues={filterValues} onSearch={handleSearch} />
        <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
        {canExport && (
          <Tooltip title={isExportBlocked ? BLOCKED_EXPORT_MESSAGE : undefined}>
            <Button
              variant="solid"
              color="green"
              disabled={!canExportList}
              onClick={handleExportList}
              icon={<Icon component={DownloadIcon} />}
            >
              Xuất excel
            </Button>
          </Tooltip>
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
      canExportList,
      filterValues,
      handleAdd,
      handleExportList,
      handleSearch,
      isExportBlocked,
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

  const handleTableChange = useCallback<
    NonNullable<TableProps<RevenueSharingFilmProps>["onChange"]>
  >((_pagination, _filters, sorter, { action }) => {
    if (action !== "sort" || Array.isArray(sorter)) return;
    setSort(sorter.order ? { key: sorter.columnKey as SortKey, order: sorter.order } : null);
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col">
      {!!totals?.blockedFilms && (
        <Alert
          type="error"
          showIcon
          className="mb-2"
          title={`${formatNumber(totals.blockedFilms)} phim chưa xác định được doanh thu phân chia, chưa được cộng vào dòng Tổng và chưa thể xuất excel. Xem lý do ở biểu tượng cảnh báo cạnh tên phim.`}
        />
      )}
      {filmsWithoutRate.length > 0 && (
        <Alert
          type="warning"
          showIcon
          className="mb-2"
          title={`${formatNumber(filmsWithoutRate.length)} phim có vé bán trong kỳ nhưng chưa có tỷ lệ chia, không có trong danh sách.`}
          action={
            <Popover
              trigger="click"
              placement="bottomRight"
              content={
                <div className="max-h-80 overflow-auto">
                  {filmsWithoutRate.slice(0, MAX_FILMS_IN_POPOVER).map((film) => (
                    <div key={film.filmId}>
                      {film.filmName} ({film.manufacturerName}): {formatNumber(film.totalTickets)}{" "}
                      vé
                    </div>
                  ))}
                  {filmsWithoutRate.length > MAX_FILMS_IN_POPOVER && (
                    <div>
                      và {formatNumber(filmsWithoutRate.length - MAX_FILMS_IN_POPOVER)} phim khác
                    </div>
                  )}
                </div>
              }
            >
              <Button size="small" type="link">
                Xem danh sách
              </Button>
            </Popover>
          }
        />
      )}
      <AutoHeightTable
        rowKey={(record) => `${record.filmId}-${record.manufacturerId}`}
        dataSource={films}
        columns={columns}
        onChange={handleTableChange}
        scroll={{ x: tableWidth }}
        bordered
        size="small"
        loading={isFetching}
        pagination={{
          current,
          pageSize,
          onChange: handlePaginationChange,
          onShowSizeChange: handlePageSizeChange,
          total: films.length,
          size: "middle",
          pageSizeOptions: [20, 50, 100],
          showSizeChanger: true,
          showTotal: (total) => `Tổng ${formatNumber(total)} bản ghi`
        }}
        summary={() =>
          totals && hasRevenueSharingData ? (
            // fixed: dòng Tổng luôn dính đáy vùng cuộn của bảng
            <Table.Summary fixed>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={4} align="center" className="font-bold">
                  Tổng
                </Table.Summary.Cell>
                {REVENUE_SHARING_AMOUNT_COLUMNS.map((column, index) => (
                  <Table.Summary.Cell
                    key={column.key}
                    align="right"
                    index={index + 4}
                    className="font-bold"
                  >
                    {renderRevenueSharingAmount(totals, column.key)}
                  </Table.Summary.Cell>
                ))}
                {actionItems.length > 0 && (
                  <Table.Summary.Cell index={REVENUE_SHARING_AMOUNT_COLUMNS.length + 4} />
                )}
              </Table.Summary.Row>
            </Table.Summary>
          ) : null
        }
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
