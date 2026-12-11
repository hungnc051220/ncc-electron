import { partnersApi } from "@renderer/api/partners.api";
import { getApiErrorStatus } from "@renderer/lib/apiError";
import type {
  IssuedPartnerCredential,
  IssuePartnerCredentialDto,
  RotatePartnerCredentialDto
} from "@shared/types";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { partnerKeys } from "./keys";

/**
 * Mọi thao tác ghi làm mới toàn bộ key `["partners", ...]` (danh sách, chi tiết, API Key, lịch sử). 404/409
 * (đại lý / API Key đã đổi hoặc bị xóa, xung đột phiên bản, đã khoá / đã mở khoá, đủ giới hạn API Key) cũng làm mới
 * để UI không giữ dữ liệu cũ.
 */
const useInvalidatePartners = () => {
  const queryClient = useQueryClient();
  const invalidate = () => queryClient.invalidateQueries({ queryKey: partnerKeys.all });

  return {
    onSuccess: invalidate,
    onError: (error: unknown) => {
      const status = getApiErrorStatus(error);
      if (status === 404 || status === 409) void invalidate();
    }
  };
};

export const useCreatePartner = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.create, ...handlers });
};

export const useUpdatePartner = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.update, ...handlers });
};

export const useChangePartnerStatus = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.changeStatus, ...handlers });
};

/** Nhận API Key vừa cấp/thay kèm `secretKey` (chỉ để mở modal hiển thị một lần). */
export type PartnerSecretSink = (issued: IssuedPartnerCredential) => void;

/**
 * Cấp API Key. `secretKey` đi thẳng từ phản hồi vào `onIssued` (state của modal hiển thị một lần) và KHÔNG nằm
 * trong kết quả mutation: MutationCache / devtools của React Query chỉ giữ metadata API Key.
 */
export const useIssuePartnerCredential = (onIssued: PartnerSecretSink) => {
  const handlers = useInvalidatePartners();
  return useMutation({
    mutationFn: async (params: { partnerId: number; dto: IssuePartnerCredentialDto }) => {
      const issued = await partnersApi.issueCredential(params);
      onIssued(issued);
      return issued.credential;
    },
    ...handlers
  });
};

/** Thay API Key (cặp API Key + Secret Key mới, bản cũ còn dùng `graceHours` giờ): xử lý secret như khi cấp. */
export const useRotatePartnerCredential = (onIssued: PartnerSecretSink) => {
  const handlers = useInvalidatePartners();
  return useMutation({
    mutationFn: async (params: {
      partnerId: number;
      credentialId: number;
      dto: RotatePartnerCredentialDto;
    }) => {
      const issued = await partnersApi.rotateCredential(params);
      onIssued(issued);
      return issued.credential;
    },
    ...handlers
  });
};

export const useRevokePartnerCredential = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.revokeCredential, ...handlers });
};

/** IP Whitelist + giới hạn request/phút (quyền `partner_credentials.update`). */
export const useUpdatePartnerSecurity = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.updateSecurity, ...handlers });
};

export const useLockPartnerConnection = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.lockConnection, ...handlers });
};

export const useUnlockPartnerConnection = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.unlockConnection, ...handlers });
};
