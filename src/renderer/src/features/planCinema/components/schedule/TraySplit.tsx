import { cn } from "@renderer/lib/utils";
import { DEFAULT_TRAY_WIDTH, usePlanDeskStore } from "@renderer/store/planDesk.store";
import { Splitter } from "antd";
import { useState, type ReactNode } from "react";

/** Bề rộng khi khay phim đang ẩn: vừa nút "Hiện khay phim" và khoảng cách tới lịch. */
const COLLAPSED_WIDTH = 38;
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
  return (
    <Splitter
      className="@container min-h-0 flex-1"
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
        size={open ? width : COLLAPSED_WIDTH}
        min={open ? 200 : COLLAPSED_WIDTH}
        max="50%"
        resizable={open}
        className={cn(
          // Nới 6px phía trên cho hiệu ứng bấm của nút "Thêm" khỏi bị khung cắt mất.
          "relative -mt-1.5 overflow-hidden! pt-1.5 pr-1.5",
          // Đang kéo thì vạch phải theo sát chuột, không chuyển động trễ.
          !dragging && "transition-[flex-basis] duration-200 ease-out motion-reduce:transition-none"
        )}
      >
        {/* Giữ nguyên bề rộng khi khay thu lại để tên phim không xuống dòng liên tục trong lúc chuyển động. */}
        <div
          inert={!open}
          className={cn("h-full", FADE, !open && "invisible opacity-0")}
          style={{ minWidth: `calc(min(${width}px, 50cqw) - 6px)` }}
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
  );
};

export default TraySplit;
