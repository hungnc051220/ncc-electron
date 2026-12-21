import { ordersApi } from "@renderer/api/orders.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invoicesKeys } from "./keys";

/** Đưa hóa đơn khách lẻ của một đơn vào lại hàng đợi (cùng API với nút "Xuất vé điện tử" ở chi tiết đơn). */
export const useReissueWalkInInvoice = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (orderId: number) => ordersApi.exportETicket({ orderId }),

    // Cả khi lỗi: đơn có thể vừa được xuất hoặc đang chờ trong hàng đợi.
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: invoicesKeys.all
      });
    }
  });
};
