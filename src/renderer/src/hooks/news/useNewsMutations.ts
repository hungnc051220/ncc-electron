import { newsApi } from "@renderer/api/news.api";
import { getApiErrorCode, getApiErrorStatus } from "@renderer/lib/apiError";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { newsKeys } from "./keys";

/** Bài đã bị xóa (404) hoặc vừa được người khác lưu (409 `NEWS_CHANGED`): tải lại danh sách. */
const shouldReload = (error: unknown) =>
  getApiErrorStatus(error) === 404 || getApiErrorCode(error) === "NEWS_CHANGED";

const useInvalidateNews = () => {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: newsKeys.all });
  return {
    onSuccess: invalidate,
    onError: (error: unknown) => {
      if (shouldReload(error)) void queryClient.invalidateQueries({ queryKey: ["news", "page"] });
    }
  };
};

export const useCreateNews = () => {
  const handlers = useInvalidateNews();
  return useMutation({ mutationFn: newsApi.create, ...handlers });
};

export const useUpdateNews = () => {
  const handlers = useInvalidateNews();
  return useMutation({ mutationFn: newsApi.update, ...handlers });
};

export const usePublishNews = () => {
  const handlers = useInvalidateNews();
  return useMutation({ mutationFn: newsApi.publish, ...handlers });
};

/** Tải ảnh lên (không ghi gì vào bài cho tới khi bấm Lưu). */
export const useUploadNewsImage = () =>
  useMutation({ mutationFn: (file: File) => newsApi.uploadImage(file) });

/** Lưu nội dung Giá vé: xong (hoặc 409 vì người khác vừa lưu) thì đọc lại. */
export const useUpdateTicketPriceContent = () => {
  const queryClient = useQueryClient();
  const reload = () => queryClient.invalidateQueries({ queryKey: newsKeys.ticketPrice() });
  return useMutation({
    mutationFn: newsApi.updateTicketPriceContent,
    onSuccess: reload,
    onError: (error: unknown) => {
      if (shouldReload(error)) void reload();
    }
  });
};
