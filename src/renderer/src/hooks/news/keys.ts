import type { NewsListQuery } from "@shared/types";

export const newsKeys = {
  all: ["news"] as const,
  options: () => ["news", "options"] as const,
  categories: () => ["news", "categories"] as const,
  page: (query: NewsListQuery) => ["news", "page", query] as const,
  detail: (id: number) => ["news", "detail", id] as const,
  ticketPrice: () => ["news", "ticket-price"] as const
};
