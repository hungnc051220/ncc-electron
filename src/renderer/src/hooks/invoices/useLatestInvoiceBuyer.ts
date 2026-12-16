import { invoicesApi } from "@renderer/api/invoice.api";
import { useQuery } from "@tanstack/react-query";
import { invoicesKeys } from "./keys";

/** Khách lẻ không có `customerId` (hoặc 0): không gọi, form để trống. */
export const useLatestInvoiceBuyer = (customerId?: number | null) =>
  useQuery({
    queryKey: invoicesKeys.latestBuyer(customerId ?? 0),
    queryFn: () => invoicesApi.getLatestBuyer(customerId!),
    enabled: !!customerId,
    staleTime: 0
  });
