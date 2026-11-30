import { api } from "@renderer/api/client";
import type { RevenueSplitConfig, UpdateRevenueSplitConfigDto } from "@shared/types";

/** Mã lỗi backend của cấu hình giá vé gốc (`response.data.code`). */
export const REVENUE_SPLIT_CONFIG_CHANGED = "REVENUE_SPLIT_CONFIG_CHANGED";
export const REVENUE_SPLIT_INVALID_CONFIG = "REVENUE_SPLIT_INVALID_CONFIG";
export const REVENUE_SPLIT_UNAVAILABLE = "REVENUE_SPLIT_UNAVAILABLE";

export const revenueSplitConfigApi = {
  get: async (): Promise<RevenueSplitConfig> => {
    const res = await api.get("/api/pos/revenue-split-config");
    return res.data;
  },
  update: async (dto: UpdateRevenueSplitConfigDto): Promise<RevenueSplitConfig> => {
    const res = await api.put("/api/pos/revenue-split-config", dto);
    return res.data;
  }
};
