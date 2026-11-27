import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { onVnpaySposPaymentUpdated } from "@renderer/socket/socket";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  createSmartPosPaymentNotifier,
  type SmartPosNotifierCallbacks
} from "./smartPosPaymentNotifier";
import { invalidateSmartPosOrderQueries } from "./useSmartPosPayment";

export interface UseSmartPosPaymentNotificationsOptions extends SmartPosNotifierCallbacks {
  /** Mặc định: "Máy POS" trong cài đặt. */
  posShortName?: string | null;
  /** Tắt khi SmartPOS không khả dụng (`useSmartPosPosConfig().isAvailable`). */
  enabled?: boolean;
}

/**
 * Gắn một lần ở cấp ứng dụng (cho toast): báo đơn SmartPOS của quầy đã thanh toán / cần đối soát khi
 * đơn đó không đang mở trên màn hình bán vé. Mỗi đơn chỉ báo một lần, chung với tracker.
 */
export function useSmartPosPaymentNotifications(
  options: UseSmartPosPaymentNotificationsOptions = {}
) {
  const queryClient = useQueryClient();
  const settingPosShortName = useSettingPosStore((state) => state.posShortName);
  const [notifier] = useState(() =>
    createSmartPosPaymentNotifier({
      getOrderStatus: (orderId) => vnpaySposApi.getOrderStatus(orderId),
      subscribePaymentUpdated: onVnpaySposPaymentUpdated
    })
  );
  const { enabled = true, onPaid, onReconcileRequired } = options;
  const posShortName = options.posShortName ?? settingPosShortName;

  useEffect(() => {
    notifier.setCallbacks({
      onReconcileRequired,
      onPaid: (status) => {
        void invalidateSmartPosOrderQueries(queryClient, Number(status.orderId));
        onPaid?.(status);
      }
    });
  }, [notifier, queryClient, onPaid, onReconcileRequired]);

  useEffect(() => {
    if (!enabled) return;
    notifier.start(posShortName);
    return () => notifier.stop();
  }, [notifier, enabled, posShortName]);
}
