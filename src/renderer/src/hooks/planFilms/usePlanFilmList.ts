import { planFilmsApi } from "@renderer/api/planFilm.api";
import { fetchAllPages } from "@renderer/lib/fetchAllPages";
import { useQuery } from "@tanstack/react-query";
import { planFilmsKeys } from "./keys";

export const fetchPlanFilmList = (planCinemaId: number) =>
  fetchAllPages((page) => planFilmsApi.getAll({ ...page, planCinemaId }), {
    getKey: (film) => film.filmId
  });

/** Mọi phim của một kế hoạch, theo thứ tự đã sắp. */
export const usePlanFilmList = (planCinemaId: number | undefined) =>
  useQuery({
    queryKey: planFilmsKeys.ofPlan(planCinemaId),
    queryFn: () => fetchPlanFilmList(planCinemaId!),
    enabled: Boolean(planCinemaId),
    staleTime: 0
  });
