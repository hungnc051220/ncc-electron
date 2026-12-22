import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invalidatePlanScreeningsQueries } from "./invalidatePlanScreeningsQueries";

export const useCreatePlanScreening = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: planScreeningsApi.create,

    // Không chờ tải lại danh sách: thao tác xong là xong, popup đóng ngay (xem invalidatePlanScreeningsQueries).
    onSuccess: () => {
      void invalidatePlanScreeningsQueries(queryClient);
    }
  });
};
