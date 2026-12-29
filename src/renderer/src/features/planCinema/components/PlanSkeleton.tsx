// Khung chờ của màn, đúng vị trí và kích thước các phần của tab Xếp lịch để nội dung hiện ra không làm xê dịch bố cục.
import { cn } from "@renderer/lib/utils";
import { usePlanDeskStore } from "@renderer/store/planDesk.store";

const Bar = ({ className, style }: { className?: string; style?: React.CSSProperties }) => (
  <span
    className={cn("block shrink-0 rounded-sm bg-(--ant-color-fill-secondary)", className)}
    style={style}
  />
);
const PULSE = "animate-pulse motion-reduce:animate-none";

/** Trạng thái, người lập, ngày lập… và nút thao tác ở thanh trên cùng. */
export const PlanHeaderSkeleton = () => (
  <div aria-hidden className={cn("flex min-w-0 flex-1 items-center gap-3", PULSE)}>
    <Bar className="ml-1 h-5.5 w-28 rounded-full" />
    <div className="flex min-w-0 flex-1 overflow-hidden">
      {["w-16", "w-14", "w-24", "w-36"].map((width) => (
        <div
          key={width}
          className="flex h-8 shrink-0 flex-col justify-center gap-1.5 border-l border-app-border px-3"
        >
          <Bar className="h-2 w-10" />
          <Bar className={cn("h-2.5", width)} />
        </div>
      ))}
    </div>
    <Bar className="h-8 w-29.5 rounded-md" />
    <Bar className="h-8 w-8 rounded-md" />
  </div>
);

/** Vị trí các suất giả của một phòng (%, so le giữa các phòng). */
const blocksOf = (row: number) => {
  let left = 4 + ((row * 5) % 7);
  return Array.from({ length: 7 }, (_, index) => {
    const width = 9 + ((row * 3 + index * 5) % 4);
    const block = { left, width };
    left += width + 2 + ((row + index) % 2);
    return block;
  }).filter((block) => block.left + block.width < 100);
};

export const PlanDeskSkeleton = ({ rooms }: { rooms: number }) => {
  const trayWidth = usePlanDeskStore((state) => state.trayWidth);
  return (
    <div
      role="status"
      aria-label="Đang tải kế hoạch"
      className={cn("flex min-h-0 flex-1 flex-col gap-2.5", PULSE)}
    >
      <div className="flex h-8 shrink-0 items-center justify-between gap-6">
        <Bar className="h-8 w-105 rounded-md" />
        <div className="flex shrink-0 gap-3">
          <Bar className="h-8 w-29.5 rounded-md" />
          <Bar className="h-8 w-39 rounded-md" />
        </div>
      </div>
      <div className="flex min-h-12 shrink-0 items-start justify-between gap-6 pb-1">
        <div className="flex min-w-0 gap-1.5 overflow-hidden">
          {Array.from({ length: 7 }, (_, index) => (
            <div
              key={index}
              className="flex h-12 w-21 shrink-0 flex-col justify-center gap-2 rounded-md border border-app-border px-3"
            >
              <Bar className="h-2.5 w-14" />
              <Bar className="h-2 w-9" />
            </div>
          ))}
        </div>
        <Bar className="mt-2 h-8 w-16 rounded-md" />
      </div>
      <div className="flex min-h-0 flex-1">
        <div
          className="flex shrink-0 flex-col gap-2 overflow-hidden"
          style={{ width: trayWidth - 6, minWidth: 194, maxWidth: "calc(50% - 6px)" }}
        >
          <div className="flex h-8 shrink-0 items-center justify-between">
            <Bar className="ml-1 h-3.5 w-24" />
            <Bar className="h-8 w-23 rounded-md" />
          </div>
          <div className="min-h-0 flex-1 overflow-hidden">
            {Array.from({ length: 14 }, (_, index) => (
              <div
                key={index}
                className="mb-1 flex h-11.5 items-center gap-2 rounded-md border border-(--ant-color-border-secondary) px-2"
              >
                <Bar className="h-8 w-1 rounded-full" />
                <div className="flex min-w-0 flex-1 flex-col gap-2">
                  <Bar className="h-2.5" style={{ width: `${52 + ((index * 17) % 40)}%` }} />
                  <Bar className="h-2 w-16" />
                </div>
              </div>
            ))}
          </div>
        </div>
        <div className="ml-3 flex min-w-0 flex-1 flex-col overflow-hidden rounded-md border border-app-border">
          <div className="h-6 shrink-0 border-b border-app-border" />
          {Array.from({ length: rooms || 11 }, (_, row) => (
            <div
              key={row}
              className="flex min-h-10 flex-1 border-b border-(--ant-color-border-secondary) last:border-b-0"
            >
              <div className="flex w-20 shrink-0 flex-col justify-center gap-1.5 border-r border-app-border px-2">
                <Bar className="h-2.5 w-12" />
                <Bar className="h-2 w-8" />
              </div>
              <div className="relative flex-1">
                {blocksOf(row).map((block) => (
                  <Bar
                    key={block.left}
                    className="absolute inset-y-0.5 rounded-md bg-(--ant-color-fill-tertiary)"
                    style={{ left: `${block.left}%`, width: `${block.width}%` }}
                  />
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};
