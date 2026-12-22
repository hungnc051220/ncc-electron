import type {
  CreateMemberCustomerDto,
  CustomerDeleteCheck,
  CustomerDeleted,
  CustomerDuplicate,
  CustomerDuplicateQuery,
  CustomerListQuery,
  CustomerLoyalty,
  CustomerOrderItem,
  CustomerPage,
  CustomerPageQuery,
  CustomerPointItem,
  CustomerRestoreCheck,
  CustomerSummary,
  CustomerSyncLogItem,
  CustomerTierHistoryItem,
  CustomerVoucherItem,
  DeleteMemberCustomerDto,
  DeletedCustomer,
  DeletedCustomerQuery,
  MemberCustomer,
  MemberCustomerListItem,
  MemberCustomerResync,
  ResetCustomerPasswordDto,
  U22Request,
  U22RequestQuery,
  UpdateMemberCustomerDto
} from "@shared/types";
import { api } from "./client";

export const CUSTOMERS_URL = "/api/pos/customers";

/** Bỏ tham số rỗng để backend dùng mặc định. */
const toParams = (query: object) =>
  Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );

const get = async <T>(path: string, query: object = {}): Promise<T> => {
  const res = await api.get<T>(`${CUSTOMERS_URL}${path}`, { params: toParams(query) });
  return res.data;
};

const post = async <T>(path: string, body?: object): Promise<T> => {
  const res = await api.post<T>(`${CUSTOMERS_URL}${path}`, body);
  return res.data;
};

/** Lịch sử theo trang của một khách hàng. */
const getHistory =
  <T>(path: string) =>
  ({ id, query }: { id: number; query: CustomerPageQuery }) =>
    get<CustomerPage<T>>(`/${id}/${path}`, query);

/**
 * API "Quản lý khách hàng" (quyền `customers`, `customer_u22`, `customer_sync`, `customer_lock`, `customer_delete`,
 * `customer_password`; backend kiểm tra lại từng route). Không có API đổi hạng, điểm hay mã thẻ; xóa khách hàng là xóa
 * mềm. `customer.api.ts` là API tra thẻ khi bán vé.
 */
export const customersApi = {
  getPage: (query: CustomerListQuery) => get<CustomerPage<MemberCustomerListItem>>("", query),
  getSummary: () => get<CustomerSummary>("/summary"),
  getDuplicates: (query: CustomerDuplicateQuery) => get<CustomerDuplicate[]>("/duplicates", query),
  getU22Requests: (query: U22RequestQuery) => get<CustomerPage<U22Request>>("/u22-requests", query),
  getById: (id: number) => get<MemberCustomer>(`/${id}`),
  create: (dto: CreateMemberCustomerDto) => post<MemberCustomer>("", dto),
  update: async ({ id, dto }: { id: number; dto: UpdateMemberCustomerDto }) => {
    const res = await api.patch<MemberCustomer>(`${CUSTOMERS_URL}/${id}`, dto);
    return res.data;
  },
  issueCard: (id: number) => post<MemberCustomer>(`/${id}/card`),
  /** Hai chiều: gửi hồ sơ sang CRM rồi đọc lại hạng, điểm từ CRM. */
  resync: (id: number) => post<MemberCustomerResync>(`/${id}/resync`),
  approveU22: ({ id, revision }: { id: number; revision: string }) =>
    post<MemberCustomer>(`/${id}/u22/approve`, { revision, documentsChecked: true }),
  rejectU22: ({ id, reason }: { id: number; reason: string }) =>
    post<MemberCustomer>(`/${id}/u22/reject`, { reason }),
  lock: ({ id, reason }: { id: number; reason: string }) =>
    post<MemberCustomer>(`/${id}/lock`, { reason }),
  unlock: ({ id, reason }: { id: number; reason: string }) =>
    post<MemberCustomer>(`/${id}/unlock`, { reason }),
  getDeleteCheck: (id: number) => get<CustomerDeleteCheck>(`/${id}/delete-check`),
  delete: ({ id, ...dto }: { id: number } & DeleteMemberCustomerDto) =>
    post<CustomerDeleted>(`/${id}/delete`, dto),
  resetPassword: ({ id, ...dto }: { id: number } & ResetCustomerPasswordDto) =>
    post<MemberCustomer>(`/${id}/password`, dto),
  getDeleted: (query: DeletedCustomerQuery) =>
    get<CustomerPage<DeletedCustomer>>("/deleted", query),
  getRestoreCheck: (id: number) => get<CustomerRestoreCheck>(`/${id}/restore-check`),
  restore: ({ id, ...dto }: { id: number; deletionId: number; reason: string }) =>
    post<MemberCustomer>(`/${id}/restore`, dto),
  getLoyalty: (id: number) => get<CustomerLoyalty>(`/${id}/loyalty`),
  getTierHistory: getHistory<CustomerTierHistoryItem>("tier-history"),
  getPoints: getHistory<CustomerPointItem>("points"),
  getOrders: getHistory<CustomerOrderItem>("orders"),
  getVouchers: getHistory<CustomerVoucherItem>("vouchers"),
  getSyncLogs: getHistory<CustomerSyncLogItem>("sync-logs")
};
