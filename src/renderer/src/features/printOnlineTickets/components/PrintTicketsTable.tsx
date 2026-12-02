import { MoreOutlined } from "@ant-design/icons";
import {
  ordersApi,
  type PrintOnlineOrderRow,
  type PrintOnlineSortField,
  type PrintOnlineStatus
} from "@renderer/api/orders.api";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import DateRangeRequiredEmptyState from "@renderer/features/staffRevenueReport/components/DateRangeRequiredEmptyState";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { useMarkPrintedOrder } from "@renderer/hooks/orders/useMarkPrintedOrder";
import { useUnmarkPrintedOrder } from "@renderer/hooks/orders/useUnmarkPrintedOrder";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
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
import { Dropdown, Table } from "antd";
import dayjs from "dayjs";
import { Check, Eye, Printer, RotateCcw, X } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import OrderDetailDialog from "../../orderHistory/components/OrderDetailDialog";
import type { PrintTicketsState } from "../usePrintTicketsState";

const PAGE_SIZE_OPTIONS = [20, 50, 100];

const PRINTED_FILTER_OPTIONS: { text: string; value: PrintOnlineStatus }[] = [
  { text: "Đã in", value: "printed" },
  { text: "Chưa in", value: "unprinted" }
];

interface PrintTicketsTableProps {
  state: PrintTicketsState;
}

const PrintTicketsTable = ({ state }: PrintTicketsTableProps) => {
  const {
    isOffline,
    keyword,
    columnFilters,
    sorter,
    current,
    pageSize,
    handleTableChange,
    data,
    isLoading,
    isFetching
  } = state;
  const { message } = useAntdApp();
  const queryClient = useQueryClient();
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);

  const selectedPrinter = usePrinterStore((s) => s.selectedPrinter);
  const { posShortName } = useSettingPosStore();
  const userId = useAuthStore((s) => s.userId);
  const { data: user } = useUserDetail(userId!);
  const staffName = user?.fullname;
  const { can } = usePermission();
  const canView = can("print_online_tickets", "view");
  const canPrint = can("print_online_tickets", "print");

  const { mutate: markPrinted } = useMarkPrintedOrder();
  const { mutate: unmarkPrinted } = useUnmarkPrintedOrder();

  const onPrint = useCallback(
    async (row: PrintOnlineOrderRow) => {
      const messageKey = `print-ticket-${row.orderId}`;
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
        // Đủ hiển thị ~5 ghế (vd "A10, A11, A12, A13, A14") trước khi cắt "..."
        width: 220,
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

  // Tab offline không hiện sẵn danh sách: chưa gõ từ khóa thì chỉ hướng dẫn tìm kiếm.
  if (isOffline && !keyword) {
    return (
      <DateRangeRequiredEmptyState description="Nhập mã đặt vé, mã thanh toán, SĐT hoặc tên khách để tìm đơn offline" />
    );
  }

  const summary = data?.summary;

  const renderShowTotal = (total: number) =>
    isOffline ? (
      <span className="text-gray-600 dark:text-gray-400">
        Tìm thấy <b className="text-blue-600 dark:text-blue-400">{formatNumber(total)}</b> đơn
      </span>
    ) : (
      `Tổng ${formatNumber(total)} bản ghi`
    );

  // Tab online: dòng Tổng cố định ở đáy bảng (giống Quản lý phân chia doanh thu), gộp liền 1 hàng.
  const renderSummary =
    !isOffline && summary
      ? () => {
          const unprinted = Math.max(summary.totalOrders - summary.printedOrders, 0);
          return (
            <Table.Summary fixed>
              <Table.Summary.Row>
                <Table.Summary.Cell index={0} colSpan={columns?.length ?? 1}>
                  {/* sticky: ô trải hết các cột nên cuộn ngang sẽ kéo theo chữ; giữ nội dung đứng yên ở mép trái */}
                  <span
                    data-testid="print-online-summary"
                    className="sticky left-2 block w-fit text-gray-600 dark:text-gray-400"
                  >
                    <b className="text-gray-900 dark:text-gray-100">Tổng cả ngày:</b>{" "}
                    <b className="text-blue-600 dark:text-blue-400">
                      {formatNumber(summary.totalOrders)}
                    </b>{" "}
                    đơn{" · "}Đã in:{" "}
                    <b className="text-green-600 dark:text-green-400">
                      {formatNumber(summary.printedOrders)}
                    </b>
                    {" · "}Chưa in:{" "}
                    <b className="text-red-500 dark:text-red-400">{formatNumber(unprinted)}</b>
                  </span>
                </Table.Summary.Cell>
              </Table.Summary.Row>
            </Table.Summary>
          );
        }
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col">
      <AutoHeightTable<PrintOnlineOrderRow>
        rowKey="orderId"
        dataSource={data?.data ?? []}
        columns={columns}
        onChange={handleTableChange}
        bordered
        size="small"
        scroll={{ x: 2100 }}
        loading={isLoading || isFetching}
        pagination={{
          current: current,
          pageSize: pageSize,
          total: data?.total ?? 0,
          size: "middle",
          pageSizeOptions: PAGE_SIZE_OPTIONS,
          showSizeChanger: true,
          showTotal: renderShowTotal
        }}
        summary={renderSummary}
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

export default PrintTicketsTable;
