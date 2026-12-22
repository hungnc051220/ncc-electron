import { customersApi } from "@renderer/api/customers.api";
import type {
  CustomerDuplicateQuery,
  CustomerHistoryItems,
  CustomerHistoryKind,
  CustomerListQuery,
  CustomerPage,
  CustomerPageQuery,
  DeletedCustomerQuery,
  MemberCustomer,
  MemberCustomerListItem,
  U22RequestQuery
} from "@shared/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { customerKeys } from "./keys";

/** Yêu cầu U22 mới đến từ website/app: làm mới mỗi phút. */
export const U22_REFETCH_MS = 60_000;
/** Backend gửi khách hàng sang CRM vài giây một lần: chờ kết quả rồi thôi, không hỏi mãi. */
export const SYNC_WAIT_REFETCH_MS = 3_000;
const SYNC_WAIT_MAX_MS = 60_000;

/** Khách vừa lưu hoặc vừa bấm "Đồng bộ lại", đang chờ gửi sang CRM. */
export const isWaitingForSync = ({ sync }: Pick<MemberCustomerListItem, "sync">) =>
  sync.status === "WAITING";

/** Nhịp đọc lại cho `refetchInterval`. Mỗi nhóm khách đang chờ có một hạn chờ riêng, hết hạn thì thôi. */
const createSyncWait = () => {
  let waiting = "";
  let deadline = 0;
  return (customers: Pick<MemberCustomerListItem, "id" | "sync">[] = []) => {
    const current = customers
      .filter(isWaitingForSync)
      .map(({ id }) => id)
      .join();
    if (current !== waiting) {
      waiting = current;
      deadline = Date.now() + SYNC_WAIT_MAX_MS;
    }
    return waiting && Date.now() < deadline ? SYNC_WAIT_REFETCH_MS : false;
  };
};

export const useCustomerPage = (query: CustomerListQuery, enabled = true) => {
  const [syncWait] = useState(createSyncWait);
  return useQuery({
    queryKey: customerKeys.page(query),
    queryFn: () => customersApi.getPage(query),
    placeholderData: keepPreviousData,
    refetchInterval: ({ state }) => syncWait(state.data?.data),
    enabled
  });
};

/** Số yêu cầu U22 đang chờ (menu) và số khách hàng cần xử lý đồng bộ. */
export const useCustomerSummary = (enabled = true) =>
  useQuery({
    queryKey: customerKeys.summary(),
    queryFn: customersApi.getSummary,
    refetchInterval: U22_REFETCH_MS,
    enabled
  });

export const useU22Requests = (query: U22RequestQuery, enabled = true) =>
  useQuery({
    queryKey: customerKeys.u22Requests(query),
    queryFn: () => customersApi.getU22Requests(query),
    placeholderData: keepPreviousData,
    refetchInterval: U22_REFETCH_MS,
    enabled
  });

export const useCustomerDuplicates = (query: CustomerDuplicateQuery, enabled = true) =>
  useQuery({
    queryKey: customerKeys.duplicates(query),
    queryFn: () => customersApi.getDuplicates(query),
    enabled: enabled && !!(query.phone || query.email || query.idCard),
    staleTime: 0
  });

/** Chi tiết luôn đọc mới: `revision` dùng khi lưu và duyệt U22. */
export const useCustomerDetail = (id: number | null, enabled = true) => {
  const [syncWait] = useState(createSyncWait);
  return useQuery({
    queryKey: customerKeys.detail(id ?? 0),
    queryFn: () => customersApi.getById(id!),
    enabled: enabled && !!id,
    staleTime: 0,
    refetchInterval: ({ state }) => syncWait(state.data && [state.data])
  });
};

/** "Khách hàng đã xóa": giữ trang cũ trong lúc đọc trang mới. */
export const useDeletedCustomers = (query: DeletedCustomerQuery, enabled = true) =>
  useQuery({
    queryKey: customerKeys.deleted(query),
    queryFn: () => customersApi.getDeleted(query),
    enabled,
    placeholderData: keepPreviousData
  });

/** Kiểm tra trùng thông tin trước khi khôi phục: đọc mới mỗi lần mở hộp thoại. */
export const useCustomerRestoreCheck = (id: number) =>
  useQuery({
    queryKey: customerKeys.restoreCheck(id),
    queryFn: () => customersApi.getRestoreCheck(id),
    staleTime: 0,
    gcTime: 0,
    retry: false
  });

/** Kiểm tra trước khi xóa: đọc mới mỗi lần mở hộp thoại (đơn, điểm, voucher thay đổi liên tục), không giữ lại. */
export const useCustomerDeleteCheck = (id: number) =>
  useQuery({
    queryKey: customerKeys.deleteCheck(id),
    queryFn: () => customersApi.getDeleteCheck(id),
    staleTime: 0,
    gcTime: 0,
    retry: false
  });

/** Đổi khi khách được gửi sang CRM xong: hạng và lịch sử trên CRM có thể đã khác. */
export const syncMarkOf = ({ sync }: Pick<MemberCustomer, "sync">) =>
  `${sync.status}:${sync.lastSyncedAt ?? ""}`;

/** Hạng, điểm, chi tiêu đọc thẳng từ CRM. */
export const useCustomerLoyalty = (customer: MemberCustomer) =>
  useQuery({
    queryKey: customerKeys.loyalty(customer.id, syncMarkOf(customer)),
    queryFn: () => customersApi.getLoyalty(customer.id),
    placeholderData: keepPreviousData
  });

type HistoryReader<K extends CustomerHistoryKind> = (params: {
  id: number;
  query: CustomerPageQuery;
}) => Promise<CustomerPage<CustomerHistoryItems[K]>>;

const HISTORY_READERS: { [K in CustomerHistoryKind]: HistoryReader<K> } = {
  tierHistory: customersApi.getTierHistory,
  points: customersApi.getPoints,
  orders: customersApi.getOrders,
  vouchers: customersApi.getVouchers,
  syncLogs: customersApi.getSyncLogs
};

/** Một trang lịch sử trong chi tiết khách hàng. */
export const useCustomerHistory = <K extends CustomerHistoryKind>(
  kind: K,
  id: number,
  query: CustomerPageQuery,
  syncMark?: string
) =>
  useQuery({
    queryKey: customerKeys.history(kind, id, query, syncMark),
    queryFn: () => HISTORY_READERS[kind]({ id, query }),
    placeholderData: keepPreviousData
  });
