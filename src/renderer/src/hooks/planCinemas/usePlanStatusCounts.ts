import {
  planCinemasApi,
  type PlanCinemasQuery,
  type PlanStatusGroup
} from "@renderer/api/planCinemas.api";
import { keepPreviousData, useQueries } from "@tanstack/react-query";
import { planCinemasKeys } from "./keys";

/** Số kế hoạch khớp bộ lọc ở từng nhóm trạng thái (chỉ đọc `total`). */
export const usePlanStatusCounts = (
  groups: PlanStatusGroup[],
  filter: Pick<PlanCinemasQuery, "name" | "fromDate" | "toDate">
) => {
  const queries = useQueries({
    queries: groups.map((statusGroup) => {
      const params = { ...filter, statusGroup, current: 1, pageSize: 1 };
      return {
        queryKey: planCinemasKeys.getAll(params),
        queryFn: () => planCinemasApi.getAll(params),
        placeholderData: keepPreviousData
      };
    })
  });
  return Object.fromEntries(
    groups.map((group, index) => [group, queries[index].data?.total])
  ) as Record<PlanStatusGroup, number | undefined>;
};
