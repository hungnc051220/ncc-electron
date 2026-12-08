import { festivalsApi } from "@renderer/api/festivals.api";
import { getApiErrorCode, getApiErrorStatus } from "@renderer/lib/apiError";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { festivalKeys } from "./keys";

/**
 * Liên hoan phim đã bị xóa (404) hoặc vừa được người khác lưu (409 `FESTIVAL_CHANGED`): tải lại để UI không giữ
 * `version` cũ. 409 `FESTIVAL_VISIBILITY_IMPACT` chỉ cần xác nhận rồi gửi lại, không cần tải lại.
 */
const shouldReload = (error: unknown) =>
  getApiErrorStatus(error) === 404 || getApiErrorCode(error) === "FESTIVAL_CHANGED";

const useInvalidateFestivals = () => {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: festivalKeys.all });

  return {
    onSuccess: invalidate,
    onError: (error: unknown) => {
      if (shouldReload(error)) void invalidate();
    }
  };
};

export const useCreateFestival = () => {
  const handlers = useInvalidateFestivals();
  return useMutation({ mutationFn: festivalsApi.create, ...handlers });
};

export const useUpdateFestival = () => {
  const handlers = useInvalidateFestivals();
  return useMutation({ mutationFn: festivalsApi.update, ...handlers });
};

export const usePublishFestival = () => {
  const handlers = useInvalidateFestivals();
  return useMutation({ mutationFn: festivalsApi.publish, ...handlers });
};

export const useDeleteFestival = () => {
  const handlers = useInvalidateFestivals();
  return useMutation({ mutationFn: festivalsApi.delete, ...handlers });
};

/**
 * Saves the event order. Success invalidates every festival query (list order + versions changed); a 409
 * `FESTIVAL_ORDER_CHANGED` is left to the modal, which keeps the local order until the user reloads.
 */
export const useUpdateFestivalDisplayOrder = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: festivalsApi.updateDisplayOrder,
    onSuccess: () => queryClient.invalidateQueries({ queryKey: festivalKeys.all })
  });
};
