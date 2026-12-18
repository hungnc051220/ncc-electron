import { invoicesApi } from "@renderer/api/invoice.api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { invoicesKeys } from "./keys";

export const useIssueInvoice = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: (id: number) => invoicesApi.issue(id),

    // Cả khi lỗi: 409/400 thường nghĩa là yêu cầu vừa đổi trạng thái, cần tải lại danh sách.
    onSettled: () => {
      queryClient.invalidateQueries({
        queryKey: invoicesKeys.all
      });
    }
  });
};
