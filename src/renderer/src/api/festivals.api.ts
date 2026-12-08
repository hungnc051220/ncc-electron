import type {
  DeleteFestivalParams,
  FestivalDeleteResponse,
  FestivalDetail,
  FestivalDisplayOrderList,
  FestivalFilmOptionsPage,
  FestivalFilmOptionsQuery,
  FestivalListPage,
  FestivalListQuery,
  PublishFestivalDto,
  SaveFestivalDto,
  UpdateFestivalDisplayOrderDto,
  UpdateFestivalDto
} from "@shared/types";
import { api } from "./client";

export const FESTIVALS_URL = "/api/pos/festivals";

/** Bỏ tham số rỗng để backend dùng mặc định (vd. `keyword=""` không lọc). */
const toParams = (query: object) =>
  Object.fromEntries(
    Object.entries(query).filter(
      ([, value]) => value !== undefined && value !== null && value !== ""
    )
  );

export const festivalsApi = {
  getPage: async (query: FestivalListQuery): Promise<FestivalListPage> => {
    const res = await api.get<FestivalListPage>(FESTIVALS_URL, { params: toParams(query) });
    return res.data;
  },
  /** Chỉ phim FESTIVAL chưa xóa (có hoặc chưa có lịch chiếu). */
  getFilmOptions: async (query: FestivalFilmOptionsQuery): Promise<FestivalFilmOptionsPage> => {
    const res = await api.get<FestivalFilmOptionsPage>(`${FESTIVALS_URL}/film-options`, {
      params: toParams(query)
    });
    return res.data;
  },
  /** Published, not expired festivals in website order (no pagination). */
  getDisplayOrder: async (): Promise<FestivalDisplayOrderList> => {
    const res = await api.get<FestivalDisplayOrderList>(`${FESTIVALS_URL}/display-order`);
    return res.data;
  },
  /** Saves the whole event order; returns the fresh list (moved events get `version + 1`). */
  updateDisplayOrder: async (
    dto: UpdateFestivalDisplayOrderDto
  ): Promise<FestivalDisplayOrderList> => {
    const res = await api.patch<FestivalDisplayOrderList>(`${FESTIVALS_URL}/display-order`, dto);
    return res.data;
  },
  getById: async (id: number): Promise<FestivalDetail> => {
    const res = await api.get<FestivalDetail>(`${FESTIVALS_URL}/${id}`);
    return res.data;
  },
  create: async (dto: SaveFestivalDto): Promise<FestivalDetail> => {
    const res = await api.post<FestivalDetail>(FESTIVALS_URL, dto);
    return res.data;
  },
  update: async ({ id, dto }: { id: number; dto: UpdateFestivalDto }): Promise<FestivalDetail> => {
    const res = await api.put<FestivalDetail>(`${FESTIVALS_URL}/${id}`, dto);
    return res.data;
  },
  publish: async ({
    id,
    dto
  }: {
    id: number;
    dto: PublishFestivalDto;
  }): Promise<FestivalDetail> => {
    const res = await api.patch<FestivalDetail>(`${FESTIVALS_URL}/${id}/publish`, dto);
    return res.data;
  },
  delete: async ({
    id,
    version,
    acknowledgeImpact
  }: DeleteFestivalParams): Promise<FestivalDeleteResponse> => {
    const res = await api.delete<FestivalDeleteResponse>(`${FESTIVALS_URL}/${id}`, {
      params: { version, ...(acknowledgeImpact ? { acknowledgeImpact: true } : {}) }
    });
    return res.data;
  }
};
