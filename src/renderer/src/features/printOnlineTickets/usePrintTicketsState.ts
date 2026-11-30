import type {
  PrintOnlineOrderRow,
  PrintOnlineOrdersQuery,
  PrintOnlineSortField,
  PrintOnlineStatus,
  PrintOrderChannel
} from "@renderer/api/orders.api";
import { usePrintOnlineOrders } from "@renderer/hooks/orders/usePrintOnlineOrders";
import { useDebounce } from "@renderer/hooks/useDebounce";
import type { TableProps } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useMemo, useState } from "react";

export interface ValuesProps {
  projectDate: Dayjs;
}

export const getDefaultFilterValues = (): ValuesProps => ({
  projectDate: dayjs()
});

export const DEFAULT_PAGE_SIZE = 20;

export type ColumnFilters = {
  filmIds: number[];
  roomIds: number[];
  printStatus?: PrintOnlineStatus;
};
export type Sorter = { field: PrintOnlineSortField; order: "ascend" | "descend" } | null;

const EMPTY_COLUMN_FILTERS: ColumnFilters = { filmIds: [], roomIds: [] };

/**
 * State của một tab Danh sách in vé: từ khóa, bộ lọc ngày, bộ lọc/sắp xếp cột, phân trang và dữ liệu.
 * - online: theo ngày chiếu, tải sẵn.
 * - offline: không tải sẵn, chỉ tìm khi có từ khóa và tìm trên mọi ngày chiếu.
 */
export const usePrintTicketsState = (channel: PrintOrderChannel) => {
  const isOffline = channel === "offline";

  const [filterValues, setFilterValues] = useState<ValuesProps>(() => getDefaultFilterValues());
  const [searchInput, setSearchInput] = useState("");
  const keyword = useDebounce(searchInput.trim(), 300);
  const [columnFilters, setColumnFilters] = useState<ColumnFilters>(EMPTY_COLUMN_FILTERS);
  const [sorter, setSorter] = useState<Sorter>(null);
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const params = useMemo<PrintOnlineOrdersQuery>(
    () => ({
      channel,
      projectDate: isOffline ? undefined : filterValues.projectDate.format("YYYY-MM-DD"),
      keyword: keyword || undefined,
      filmIds: columnFilters.filmIds,
      roomIds: columnFilters.roomIds,
      printStatus: columnFilters.printStatus,
      sortField: sorter?.field,
      sortOrder: sorter ? (sorter.order === "ascend" ? "asc" : "desc") : undefined,
      current,
      pageSize
    }),
    [channel, columnFilters, filterValues, isOffline, keyword, current, pageSize, sorter]
  );

  const enabled = !isOffline || keyword.length > 0;
  const query = usePrintOnlineOrders(params, enabled);
  const data = enabled ? query.data : undefined;

  const onSearchChange = (value: string) => {
    setSearchInput(value);
    setCurrent(1);
    // Mỗi lần tìm offline là một tập kết quả mới, bộ lọc cột của lần trước không còn ý nghĩa.
    if (isOffline) setColumnFilters(EMPTY_COLUMN_FILTERS);
  };

  const onFilterChange = (values: ValuesProps) => {
    setFilterValues(values);
    setColumnFilters(EMPTY_COLUMN_FILTERS);
    setCurrent(1);
  };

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

  return {
    channel,
    isOffline,
    enabled,
    keyword,
    searchInput,
    onSearchChange,
    filterValues,
    onFilterChange,
    columnFilters,
    sorter,
    current,
    pageSize,
    handleTableChange,
    data,
    isLoading: enabled && query.isLoading,
    isFetching: enabled && query.isFetching,
    refetch: () => (enabled ? query.refetch() : undefined)
  };
};

export type PrintTicketsState = ReturnType<typeof usePrintTicketsState>;
