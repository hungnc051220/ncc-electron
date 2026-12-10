import { partnersApi } from "@renderer/api/partners.api";
import type {
  PartnerActivityQuery,
  PartnerListQuery,
  PartnerTransactionQuery
} from "@shared/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { partnerKeys } from "./keys";

/** Một trang đại lý theo bộ lọc phía server. */
export const usePartnerPage = (query: PartnerListQuery, enabled = true) =>
  useQuery({
    queryKey: partnerKeys.page(query),
    queryFn: () => partnersApi.getPage(query),
    placeholderData: keepPreviousData,
    enabled
  });

/** Môi trường + hướng dẫn kết nối của máy chủ đang dùng. */
export const usePartnerConnectionInfo = (enabled = true) =>
  useQuery({
    queryKey: partnerKeys.connectionInfo(),
    queryFn: partnersApi.getConnectionInfo,
    enabled
  });

/** Chi tiết luôn đọc mới (`version` dùng cho khóa lạc quan khi sửa, đổi trạng thái, sửa bảo mật, khoá). */
export const usePartnerDetail = (id: number | null, enabled = true) =>
  useQuery({
    queryKey: partnerKeys.detail(id ?? 0),
    queryFn: () => partnersApi.getById(id!),
    enabled: enabled && !!id,
    staleTime: 0
  });

/** API Key của đại lý (metadata, không có Secret Key). */
export const usePartnerCredentials = (id: number, enabled = true) =>
  useQuery({
    queryKey: partnerKeys.credentials(id),
    queryFn: () => partnersApi.getCredentials(id),
    enabled: enabled && id > 0,
    staleTime: 0
  });

export const usePartnerTransactions = (
  id: number,
  query: PartnerTransactionQuery,
  enabled = true
) =>
  useQuery({
    queryKey: partnerKeys.transactions(id, query),
    queryFn: () => partnersApi.getTransactions({ id, query }),
    placeholderData: keepPreviousData,
    enabled: enabled && id > 0
  });

export const usePartnerActivity = (id: number, query: PartnerActivityQuery, enabled = true) =>
  useQuery({
    queryKey: partnerKeys.activity(id, query),
    queryFn: () => partnersApi.getActivity({ id, query }),
    placeholderData: keepPreviousData,
    enabled: enabled && id > 0
  });
