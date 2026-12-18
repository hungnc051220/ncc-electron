import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { planScreeningsKeys } from "@renderer/hooks/planScreenings/keys";
import { onSocketConnect, onVnpaySposPaymentUpdated } from "@renderer/socket/socket";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { VnpaySposOrderPaymentStatus } from "@shared/types";
import { QueryClient, useQueryClient } from "@tanstack/react-query";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import { getSmartPosStatusView } from "./smartPosPaymentState";
import {
  createSmartPosPaymentTracker,
  type SmartPosTrackerCallbacks
} from "./smartPosPaymentTracker";

export interface UseSmartPosPaymentOptions extends SmartPosTrackerCallbacks {
  /** Suất chiếu đang mở: làm mới sơ đồ ghế/danh sách đơn khi đơn đã thanh toán hoặc đã đóng. */
  planScreenId?: number;
  /** `pollIntervalSeconds` từ `useSmartPosPosConfig` (mặc định 3 giây). */
  pollIntervalSeconds?: number;
  /** Tự theo dõi lại yêu cầu đang chờ đã lưu (kể cả sau khi khởi động lại Electron) khi mount. */
  autoResume?: boolean;
  /** Quầy hiện tại cho `autoResume`; mặc định "Máy POS" trong cài đặt. */
  posShortName?: string | null;
}

/**
 * Làm mới dữ liệu như luồng QR thành công. Không biết suất chiếu (vd. theo dõi lại sau khi khởi động)
 * thì làm mới theo tiền tố: chỉ các query đang hiển thị mới tải lại.
 */
export const invalidateSmartPosOrderQueries = (
  queryClient: QueryClient,
  orderId: number,
  planScreenId?: number
) =>
  Promise.all([
    queryClient.invalidateQueries({
      queryKey: planScreenId ? planScreeningsKeys.getDetail(planScreenId) : ["plan-screening"]
    }),
    queryClient.invalidateQueries({
      queryKey: planScreenId ? ordersKeys.getOrdersByScreening(planScreenId) : ["order-screening"]
    }),
    queryClient.invalidateQueries({ queryKey: ordersKeys.getDetail(orderId) })
  ]);

/**
 * Hook bọc `createSmartPosPaymentTracker`: trạng thái theo `useSyncExternalStore`, callback luôn
 * dùng bản mới nhất, dừng timer/socket khi unmount (yêu cầu đang chờ vẫn được lưu để `resume`).
 */
export function useSmartPosPayment(options: UseSmartPosPaymentOptions = {}) {
  const queryClient = useQueryClient();
  const [tracker] = useState(() =>
    createSmartPosPaymentTracker({
      api: vnpaySposApi,
      subscribePaymentUpdated: onVnpaySposPaymentUpdated,
      subscribeConnect: onSocketConnect,
      pollIntervalSeconds: options.pollIntervalSeconds
    })
  );
  const snapshot = useSyncExternalStore(tracker.subscribe, tracker.getSnapshot);
  const settingPosShortName = useSettingPosStore((state) => state.posShortName);
  const posShortName = options.posShortName ?? settingPosShortName;
  const {
    planScreenId,
    pollIntervalSeconds,
    autoResume = false,
    onStatus,
    onPaid,
    onReconcileRequired,
    onClosed
  } = options;

  // Callback mới nhất cho mỗi render; tracker chỉ gọi chúng khi có trạng thái từ backend.
  useEffect(() => {
    const refreshQueries = (status: VnpaySposOrderPaymentStatus) =>
      void invalidateSmartPosOrderQueries(queryClient, Number(status.orderId), planScreenId);

    tracker.setCallbacks({
      onStatus,
      onReconcileRequired,
      onPaid: (status) => {
        refreshQueries(status);
        onPaid?.(status);
      },
      onClosed: (status) => {
        refreshQueries(status);
        onClosed?.(status);
      }
    });
  }, [tracker, queryClient, planScreenId, onStatus, onPaid, onReconcileRequired, onClosed]);

  useEffect(() => {
    tracker.setPollIntervalSeconds(pollIntervalSeconds);
  }, [tracker, pollIntervalSeconds]);

  useEffect(() => {
    if (autoResume) tracker.resume(posShortName);
    return () => tracker.stop();
  }, [tracker, autoResume, posShortName]);

  const view = useMemo(
    () => (snapshot.status ? getSmartPosStatusView(snapshot.status) : null),
    [snapshot.status]
  );

  return {
    ...snapshot,
    view,
    start: tracker.start,
    resume: tracker.resume,
    track: tracker.track,
    cancel: tracker.cancel,
    refresh: tracker.refresh,
    stop: tracker.stop,
    dismiss: tracker.dismiss
  };
}
