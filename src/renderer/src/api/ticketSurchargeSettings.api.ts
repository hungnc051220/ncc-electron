// Tab "Cấu hình phụ thu vé" của Danh sách giá vé (bảng TicketSurchargeConfig): phụ thu loại ghế, phiên bản phim,
// phim dài cộng vào giá suất chiếu. Khác menu "Cấu hình phân chia doanh thu" (revenueSplitConfig.api).
import { api } from "@renderer/api/client";
import type { TicketSurchargeConfig, UpdateTicketSurchargeConfigDto } from "@shared/types";

/** Mã lỗi backend (`response.data.code`). */
export const TICKET_SURCHARGE_CONFIG_UNAVAILABLE = "TICKET_SURCHARGE_CONFIG_UNAVAILABLE";
export const TICKET_SURCHARGE_CONFIG_CHANGED = "TICKET_SURCHARGE_CONFIG_CHANGED";
export const TICKET_SURCHARGE_INVALID_CONFIG = "TICKET_SURCHARGE_INVALID_CONFIG";
export const TICKET_SURCHARGE_DAY_GROUP_UNKNOWN = "TICKET_SURCHARGE_DAY_GROUP_UNKNOWN";

export const ticketSurchargeSettingsApi = {
  get: async (): Promise<TicketSurchargeConfig> => {
    const res = await api.get("/api/pos/ticket-surcharge/config");
    return res.data;
  },
  update: async (dto: UpdateTicketSurchargeConfigDto): Promise<TicketSurchargeConfig> => {
    const res = await api.put("/api/pos/ticket-surcharge/config", dto);
    return res.data;
  }
};
