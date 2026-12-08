import { festivalsApi } from "@renderer/api/festivals.api";
import type { FestivalFilmOptionsQuery, FestivalListQuery } from "@shared/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { festivalKeys } from "./keys";

/** Một trang Liên hoan phim theo bộ lọc phía server. */
export const useFestivalPage = (query: FestivalListQuery, enabled = true) =>
  useQuery({
    queryKey: festivalKeys.page(query),
    queryFn: () => festivalsApi.getPage(query),
    placeholderData: keepPreviousData,
    enabled
  });

/** Chi tiết luôn đọc mới khi mở form (`version` dùng cho khóa lạc quan). */
export const useFestivalDetail = (id: number | null) =>
  useQuery({
    queryKey: festivalKeys.detail(id ?? 0),
    queryFn: () => festivalsApi.getById(id!),
    enabled: !!id,
    staleTime: 0,
    refetchOnWindowFocus: false
  });

export const useFestivalFilmOptions = (query: FestivalFilmOptionsQuery, enabled = true) =>
  useQuery({
    queryKey: festivalKeys.filmOptions(query),
    queryFn: () => festivalsApi.getFilmOptions(query),
    placeholderData: keepPreviousData,
    enabled
  });

/** Event order list for the reorder modal; read fresh on open, never refetched behind the user's drag. */
export const useFestivalDisplayOrder = (enabled: boolean) =>
  useQuery({
    queryKey: festivalKeys.displayOrder(),
    queryFn: festivalsApi.getDisplayOrder,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false
  });
