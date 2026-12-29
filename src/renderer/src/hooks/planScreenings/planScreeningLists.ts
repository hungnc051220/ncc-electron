import { planScreeningsApi, type PlanScreeningsQuery } from "@renderer/api/planScreenings.api";
import { fetchAllPages } from "@renderer/lib/fetchAllPages";
import { queryOptions, useQuery } from "@tanstack/react-query";
import { planScreeningsKeys } from "./keys";

/**
 * Mọi suất khớp điều kiện. Sắp thêm theo `id` để suất cùng giờ không bị lặp hoặc sót giữa hai trang. API trả cả suất cũ
 * đánh dấu `deleted`: bỏ qua giống backend, nếu không chúng vẫn chiếm phòng trên màn hình.
 */
export const fetchAllPlanScreenings = async (
  query: Omit<PlanScreeningsQuery, "current" | "pageSize">
) => {
  const screenings = await fetchAllPages(
    (page) =>
      planScreeningsApi.getAll({
        ...query,
        ...page,
        sort: "projectDate.asc,projectTime.asc,id.asc"
      }),
    // Một tuần của cả rạp khoảng 400–500 suất: phần lớn lần đọc chỉ cần một request.
    { pageSize: 500, getKey: (screening) => screening.id }
  );
  return screenings.filter((screening) => !screening.deleted);
};

/** Mọi suất của một kế hoạch. */
export const useScreeningsOfPlan = (planCinemaId: number | undefined) =>
  useQuery({
    queryKey: planScreeningsKeys.ofPlan(planCinemaId),
    queryFn: () => fetchAllPlanScreenings({ planCinemaId }),
    enabled: Boolean(planCinemaId),
    staleTime: 0
  });

/** Suất của các kế hoạch khác trong một khoảng ngày (`YYYY-MM-DD`). */
export const screeningsOfOtherPlansQuery = (
  planCinemaId: number | undefined,
  fromDate: string,
  toDate: string
) =>
  queryOptions({
    queryKey: planScreeningsKeys.ofOtherPlans(planCinemaId, fromDate, toDate),
    queryFn: () => fetchAllPlanScreenings({ excludePlanCinemaId: planCinemaId, fromDate, toDate }),
    enabled: Boolean(planCinemaId && fromDate && toDate),
    staleTime: 0
  });
