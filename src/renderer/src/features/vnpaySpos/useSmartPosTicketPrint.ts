import { ordersApi } from "@renderer/api/orders.api";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useUserDetail } from "@renderer/hooks/users/useUserDetail";
import { buildTicketsFromOrder } from "@renderer/lib/utils";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { getPrintErrorMessage } from "@renderer/lib/print";
import { useAuthStore } from "@renderer/store/auth.store";
import { usePrinterStore } from "@renderer/store/printer.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef } from "react";
import {
  addSmartPosPrintPending,
  getDefaultSmartPosStorage,
  removeSmartPosPrintPending
} from "./smartPosPaymentStorage";

/**
 * In vé cho đơn SmartPOS đã thanh toán khi thu ngân KHÔNG ở màn bán vé của đơn đó (thông báo "In vé",
 * vé chưa in sau khi khởi động lại). Cùng các bước với `handlePrint` của màn bán vé: đọc chi tiết đơn, in,
 * ghi nhận đã in. Trả `true` khi backend đã ghi nhận in. Một lần in mỗi đơn tại một thời điểm.
 */
export const useSmartPosTicketPrint = () => {
  const { message } = useAntdApp();
  const queryClient = useQueryClient();
  const userId = useAuthStore((state) => state.userId);
  const { data: user } = useUserDetail(userId!);
  const posName = useSettingPosStore((state) => state.posName);
  const posShortName = useSettingPosStore((state) => state.posShortName);
  const selectedPrinter = usePrinterStore((state) => state.selectedPrinter);
  const printingRef = useRef(new Set<number>());

  return useCallback(
    async (orderId: number) => {
      if (printingRef.current.has(orderId)) return false;
      printingRef.current.add(orderId);
      const storage = getDefaultSmartPosStorage();
      const key = `vnpay-spos-print-${orderId}`;
      addSmartPosPrintPending(storage, orderId);
      try {
        message.open({ type: "loading", key, content: "Đang in vé...", duration: 0 });
        let tickets;
        try {
          const orderDetail = await queryClient.fetchQuery({
            queryKey: ordersKeys.getDetail(orderId),
            queryFn: () => ordersApi.getDetail(orderId),
            staleTime: 0
          });
          tickets = await buildTicketsFromOrder(orderDetail, user?.fullname, posName);
          await window.api?.printTickets(tickets, selectedPrinter);
        } catch (error) {
          message.error({ key, content: getPrintErrorMessage(error), duration: 4 });
          return false;
        }
        try {
          await ordersApi.markPrinted({ orderId, posShortName });
        } catch (error) {
          message.error({
            key,
            content: getApiErrorMessage(error, "Cập nhật trạng thái in vé thất bại"),
            duration: 4
          });
          return false;
        }
        removeSmartPosPrintPending(storage, orderId);
        message.open({ type: "success", key, content: "In vé thành công", duration: 2 });
        void queryClient.invalidateQueries({ queryKey: ordersKeys.getDetail(orderId) });
        return true;
      } finally {
        printingRef.current.delete(orderId);
      }
    },
    [message, posName, posShortName, queryClient, selectedPrinter, user?.fullname]
  );
};
