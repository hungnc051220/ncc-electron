import { ordersApi, type PrintOnlineOrdersQuery } from "@renderer/api/orders.api";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { ordersKeys } from "./keys";

export const usePrintOnlineOrders = (params: PrintOnlineOrdersQuery) =>
  useQuery({
    queryKey: ordersKeys.printOnline(params),
    queryFn: () => ordersApi.getPrintOnline(params),
    placeholderData: keepPreviousData,
    // Đơn online thanh toán liên tục: không dùng staleTime mặc định 60s, mỗi lần mở trang/đổi bộ lọc đều tải mới.
    staleTime: 0
  });
