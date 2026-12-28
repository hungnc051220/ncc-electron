import { PlanCinemasQuery } from "@renderer/api/planCinemas.api";

export const planCinemasKeys = {
  all: ["plan-cinemas"] as const,
  allDetails: ["plan-cinema"] as const,
  getAll: (params: PlanCinemasQuery) => ["plan-cinemas", params] as const,
  /** Tên và trạng thái của các kế hoạch đang giữ phòng. */
  byIds: (ids: number[]) => ["plan-cinemas", "by-ids", ids] as const,
  getDetail: (id: number) => ["plan-cinema", id] as const
};
