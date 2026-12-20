import {
  describeResync,
  getCustomerErrorMessage,
  RESYNC_RUNNING
} from "@renderer/features/customers/customer.utils";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useRef, useState } from "react";
import { customerKeys } from "./keys";
import { useResyncCustomer } from "./useCustomerMutations";

/** Còn một chiều đang chạy ở máy chủ: đọc lại một lần sau chừng này. Chi tiết "Đang chờ gửi" còn tự đọc lại riêng. */
const RECHECK_MS = 5_000;
const NOTICE_SECONDS = 6;

/**
 * "Đồng bộ lại" một khách: gửi hồ sơ sang CRM rồi đọc lại hạng, điểm. Một khách chỉ chạy một lần tại một thời điểm, thông
 * báo đang đồng bộ được thay bằng kết quả của từng chiều, rồi chi tiết, danh sách, lịch sử được đọc lại.
 */
export const useCustomerResync = () => {
  const resync = useResyncCustomer();
  const queryClient = useQueryClient();
  const { message } = useAntdApp();
  const running = useRef(new Set<number>());
  const [runningIds, setRunningIds] = useState<ReadonlySet<number>>(new Set());

  const mark = useCallback((id: number, isRunning: boolean) => {
    if (isRunning) running.current.add(id);
    else running.current.delete(id);
    setRunningIds(new Set(running.current));
  }, []);

  const run = useCallback(
    async (id: number, fullName?: string) => {
      if (running.current.has(id)) return;
      mark(id, true);
      const key = `customer-resync-${id}`;
      message.open({ key, type: "loading", content: RESYNC_RUNNING, duration: 0 });
      try {
        const customer = await resync.mutateAsync(id);
        const notice = describeResync(customer.resync, fullName);
        message.open({ key, ...notice, duration: NOTICE_SECONDS });
        if (customer.resync && !customer.resync.completed)
          setTimeout(
            () => void queryClient.invalidateQueries({ queryKey: customerKeys.all }),
            RECHECK_MS
          );
      } catch (error) {
        const content = getCustomerErrorMessage(error, "Không đồng bộ lại được. Vui lòng thử lại.");
        message.open({ key, type: "error", content, duration: NOTICE_SECONDS });
      } finally {
        mark(id, false);
      }
    },
    [mark, message, queryClient, resync]
  );

  return { run, isRunning: (id: number) => runningIds.has(id) };
};
