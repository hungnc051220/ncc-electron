import type {
  PartnerActivityQuery,
  PartnerListQuery,
  PartnerTransactionQuery
} from "@shared/types";

/** Chỉ metadata: phản hồi cấp/thay credential (có `clientSecret`) không bao giờ có query key. */
export const partnerKeys = {
  all: ["partners"] as const,
  page: (query: PartnerListQuery) => ["partners", "page", query] as const,
  connectionInfo: () => ["partners", "connection-info"] as const,
  detail: (id: number) => ["partners", "detail", id] as const,
  credentials: (id: number) => ["partners", "credentials", id] as const,
  transactions: (id: number, query: PartnerTransactionQuery) =>
    ["partners", "transactions", id, query] as const,
  activity: (id: number, query: PartnerActivityQuery) =>
    ["partners", "activity", id, query] as const
};
