import { useEffect, useState } from "react";

/**
 * DevTools của cửa sổ hiện tại đang mở hay không (chỉ có ở `npm run dev` và bản cài DEV; bản Production luôn `false`).
 *
 * Khi DevTools mở, animation đóng/mở popup của antd có lúc không chạy: lớp `*-leave-active` / `*-appear-active` đã
 * gắn nhưng trình duyệt không tính lại style, không có `animationend`, và `@rc-component/dialog` không có thời hạn
 * (`motionDeadline`) cho Modal. Popup kẹt ở trạng thái chuyển động: mất overlay, `pointer-events: none` (không bấm
 * được), phải tắt app. `AntdProvider` tắt animation của antd trong lúc DevTools mở.
 */
export const useDevToolsOpened = () => {
  const [opened, setOpened] = useState(false);

  useEffect(() => {
    const api = window.api;
    if (!api?.onDevToolsStateChange || !api.isDevToolsOpened) return;

    let disposed = false;
    const unsubscribe = api.onDevToolsStateChange((next) => setOpened(next));
    api
      .isDevToolsOpened()
      .then((next) => {
        if (!disposed) setOpened(next);
      })
      .catch(() => undefined);

    return () => {
      disposed = true;
      unsubscribe();
    };
  }, []);

  return opened;
};
