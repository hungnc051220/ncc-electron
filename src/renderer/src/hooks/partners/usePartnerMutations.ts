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
 * Mọi thao tác ghi làm mới toàn bộ key `["partners", ...]` (danh sách, chi tiết, credential, lịch sử). 404/409
 * (đại lý/credential đã đổi hoặc bị xóa, xung đột phiên bản, đủ giới hạn credential) cũng làm mới để UI không giữ
 * dữ liệu cũ.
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

/** Nhận credential vừa cấp/thay kèm `clientSecret` (chỉ để mở modal hiển thị một lần). */
export type PartnerSecretSink = (issued: IssuedPartnerCredential) => void;

/**
 * Cấp credential. `clientSecret` đi thẳng từ phản hồi vào `onIssued` (state của modal hiển thị một lần) và KHÔNG
 * nằm trong kết quả mutation: MutationCache / devtools của React Query chỉ giữ metadata credential.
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

/** Thay credential (secret mới, bản cũ còn dùng `graceHours` giờ): secret xử lý như `useIssuePartnerCredential`. */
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

/** Dừng khẩn cấp: thu hồi mọi credential còn hiệu lực của đại lý. */
export const useRevokeAllPartnerCredentials = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.revokeAllCredentials, ...handlers });
};

export const useUpdatePartnerAllowedIps = () => {
  const handlers = useInvalidatePartners();
  return useMutation({ mutationFn: partnersApi.updateAllowedIps, ...handlers });
};
