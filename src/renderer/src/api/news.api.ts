import type {
  CreateNewsDto,
  NewsCategoryList,
  NewsDetail,
  NewsImageUploadResponse,
  NewsListPage,
  NewsListQuery,
  NewsOptions,
  PublishNewsDto,
  TicketPriceContent,
  UpdateNewsDto,
  UpdateTicketPriceContentDto
} from "@shared/types";
import { api } from "./client";

export const NEWS_URL = "/api/pos/news";
export const NEWS_CATEGORIES_URL = "/api/pos/news-categories";
/** Tab Giá vé: nội dung trang Giá vé của website (Topic 12), không phải bài viết. */
export const TICKET_PRICE_CONTENT_URL = "/api/pos/news/ticket-price";

/** Bỏ tham số rỗng để backend dùng mặc định. */
const toParams = (query: object) =>
  Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );

/** Danh sách bài viết: chỉ gọi NestJS V3 (`api/pos/news`), không gọi API cũ. */
export const newsApi = {
  getOptions: async (): Promise<NewsOptions> => {
    const res = await api.get<NewsOptions>(`${NEWS_URL}/options`);
    return res.data;
  },
  getCategories: async (): Promise<NewsCategoryList> => {
    const res = await api.get<NewsCategoryList>(NEWS_CATEGORIES_URL);
    return res.data;
  },
  getPage: async (query: NewsListQuery): Promise<NewsListPage> => {
    const res = await api.get<NewsListPage>(NEWS_URL, { params: toParams(query) });
    return res.data;
  },
  getById: async (id: number): Promise<NewsDetail> => {
    const res = await api.get<NewsDetail>(`${NEWS_URL}/${id}`);
    return res.data;
  },
  create: async (dto: CreateNewsDto): Promise<NewsDetail> => {
    const res = await api.post<NewsDetail>(NEWS_URL, dto);
    return res.data;
  },
  update: async ({ id, dto }: { id: number; dto: UpdateNewsDto }): Promise<NewsDetail> => {
    const res = await api.put<NewsDetail>(`${NEWS_URL}/${id}`, dto);
    return res.data;
  },
  getTicketPriceContent: async (): Promise<TicketPriceContent> => {
    const res = await api.get<TicketPriceContent>(TICKET_PRICE_CONTENT_URL);
    return res.data;
  },
  updateTicketPriceContent: async (
    dto: UpdateTicketPriceContentDto
  ): Promise<TicketPriceContent> => {
    const res = await api.put<TicketPriceContent>(TICKET_PRICE_CONTENT_URL, dto);
    return res.data;
  },
  publish: async ({ id, dto }: { id: number; dto: PublishNewsDto }): Promise<NewsDetail> => {
    const res = await api.patch<NewsDetail>(`${NEWS_URL}/${id}/publish`, dto);
    return res.data;
  },
  /** Ảnh của trình soạn bài (ảnh đại diện, ảnh Giới thiệu, ảnh trong nội dung): JPG/PNG/WebP/GIF ≤ 5 MB. */
  uploadImage: async (
    file: File,
    options: { onProgress?: (percent: number) => void; signal?: AbortSignal } = {}
  ): Promise<string> => {
    const formData = new FormData();
    formData.append("file", file);
    const res = await api.post<NewsImageUploadResponse>(`${NEWS_URL}/images`, formData, {
      signal: options.signal,
      onUploadProgress: (event) => {
        if (options.onProgress && event.total) {
          options.onProgress(Math.min(99, Math.round((event.loaded / event.total) * 100)));
        }
      }
    });
    return res.data.url;
  }
};
