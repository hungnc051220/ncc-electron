import { customersApi } from "@renderer/api/customers.api";
import { getApiErrorStatus } from "@renderer/lib/apiError";
import type { MemberCustomer } from "@shared/types";
import { useMutation, useQueryClient, type MutationFunction } from "@tanstack/react-query";
import { CARD_LOOKUP_KEY, customerKeys } from "./keys";

/**
 * Mọi thao tác ghi làm mới danh sách, chi tiết, hàng chờ U22, và cả kết quả tra thẻ của màn bán vé để máy này không
 * bán vé theo hồ sơ cũ. 404/409 cũng làm mới: dữ liệu trên màn hình đã cũ.
 */
const useCustomerMutation = <TVariables, TCustomer extends MemberCustomer = MemberCustomer>(
  mutationFn: MutationFunction<TCustomer, TVariables>
) => {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: customerKeys.all });
    void queryClient.invalidateQueries({ queryKey: CARD_LOOKUP_KEY });
  };

  return useMutation({
    mutationFn,
    // Không chờ tải lại: hộp thoại đóng ngay khi máy chủ đã lưu
    onSuccess: (customer) => {
      queryClient.setQueryData(customerKeys.detail(customer.id), customer);
      invalidate();
    },
    onError: (error: unknown) => {
      const status = getApiErrorStatus(error);
      if (status === 404 || status === 409) invalidate();
    }
  });
};

export const useCreateCustomer = () => useCustomerMutation(customersApi.create);
export const useUpdateCustomer = () => useCustomerMutation(customersApi.update);
export const useIssueCustomerCard = () => useCustomerMutation(customersApi.issueCard);
export const useResyncCustomer = () => useCustomerMutation(customersApi.resync);
export const useApproveU22 = () => useCustomerMutation(customersApi.approveU22);
export const useRejectU22 = () => useCustomerMutation(customersApi.rejectU22);
export const useLockCustomer = () => useCustomerMutation(customersApi.lock);
export const useUnlockCustomer = () => useCustomerMutation(customersApi.unlock);
export const useResetCustomerPassword = () => useCustomerMutation(customersApi.resetPassword);
export const useRestoreCustomer = () => useCustomerMutation(customersApi.restore);

/** Khách đã xóa không còn hồ sơ để đọc lại: bỏ bản chi tiết đang giữ, làm mới danh sách và tra thẻ của màn bán vé. */
export const useDeleteCustomer = () => {
  const queryClient = useQueryClient();
  const invalidate = () => {
    void queryClient.invalidateQueries({ queryKey: customerKeys.all });
    void queryClient.invalidateQueries({ queryKey: CARD_LOOKUP_KEY });
  };
  return useMutation({
    mutationFn: customersApi.delete,
    onSuccess: ({ id }) => {
      queryClient.removeQueries({ queryKey: customerKeys.detail(id) });
      invalidate();
    },
    onError: (error: unknown) => {
      const status = getApiErrorStatus(error);
      if (status === 404 || status === 409) invalidate();
    }
  });
};
