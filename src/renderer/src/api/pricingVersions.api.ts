import { api } from "@renderer/api/client";
import type { PricingVersionList, TicketPriceProps } from "@shared/types";
import dayjs from "dayjs";
import type { TicketPriceDto } from "./ticketPrices.api";

const VIETNAM = "Asia/Ho_Chi_Minh";

/**
 * Ngày áp dụng của một giá (Dayjs của DatePicker, chuỗi ISO hoặc YYYY-MM-DD) → YYYY-MM-DD theo giờ Việt Nam, để ngày
 * gửi lên không lệch sang ngày trước khi chuyển UTC. `null` = giá mặc định của bảng giá.
 */
export const toVersionPricingDate = (value: unknown): string | null => {
  if (value === null || value === undefined || value === "") return null;
  if (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value)) return value;
  const date = dayjs(value as string | Date);
  return date.isValid() ? date.tz(VIETNAM).format("YYYY-MM-DD") : null;
};

/** Giá của bảng giá phiên bản (không phải bảng gốc): ngày riêng trả về dạng YYYY-MM-DD. */
export interface PricingVersionPriceRow {
  id: number;
  pricingVersionId: number;
  versionCode: string;
  daypartId: number;
  positionId: number;
  price: number;
  pricingDate: string | null;
}

/** Ngày YYYY-MM-DD → mốc trưa giờ Việt Nam (không lệch ngày ở mọi múi giờ máy) cho ma trận giá. */
const toMatrixDate = (date: string | null): string | undefined =>
  date ? `${date}T12:00:00+07:00` : undefined;

/**
 * Bảng giá theo ngày hiệu lực (`api/pos/pricing-versions`): danh sách (để xác định bảng giá mới / bảng giá cũ) và giá của
 * bảng giá phiên bản. Giá của bảng giá gốc (bảng giá cũ) vẫn đi qua `ticketPricesApi` (`api/pos/pricing`, dbo.Pricing),
 * không đổi với hệ thống cũ. Tạo / sửa / xóa phiên bản bảng giá không còn trên giao diện (backend giữ nguyên API).
 */
export const pricingVersionsApi = {
  list: async (): Promise<PricingVersionList> => (await api.get("/api/pos/pricing-versions")).data,
  /** Giá của một bảng giá phiên bản, cùng dạng với giá của bảng gốc để dùng chung ma trận. */
  listPrices: async (id: number): Promise<TicketPriceProps[]> => {
    const rows: PricingVersionPriceRow[] = (await api.get(`/api/pos/pricing-versions/${id}/prices`))
      .data;
    return rows.map((row) => ({
      id: row.id,
      versionCode: row.versionCode,
      daypartId: row.daypartId,
      positionId: row.positionId,
      price: row.price,
      pricingDate: toMatrixDate(row.pricingDate)
    })) as TicketPriceProps[];
  },
  createPrice: async (id: number, dto: TicketPriceDto & { pricingDate?: unknown }) =>
    (
      await api.post(`/api/pos/pricing-versions/${id}/prices`, {
        versionCode: dto.versionCode,
        daypartId: dto.daypartId,
        positionId: dto.positionId,
        price: dto.price,
        pricingDate: toVersionPricingDate(dto.pricingDate)
      })
    ).data,
  updatePrice: async (
    id: number,
    priceId: number,
    dto: TicketPriceDto & { pricingDate?: unknown }
  ) =>
    (
      await api.put(`/api/pos/pricing-versions/${id}/prices/${priceId}`, {
        versionCode: dto.versionCode,
        daypartId: dto.daypartId,
        positionId: dto.positionId,
        price: dto.price,
        pricingDate: toVersionPricingDate(dto.pricingDate)
      })
    ).data,
  removePrice: async (id: number, priceId: number): Promise<void> => {
    await api.delete(`/api/pos/pricing-versions/${id}/prices/${priceId}`);
  }
};
