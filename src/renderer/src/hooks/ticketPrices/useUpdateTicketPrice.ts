import { pricingVersionsApi } from "@renderer/api/pricingVersions.api";
import { TicketPriceDto, ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/** Sửa giá của bảng giá đang chọn: `versionId` rỗng = Bảng giá hiện hành (bảng gốc). */
export const useUpdateTicketPrice = (versionId?: number | null) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: number; dto: TicketPriceDto }) =>
      versionId
        ? pricingVersionsApi.updatePrice(versionId, id, dto)
        : ticketPricesApi.update(id, dto),

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.all });
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.pricingVersions });
    }
  });
};
