import { pricingVersionsApi } from "@renderer/api/pricingVersions.api";
import { TicketPriceDto, ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/** Thêm giá vào bảng giá đang chọn: `versionId` rỗng = Bảng giá hiện hành (bảng gốc). */
export const useCreateTicketPrice = (versionId?: number | null) => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: TicketPriceDto) =>
      versionId ? pricingVersionsApi.createPrice(versionId, dto) : ticketPricesApi.create(dto),

    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.all });
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.pricingVersions });
    }
  });
};
