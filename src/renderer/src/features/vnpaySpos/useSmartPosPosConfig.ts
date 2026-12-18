import {
  VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS,
  vnpaySposApi
} from "@renderer/api/vnpaySpos.api";
import { useQuery } from "@tanstack/react-query";

export const vnpaySposKeys = {
  all: ["vnpay-spos"] as const,
  posConfig: (posShortName: string) => ["vnpay-spos", "pos-config", posShortName] as const,
  terminals: () => ["vnpay-spos", "terminals"] as const,
  counters: () => ["vnpay-spos", "counters"] as const,
  orderStatus: (orderId: number) => ["vnpay-spos", "order-status", orderId] as const
};

/**
 * Cấu hình SmartPOS của quầy để bật/ẩn phương thức. Chỉ khả dụng khi `available === true`;
 * backend cũ (404), lỗi mạng hoặc chưa có `posShortName` đều coi là không khả dụng.
 */
export const useSmartPosPosConfig = (posShortName?: string | null) => {
  const normalizedPosShortName = posShortName?.trim() ?? "";
  const query = useQuery({
    queryKey: vnpaySposKeys.posConfig(normalizedPosShortName),
    queryFn: () => vnpaySposApi.getPosConfig(normalizedPosShortName),
    enabled: normalizedPosShortName.length > 0,
    staleTime: 30_000
  });

  return {
    ...query,
    isAvailable: query.data?.available === true,
    pollIntervalSeconds: query.data?.pollIntervalSeconds ?? VNPAY_SPOS_DEFAULT_POLL_INTERVAL_SECONDS
  };
};
