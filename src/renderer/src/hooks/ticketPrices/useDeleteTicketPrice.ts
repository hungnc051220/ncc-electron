import { pricingVersionsApi } from "@renderer/api/pricingVersions.api";
import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/** Xóa giá của bảng giá đang chọn: `versionId` rỗng = Bảng giá hiện hành (bảng gốc). */
export const useDeleteTicketPrice = (versionId?: number | null) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) =>
      versionId ? pricingVersionsApi.removePrice(versionId, id) : ticketPricesApi.delete(id),

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.all });
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.pricingVersions });
    }
  });
};
