import type { FestivalFilmOptionsQuery, FestivalListQuery } from "@shared/types";

export const festivalKeys = {
  all: ["festivals"] as const,
  page: (query: FestivalListQuery) => ["festivals", "page", query] as const,
  detail: (id: number) => ["festivals", "detail", id] as const,
  displayOrder: () => ["festivals", "display-order"] as const,
  filmOptions: (query: FestivalFilmOptionsQuery) => ["festivals", "film-options", query] as const
};
