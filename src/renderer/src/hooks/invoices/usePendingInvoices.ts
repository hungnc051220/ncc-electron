import { invoicesApi } from "@renderer/api/invoice.api";
import { useQuery } from "@tanstack/react-query";
import { invoicesKeys } from "./keys";

/** Làm mới mỗi phút: cron xuất hóa đơn chạy mỗi phút, và yêu cầu mới đến từ website/app/kiosk. */
export const PENDING_INVOICES_REFETCH_MS = 60_000;

interface UsePendingInvoicesOptions {
  enabled?: boolean;
}

export const usePendingInvoices = (options?: UsePendingInvoicesOptions) =>
  useQuery({
    queryKey: invoicesKeys.pending,
    queryFn: invoicesApi.getPending,
    refetchInterval: PENDING_INVOICES_REFETCH_MS,
    enabled: options?.enabled
  });
