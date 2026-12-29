import { cn } from "@renderer/lib/utils";
import { DEFAULT_TRAY_WIDTH, usePlanDeskStore } from "@renderer/store/planDesk.store";
import { Splitter } from "antd";
import { useLayoutEffect, useRef, useState, type ReactNode } from "react";

/** Bề rộng khi khay phim đang ẩn: vừa nút "Hiện khay phim" và khoảng cách tới lịch. */
const COLLAPSED_WIDTH = 38;
const MIN_WIDTH = 200;
const FADE = "transition-[opacity,visibility] duration-200 ease-out motion-reduce:transition-none";

/**
 * Khay phim và lịch, kéo vạch giữa để đổi bề rộng, bấm đúp để về mặc định. Bề rộng đang kéo nằm ở đây nên lịch (hàng
 * trăm suất) không phải render lại theo từng nhịp chuột.
 */
const TraySplit = ({
  open,
  tray,
  collapsed,
  children
}: {
  open: boolean;
  tray: ReactNode;
  /** Phần thay cho khay khi đang ẩn. */
  collapsed: ReactNode;
  children: ReactNode;
}) => {
  const { trayWidth, setTrayWidth } = usePlanDeskStore();
  const [width, setWidth] = useState(trayWidth);
  const [dragging, setDragging] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  const [boxWidth, setBoxWidth] = useState(0);
  useLayoutEffect(() => {
    const element = box.current!;
    const measure = () => setBoxWidth(element.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  // `max` của Splitter chỉ chặn lúc kéo: bề rộng lưu từ màn lớn phải tự thu lại ở cửa sổ nhỏ, không thì che mất lịch.
  const shown = boxWidth ? Math.max(MIN_WIDTH, Math.min(width, boxWidth / 2)) : width;
  return (
    <div ref={box} className="flex min-h-0 flex-1">
      <Splitter
        className="min-w-0 flex-1"
        onResizeStart={() => setDragging(true)}
        onResize={([size]) => setWidth(size)}
        onResizeEnd={([size]) => {
          setDragging(false);
          setTrayWidth(Math.round(size));
        }}
        onDraggerDoubleClick={() => {
          setWidth(DEFAULT_TRAY_WIDTH);
          setTrayWidth(DEFAULT_TRAY_WIDTH);
        }}
      >
        <Splitter.Panel
          size={open ? shown : COLLAPSED_WIDTH}
          min={open ? MIN_WIDTH : COLLAPSED_WIDTH}
          max="50%"
          resizable={open}
          className={cn(
            // Nới 6px phía trên cho hiệu ứng bấm của nút "Thêm" khỏi bị khung cắt mất.
            "relative -mt-1.5 overflow-hidden! pt-1.5 pr-1.5",
            // Đang kéo thì vạch phải theo sát chuột, không chuyển động trễ.
            !dragging &&
              "transition-[flex-basis] duration-200 ease-out motion-reduce:transition-none"
          )}
        >
          {/* Giữ nguyên bề rộng khi khay thu lại để tên phim không xuống dòng liên tục trong lúc chuyển động. */}
          <div
            inert={!open}
            className={cn("h-full", FADE, !open && "invisible opacity-0")}
            style={{ minWidth: shown - 6 }}
          >
            {tray}
          </div>
          <div
            inert={open}
            className={cn("absolute top-1.5 bottom-0 left-0", FADE, open && "invisible opacity-0")}
          >
            {collapsed}
          </div>
        </Splitter.Panel>
        <Splitter.Panel className="overflow-hidden! pl-1.5">{children}</Splitter.Panel>
      </Splitter>
    </div>
  );
};

export default TraySplit;
