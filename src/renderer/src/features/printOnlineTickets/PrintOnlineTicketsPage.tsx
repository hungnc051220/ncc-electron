import { MoreOutlined, SearchOutlined } from "@ant-design/icons";
import {
  ordersApi,
  type PrintOnlineOrderRow,
  type PrintOnlineOrdersQuery,
  type PrintOnlineSortField,
  type PrintOnlineStatus
} from "@renderer/api/orders.api";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { useMarkPrintedOrder } from "@renderer/hooks/orders/useMarkPrintedOrder";
import { usePrintOnlineOrders } from "@renderer/hooks/orders/usePrintOnlineOrders";
import { useUnmarkPrintedOrder } from "@renderer/hooks/orders/useUnmarkPrintedOrder";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { useUserDetail } from "@renderer/hooks/users/useUserDetail";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { getPrintErrorMessage } from "@renderer/lib/print";
import { buildTicketsFromOrder, formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePrinterStore } from "@renderer/store/printer.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { useQueryClient } from "@tanstack/react-query";
import type { TableProps } from "antd";
import { Dropdown, Input } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { Check, Eye, Printer, RotateCcw, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import OrderDetailDialog from "../orderHistory/components/OrderDetailDialog";
import Filter from "./components/Filter";

export interface ValuesProps {
  projectDate: Dayjs;
}

export const getDefaultFilterValues = (): ValuesProps => ({
  projectDate: dayjs()
});

const DEFAULT_PAGE_SIZE = 20;
const PAGE_SIZE_OPTIONS = [20, 50, 100];

const PRINTED_FILTER_OPTIONS: { text: string; value: PrintOnlineStatus }[] = [
  { text: "Đã in", value: "printed" },
  { text: "Chưa in", value: "unprinted" }
];

type ColumnFilters = { filmIds: number[]; roomIds: number[]; printStatus?: PrintOnlineStatus };
type Sorter = { field: PrintOnlineSortField; order: "ascend" | "descend" } | null;

const EMPTY_COLUMN_FILTERS: ColumnFilters = { filmIds: [], roomIds: [] };

const PrintOnlineTicketsPage = () => {
  const { message } = useAntdApp();
  const queryClient = useQueryClient();

  const [filterValues, setFilterValues] = useState<ValuesProps>(() => getDefaultFilterValues());
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [searchInput, setSearchInput] = useState("");
  const keyword = useDebounce(searchInput.trim(), 300);
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [sorter, setSorter] = useState<Sorter>(null);
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const selectedPrinter = usePrinterStore((s) => s.selectedPrinter);
  const { posShortName } = useSettingPosStore();
  const userId = useAuthStore((s) => s.userId);
  const { data: user } = useUserDetail(userId!);
  const staffName = user?.fullname;
  const { can } = usePermission();
  const canView = can("print_online_tickets", "view");
  const canPrint = can("print_online_tickets", "print");

  const params = useMemo<PrintOnlineOrdersQuery>(
    () => ({
      projectDate: filterValues.projectDate.format("YYYY-MM-DD"),
      keyword: keyword || undefined,
      filmIds: columnFilters.filmIds,
      roomIds: columnFilters.roomIds,
      printStatus: columnFilters.printStatus,
      sortField: sorter?.field,
      sortOrder: sorter ? (sorter.order === "ascend" ? "asc" : "desc") : undefined,
      current,
      pageSize
    }),
    [columnFilters, filterValues, keyword, current, pageSize, sorter]
  );

  const { data, isLoading, isFetching, refetch } = usePrintOnlineOrders(params);

  const { mutate: markPrinted } = useMarkPrintedOrder();
  const { mutate: unmarkPrinted } = useUnmarkPrintedOrder();

  const onPrint = useCallback(
    async (row: PrintOnlineOrderRow) => {
      const messageKey = `print-online-ticket-${row.orderId}`;
      message.loading({ key: messageKey, content: "Đang in vé..." });

      try {
        const orderDetail = await queryClient.fetchQuery({
          queryKey: ordersKeys.getDetail(row.orderId),
          queryFn: () => ordersApi.getDetail(row.orderId),
          staleTime: 0
        });
        const tickets = await buildTicketsFromOrder(orderDetail, staffName, posShortName);
        await window.api.printTickets(tickets, selectedPrinter);
        message.success({ key: messageKey, content: "In vé thành công" });
      } catch (error) {
        message.error({ key: messageKey, content: getPrintErrorMessage(error), duration: 4 });
        return;
      }

      markPrinted(
        { orderId: row.orderId, posShortName },
        {
          onError: (error: unknown) => {
            message.error(getApiErrorMessage(error, "Cập nhật trạng thái in vé thất bại"));
          }
        }
      );
    },
    [markPrinted, message, posShortName, queryClient, selectedPrinter, staffName]
  );

  const onUnmarkPrinted = useCallback(
    (row: PrintOnlineOrderRow) => {
      unmarkPrinted(
        { orderId: row.orderId },
        {
          onSuccess: () => message.success("Cho phép in lại vé thành công"),
          onError: (error: unknown) => {
            message.error(getApiErrorMessage(error, "Cho phép in lại vé thất bại"));
          }
        }
      );
    },
    [message, unmarkPrinted]
  );

  const filmOptions = useMemo(
    () => data?.facets.films.map((film) => ({ text: film.name, value: film.id })) ?? [],
    [data?.facets.films]
  );
  const roomOptions = useMemo(
    () => data?.facets.rooms.map((room) => ({ text: room.name, value: room.id })) ?? [],
    [data?.facets.rooms]
  );

  const columns = useMemo<TableProps<PrintOnlineOrderRow>["columns"]>(() => {
    const sortOrderOf = (field: PrintOnlineSortField) =>
      sorter?.field === field ? sorter.order : null;

    return [
      {
        title: "STT",
        key: "no",
        align: "center",
        render: (_, __, index) => (current - 1) * pageSize + index + 1,
        width: 60,
        fixed: "left"
      },
      {
        title: "Mã đặt vé",
        key: "barCode",
        dataIndex: "barCode",
        sorter: true,
        sortOrder: sortOrderOf("barCode"),
        fixed: "left",
        width: 150
      },
      {
        title: "Thời gian in vé",
        key: "printedOnUtc",
        dataIndex: "printedOnUtc",
        sorter: true,
        sortOrder: sortOrderOf("printedOnUtc"),
        render: (printedOnUtc: string | null) =>
          printedOnUtc ? dayjs(printedOnUtc).format("HH:mm DD/MM/YYYY") : "",
        width: 150,
        align: "center"
      },
      {
        title: "Mã thanh toán",
        key: "orderId",
        dataIndex: "orderId",
        sorter: true,
        sortOrder: sortOrderOf("orderId"),
        width: 150
      },
      {
        title: "Tên khách hàng",
        key: "customerName",
        dataIndex: "customerName",
        sorter: true,
        sortOrder: sortOrderOf("customerName"),
        width: 200
      },
      {
        title: "Số điện thoại",
        key: "customerPhone",
        dataIndex: "customerPhone",
        sorter: true,
        sortOrder: sortOrderOf("customerPhone"),
        width: 160
      },
      {
        title: "Tên phim",
        key: "filmName",
        dataIndex: "filmName",
        sorter: true,
        sortOrder: sortOrderOf("filmName"),
        filters: filmOptions,
        filterSearch: true,
        filteredValue: columnFilters.filmIds,
        width: 400
      },
      {
        title: "Ngày chiếu",
        key: "projectDate",
        dataIndex: "projectDate",
        render: (projectDate: string | null) =>
          projectDate ? dayjs(projectDate).format("DD/MM/YYYY") : "",
        width: 120,
        align: "center"
      },
      {
        title: "Giờ chiếu",
        key: "projectTime",
        dataIndex: "projectTime",
        sorter: true,
        sortOrder: sortOrderOf("projectTime"),
        render: (projectTime: string | null) =>
          projectTime ? dayjs(projectTime).format("HH:mm") : "",
        width: 110,
        align: "center"
      },
      {
        title: "Phòng",
        key: "roomName",
        dataIndex: "roomName",
        sorter: true,
        sortOrder: sortOrderOf("roomName"),
        filters: roomOptions,
        filteredValue: columnFilters.roomIds,
        width: 110,
        align: "center"
      },
      {
        title: "Số vé",
        key: "ticketCount",
        dataIndex: "ticketCount",
        sorter: true,
        sortOrder: sortOrderOf("ticketCount"),
        width: 90,
        align: "right"
      },
      {
        title: "Vị trí ghế",
        key: "seats",
        dataIndex: "seats",
        render: (seats: string) => (
          <div className="truncate" title={seats || undefined}>
            {seats}
          </div>
        )
      },
      {
        title: "Đã in",
        key: "isPrinted",
        dataIndex: "isPrinted",
        width: 100,
        filters: PRINTED_FILTER_OPTIONS,
        filterMultiple: false,
        filteredValue: columnFilters.printStatus ? [columnFilters.printStatus] : null,
        render: (isPrinted: boolean) => (
          <div className="flex items-center justify-center">
            {isPrinted ? (
              <Check className="size-4 text-green-500" aria-label="Đã in" />
            ) : (
              <X className="size-4 text-red-500" aria-label="Chưa in" />
            )}
          </div>
        ),
        align: "center",
        fixed: "right"
      },
      ...(canView || canPrint
        ? [
            {
              title: "",
              key: "operation",
              width: 50,
              render: (_: unknown, row: PrintOnlineOrderRow) => {
                const items = [
                  ...(canView
                    ? [
                        {
                          key: "view",
                          icon: <Eye size={16} />,
                          label: "Xem chi tiết",
                          onClick: () => setSelectedOrderId(row.orderId)
                        }
                      ]
                    : []),
                  ...(canPrint
                    ? [
                        {
                          key: "print",
                          icon: row.isPrinted ? <RotateCcw size={16} /> : <Printer size={16} />,
                          label: row.isPrinted ? "Cho phép in lại vé" : "In vé",
                          onClick: () => (row.isPrinted ? onUnmarkPrinted(row) : void onPrint(row))
                        }
                      ]
                    : [])
                ];

                return (
                  <Dropdown menu={{ items }} arrow trigger={["click"]}>
                    <MoreOutlined aria-label="Thao tác" />
                  </Dropdown>
                );
              },
              align: "center" as const,
              fixed: "right" as const
            }
          ]
        : [])
    ];
  }, [
    canPrint,
    canView,
    columnFilters,
    filmOptions,
    onPrint,
    onUnmarkPrinted,
    current,
    pageSize,
    roomOptions,
    sorter
  ]);

  const handleTableChange: TableProps<PrintOnlineOrderRow>["onChange"] = (
    nextPagination,
    filters,
    tableSorter,
    { action }
  ) => {
    if (action === "paginate") {
      setCurrent(nextPagination.current ?? 1);
      setPageSize(nextPagination.pageSize ?? DEFAULT_PAGE_SIZE);
      return;
    }

    setColumnFilters({
      filmIds: (filters.filmName as number[] | null) ?? [],
      roomIds: (filters.roomName as number[] | null) ?? [],
      printStatus: (filters.isPrinted as PrintOnlineStatus[] | null)?.[0]
    });
    const activeSorter = Array.isArray(tableSorter) ? tableSorter[0] : tableSorter;
    setSorter(
      activeSorter?.order && activeSorter.columnKey
        ? { field: activeSorter.columnKey as PrintOnlineSortField, order: activeSorter.order }
        : null
    );
    setCurrent(1);
  };

  const onSearchChange = (value: string) => {
    setSearchInput(value);
    setCurrent(1);
  };

  const onDateChange = (values: ValuesProps) => {
    setFilterValues(values);
    setColumnFilters(EMPTY_COLUMN_FILTERS);
    setCurrent(1);
  };

  const summary = data?.summary;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          <>
            <Input
              allowClear
              aria-label="Tìm kiếm đơn"
              className="w-72!"
              prefix={<SearchOutlined className="text-gray-400" />}
              placeholder="Mã đặt vé, mã thanh toán, SĐT, tên khách"
              value={searchInput}
              onChange={(event) => onSearchChange(event.target.value)}
            />
            <Filter
              onSearch={onDateChange}
              filterValues={filterValues}
              setCurrent={() => undefined}
            />
            <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
          </>
        }
      />

      <AutoHeightTable<PrintOnlineOrderRow>
        rowKey="orderId"
        dataSource={data?.data ?? []}
        columns={columns}
        onChange={handleTableChange}
        bordered
        size="small"
        scroll={{ x: 1900 }}
        loading={isLoading || isFetching}
        pagination={{
          current: current,
          pageSize: pageSize,
          total: data?.total ?? 0,
          size: "middle",
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          showSizeChanger: true,
          showTotal: (total) =>
            summary
              ? `${formatNumber(total)} đơn · Cả ngày: ${formatNumber(summary.printedOrders)}/${formatNumber(summary.totalOrders)} đơn đã in, ${formatNumber(summary.totalTickets)} vé`
              : `Tổng ${formatNumber(total)} bản ghi`
        }}
      />

      {selectedOrderId !== null && (
        <OrderDetailDialog
          open
          onOpenChange={(open) => {
            if (!open) setSelectedOrderId(null);
          }}
          selectedOrderId={selectedOrderId}
        />
      )}
    </div>
  );
};

export default PrintOnlineTicketsPage;
