import type {
  CustomerDuplicateQuery,
  CustomerHistoryKind,
  CustomerListQuery,
  CustomerPageQuery,
  DeletedCustomerQuery,
  U22RequestQuery
} from "@shared/types";

/**
 * Gốc `customers`: `customer` là tra thẻ khi bán vé, `customer-roles` là nhóm người dùng nội bộ. `syncMark` đổi khi khách
 * vừa đồng bộ xong, nên số liệu đọc từ CRM được đọc lại đúng một lần.
 */
export const customerKeys = {
  all: ["customers"] as const,
  page: (query: CustomerListQuery) => ["customers", "page", query] as const,
  summary: () => ["customers", "summary"] as const,
  duplicates: (query: CustomerDuplicateQuery) => ["customers", "duplicates", query] as const,
  u22Requests: (query: U22RequestQuery) => ["customers", "u22-requests", query] as const,
  detail: (id: number) => ["customers", "detail", id] as const,
  deleteCheck: (id: number) => ["customers", "delete-check", id] as const,
  deleted: (query: DeletedCustomerQuery) => ["customers", "deleted", query] as const,
  restoreCheck: (id: number) => ["customers", "restore-check", id] as const,
  loyalty: (id: number, syncMark: string) => ["customers", "loyalty", id, syncMark] as const,
  history: (kind: CustomerHistoryKind, id: number, query: CustomerPageQuery, syncMark = "") =>
    ["customers", kind, id, query, syncMark] as const
};

/** Tra thẻ ở màn bán vé (`useCustomer`). */
export const CARD_LOOKUP_KEY = ["customer"] as const;
