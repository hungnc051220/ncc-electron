import { useEffect, useSyncExternalStore } from "react";

/**
 * Màn hình đang cần ẩn nhãn môi trường (màn chọn ghế bán vé: nhãn đè lên thanh thao tác dưới cùng). Đếm số màn đang mở
 * thay vì một cờ: StrictMode gắn rồi gỡ rồi gắn lại, hai màn chồng nhau cũng không làm nhãn hiện sai.
 */
let hiddenBy = 0;
const listeners = new Set<() => void>();
const notify = () => listeners.forEach((listener) => listener());

const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => listeners.delete(listener);
};
const isHidden = () => hiddenBy > 0;

export const useApiEnvironmentBadgeHidden = () =>
  useSyncExternalStore(subscribe, isHidden, isHidden);

/** Gọi trong màn hình cần ẩn nhãn: ẩn khi màn hình mở, tự hiện lại khi đóng. */
export const useHideApiEnvironmentBadge = () => {
  useEffect(() => {
    hiddenBy += 1;
    notify();
    return () => {
      hiddenBy = Math.max(0, hiddenBy - 1);
      notify();
    };
  }, []);
};
