import { pricingVersionsApi } from "@renderer/api/pricingVersions.api";
import { useQuery } from "@tanstack/react-query";
import { ticketPricesKeys } from "./keys";

/**
 * Các bảng giá theo ngày hiệu lực (metadata: cơ chế giá, ngày áp dụng, kiểm tra thiếu ô / lệch phụ thu). Màn hình chỉ dùng
 * để xác định bảng giá mới / bảng giá cũ; việc tạo / đổi phiên bản bảng giá không còn trên giao diện.
 */
export const usePricingVersions = (enabled = true) =>
  useQuery({
    queryKey: ticketPricesKeys.pricingVersions,
    queryFn: pricingVersionsApi.list,
    enabled,
    retry: false
  });
