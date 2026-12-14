import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { useQuery } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/** Toàn bộ cấu hình giá vé thường (tải hết các trang), để nhóm thành ma trận ở frontend. */
export const useAllTicketPrices = () =>
  useQuery({
    queryKey: ticketPricesKeys.allPages,
    queryFn: ticketPricesApi.getAllPages
  });
