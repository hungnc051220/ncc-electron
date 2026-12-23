import { reportsApi } from "@renderer/api/reportsApi";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { saveExcelFile } from "@renderer/lib/saveFile";
import type { PaymentMethodRevenueReportItem } from "@shared/types";
import { useCallback } from "react";
import { buildPaymentMethodOrdersWorkbook } from "./exportPaymentMethodOrdersExcel";

type ExportParams = {
  item: PaymentMethodRevenueReportItem;
  fromDate: string;
  toDate: string;
};

/** "Xuất Excel" của một dòng "Danh sách vé bán": danh sách đơn của cổng thanh toán đó trong khoảng ngày đang xem. */
export const useExportPaymentMethodOrders = () => {
  const { message } = useAntdApp();

  return useCallback(
    async ({ item, fromDate, toDate }: ExportParams) => {
      const messageKey = "export-payment-method-orders";
      const sourceName = item.sourceName ?? "";
      const isOnline = !!item.isOnline;
      message.open({
        key: messageKey,
        type: "loading",
        content: "Đang xuất file excel...",
        duration: 0
      });

      try {
        const response = await reportsApi.getPaymentMethodRevenueOrders({
          fromDate,
          toDate,
          sourceName,
          isOnline,
          ...(item.paymentMethodSystemNames?.length
            ? { paymentMethodSystemNames: item.paymentMethodSystemNames }
            : {})
        });
        const { workbook, fileName } = buildPaymentMethodOrdersWorkbook(response.data, {
          sourceName,
          isOnline,
          fromDate,
          toDate
        });
        const buffer = await workbook.xlsx.writeBuffer();
        const result = await saveExcelFile(new Uint8Array(buffer), fileName);

        message.open(
          result.canceled
            ? { key: messageKey, type: "warning", content: "Bạn đã hủy lưu file excel" }
            : { key: messageKey, type: "success", content: "Xuất file excel thành công" }
        );
      } catch (error) {
        message.open({
          key: messageKey,
          type: "error",
          content: getApiErrorMessage(error, "Xuất excel thất bại")
        });
      }
    },
    [message]
  );
};
