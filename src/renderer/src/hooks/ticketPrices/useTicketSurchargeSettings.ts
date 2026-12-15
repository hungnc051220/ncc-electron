import { ticketSurchargeSettingsApi } from "@renderer/api/ticketSurchargeSettings.api";
import type { UpdateTicketSurchargeConfigDto } from "@shared/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/** Cấu hình phụ thu vé hiện hành. Không retry: 503 `TICKET_SURCHARGE_CONFIG_UNAVAILABLE` cần hiện ngay. */
export const useTicketSurchargeSettings = (enabled = true) =>
  useQuery({
    queryKey: ticketPricesKeys.surchargeConfig,
    queryFn: () => ticketSurchargeSettingsApi.get(),
    enabled,
    retry: false
  });

/** Lưu cấu hình; giá tra cho suất chiếu (plan-pricing) đang mở được tải lại vì đã đổi theo cấu hình mới. */
export const useUpdateTicketSurchargeSettings = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (dto: UpdateTicketSurchargeConfigDto) => ticketSurchargeSettingsApi.update(dto),
    onSuccess: (saved) => {
      queryClient.setQueryData(ticketPricesKeys.surchargeConfig, saved);
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.allByPlan });
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: ticketPricesKeys.surchargeConfig });
    }
  });
};
