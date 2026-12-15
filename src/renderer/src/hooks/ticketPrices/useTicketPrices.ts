import { pricingVersionsApi } from "@renderer/api/pricingVersions.api";
import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { useQuery } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/**
 * Toàn bộ giá vé thường của một bảng giá, để nhóm thành ma trận ở frontend. `versionId` rỗng: bảng giá gốc (bảng giá cũ,
 * `api/pos/pricing`); có giá trị: giá của bảng giá phiên bản đó. Mỗi bảng một query key riêng (không giữ dữ liệu của
 * bảng trước khi chuyển bảng); `enabled = false` khi chưa xác định được bảng cần xem (không tải nhầm bảng khác).
 */
export const useAllTicketPrices = (versionId?: number | null, enabled = true) =>
  useQuery({
    queryKey: versionId ? ticketPricesKeys.versionPrices(versionId) : ticketPricesKeys.allPages,
    queryFn: () =>
      versionId ? pricingVersionsApi.listPrices(versionId) : ticketPricesApi.getAllPages(),
    enabled
  });
