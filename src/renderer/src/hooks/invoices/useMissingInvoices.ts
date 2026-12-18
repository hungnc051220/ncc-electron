import { invoicesApi, type MissingInvoicesQuery } from "@renderer/api/invoice.api";
import { useQuery } from "@tanstack/react-query";
import { invoicesKeys } from "./keys";
import { PENDING_INVOICES_REFETCH_MS } from "./usePendingInvoices";

export const useMissingInvoices = (params: MissingInvoicesQuery = {}) =>
  useQuery({
    queryKey: invoicesKeys.missing(params),
    queryFn: () => invoicesApi.getMissing(params),
    refetchInterval: PENDING_INVOICES_REFETCH_MS
  });
