import { revenueSplitConfigApi } from "@renderer/api/revenueSplitConfig.api";
import type { UpdateRevenueSplitConfigDto } from "@shared/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { sharingRatesKeys } from "./keys";

/** Cấu hình giá vé gốc hiện hành + lịch sử. Không retry: lỗi quyền (403) cần hiện ngay. */
export const useRevenueSplitConfig = (enabled = true) =>
  useQuery({
    queryKey: sharingRatesKeys.revenueSplitConfig,
    queryFn: () => revenueSplitConfigApi.get(),
    enabled,
    retry: false
  });

export const useUpdateRevenueSplitConfig = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (dto: UpdateRevenueSplitConfigDto) => revenueSplitConfigApi.update(dto),
    onSuccess: (saved) => {
      queryClient.setQueryData(sharingRatesKeys.revenueSplitConfig, saved);
    },
    onSettled: () => {
      queryClient.invalidateQueries({ queryKey: sharingRatesKeys.revenueSplitConfig });
      // Báo cáo phân chia doanh thu (prefix của reportsKeys.getReportRevenueSharing).
      queryClient.invalidateQueries({ queryKey: ["report-sharing"] });
    }
  });
};
