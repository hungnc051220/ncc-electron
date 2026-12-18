import {
  CUSTOMER_TIERS,
  type CustomerListQuery,
  type CustomerSort,
  type CustomerSyncStatus,
  type CustomerTier
} from "@shared/types";
import { useMemo } from "react";
import { useLocation, useSearchParams } from "react-router";
import { CUSTOMERS_ROUTE, SYNC_STATUS_LABEL } from "./customer.utils";

export type TierFilter = CustomerTier | "NONE";
/** `true`, `false`: cột trạng thái của dữ liệu cũ. `locked`: tài khoản nhân viên đã khóa. */
export type ActiveFilter = "true" | "false" | "locked";

export const CUSTOMER_PAGE_SIZES = [20, 50, 100];
const SORTS: CustomerSort[] = [
  "fullName.asc",
  "fullName.desc",
  "cardIssuedAt.asc",
  "cardIssuedAt.desc"
];

export interface CustomerListState {
  tier?: TierFilter;
  active?: ActiveFilter;
  sync?: CustomerSyncStatus;
  sort?: CustomerSort;
  current: number;
  pageSize: number;
}

const oneOf = <T extends string>(value: string | null, allowed: readonly T[]): T | undefined =>
  allowed.find((item) => item === value);

const toPositiveInt = (value: string | null, fallback: number) => {
  const number = Number(value);
  return Number.isInteger(number) && number > 0 ? number : fallback;
};

const readState = (params: URLSearchParams): CustomerListState => {
  const pageSize = toPositiveInt(params.get("pageSize"), CUSTOMER_PAGE_SIZES[0]);
  return {
    tier: oneOf<TierFilter>(params.get("tier"), [...CUSTOMER_TIERS, "NONE"]),
    active: oneOf<ActiveFilter>(params.get("active"), ["true", "false", "locked"]),
    sync: oneOf(params.get("sync"), Object.keys(SYNC_STATUS_LABEL) as CustomerSyncStatus[]),
    sort: oneOf(params.get("sort"), SORTS),
    current: toPositiveInt(params.get("current"), 1),
    pageSize: CUSTOMER_PAGE_SIZES.includes(pageSize) ? pageSize : CUSTOMER_PAGE_SIZES[0]
  };
};

const isDefault = (key: string, value: unknown) =>
  value === undefined ||
  (key === "current" && value === 1) ||
  (key === "pageSize" && value === CUSTOMER_PAGE_SIZES[0]);

const toSearch = (state: CustomerListState) =>
  Object.entries(state)
    .filter(([key, value]) => !isDefault(key, value))
    .map(([key, value]): [string, string] => [key, String(value)]);

/**
 * Bộ lọc nằm trên đường dẫn để quay lại từ chi tiết không mất. Từ khoá thường là SĐT hoặc CCCD nên không đưa lên
 * đường dẫn: nó đi theo `state` của trang (`CustomerReturnState`).
 */
export const useCustomerListState = () => {
  const [params, setParams] = useSearchParams();
  const state = useMemo(() => readState(params), [params]);
  /** Đổi bộ lọc thì về trang 1, trừ khi đang chuyển trang. */
  const update = (patch: Partial<CustomerListState>) =>
    setParams(toSearch({ ...state, current: 1, ...patch }), { replace: true });
  return { state, update, search: params.toString() };
};

export const toCustomerListQuery = (
  { tier, active, sync, sort, current, pageSize }: CustomerListState,
  keyword: string
): CustomerListQuery => ({
  keyword: keyword || undefined,
  tier,
  active: active === undefined || active === "locked" ? undefined : active === "true",
  locked: active === "locked" ? true : undefined,
  syncStatus: sync,
  sort,
  current,
  pageSize
});

/** Nơi quay về từ trang chi tiết, kèm từ khoá đang tìm. */
export interface CustomerReturnState {
  returnTo?: string;
  keyword: string;
}

export const useCustomerReturnState = (): CustomerReturnState => {
  const state = useLocation().state as Partial<CustomerReturnState> | null;
  return {
    returnTo: state?.returnTo?.startsWith(CUSTOMERS_ROUTE) ? state.returnTo : undefined,
    keyword: typeof state?.keyword === "string" ? state.keyword : ""
  };
};
