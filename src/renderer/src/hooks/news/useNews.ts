import { newsApi } from "@renderer/api/news.api";
import type { NewsListQuery } from "@shared/types";
import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { newsKeys } from "./keys";

/** Tab, giới hạn và công tắc ghi ảnh đại diện (ít thay đổi). */
export const useNewsOptions = (enabled = true) =>
  useQuery({
    queryKey: newsKeys.options(),
    queryFn: newsApi.getOptions,
    staleTime: 5 * 60 * 1000,
    enabled
  });

/** Nhóm bài viết (Zone), chỉ đọc. */
export const useNewsCategories = (enabled = true) =>
  useQuery({
    queryKey: newsKeys.categories(),
    queryFn: newsApi.getCategories,
    staleTime: 60 * 1000,
    enabled
  });

/** Một trang bài viết theo bộ lọc phía server. */
export const useNewsPage = (query: NewsListQuery, enabled = true) =>
  useQuery({
    queryKey: newsKeys.page(query),
    queryFn: () => newsApi.getPage(query),
    placeholderData: keepPreviousData,
    enabled
  });

/** Chi tiết luôn đọc mới (nội dung HTML + `revision`); không tự tải lại khi đang sửa. */
export const useNewsDetail = (id: number | null) =>
  useQuery({
    queryKey: newsKeys.detail(id ?? 0),
    queryFn: () => newsApi.getById(id!),
    enabled: !!id,
    staleTime: 0,
    refetchOnWindowFocus: false
  });

/** Nội dung trang Giá vé (Topic 12). Luôn đọc mới khi mở để có revision mới nhất. */
export const useTicketPriceContent = (enabled = true) =>
  useQuery({
    queryKey: newsKeys.ticketPrice(),
    queryFn: newsApi.getTicketPriceContent,
    enabled,
    staleTime: 0,
    refetchOnWindowFocus: false
  });
