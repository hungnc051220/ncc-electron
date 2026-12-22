import { PlanScreeningUpdateDto, planScreeningsApi } from "@renderer/api/planScreenings.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidatePlanScreeningsQueries } from "./invalidatePlanScreeningsQueries";

export const useUpdatePlanScreening = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: number; dto: PlanScreeningUpdateDto }) =>
      planScreeningsApi.update(id, dto),

    // Không chờ tải lại danh sách: thao tác xong là xong, popup đóng ngay (xem invalidatePlanScreeningsQueries).
    onSuccess: () => {
      void invalidatePlanScreeningsQueries(queryClient);
    }
  });
};
