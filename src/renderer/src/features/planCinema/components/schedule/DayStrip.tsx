import { CalendarOutlined, CopyOutlined, DeleteOutlined, MoreOutlined } from "@ant-design/icons";
import { cn } from "@renderer/lib/utils";
import { Button, DatePicker, Dropdown, Tooltip } from "antd";
import type { Dayjs } from "dayjs";
import { useEffect, useMemo, useRef } from "react";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { dayBadge, formatDay } from "../../lib/schedule";

/** Dải ngày: chuyển ngày một chạm, thấy ngay ngày nào đã xếp, ngày nào trống, ngày lễ, ngày có suất trùng. */
const DayStrip = ({
  ws,
  date,
  onChange,
  allowAll,
  onCopyDay,
  onClearDay
}: {
  ws: PlanWorkspace;
  date: string | null;
  onChange: (date: string | null) => void;
  /** Thêm thẻ "Tất cả" (Danh sách suất). */
  allowAll?: boolean;
  onCopyDay: () => void;
  onClearDay: () => void;
}) => {
  const stats = useMemo(() => {
    const map = new Map<string, { count: number; conflicts: number }>();
    ws.screenings.forEach((item) => {
      const stat = map.get(item.date) ?? { count: 0, conflicts: 0 };
      stat.count += 1;
      if (item.conflictWith) stat.conflicts += 1;
      map.set(item.date, stat);
    });
    return map;
  }, [ws.screenings]);
  const stripRef = useRef<HTMLDivElement>(null);
  // Kế hoạch dài: ngày đang chọn (mặc định là hôm nay) có thể nằm ngoài vùng nhìn thấy, đưa nó vào giữa dải.
  // Canh lại khi nhãn Lễ, Không ƯĐ tải xong (thẻ rộng ra) và khi dải hẹp lại (cảnh báo trùng hiện ra, đổi cỡ cửa sổ).
  useEffect(() => {
    const strip = stripRef.current;
    if (!strip) return;
    const reveal = () => {
      const tab = strip.querySelector<HTMLElement>('[aria-selected="true"]');
      if (!tab) return;
      const isVisible =
        tab.offsetLeft >= strip.scrollLeft &&
        tab.offsetLeft + tab.offsetWidth <= strip.scrollLeft + strip.clientWidth;
      if (!isVisible) strip.scrollLeft = tab.offsetLeft - (strip.clientWidth - tab.offsetWidth) / 2;
    };
    reveal();
    const observer = new ResizeObserver(reveal);
    observer.observe(strip);
    return () => observer.disconnect();
  }, [date, ws.dayInfo]);
  const days = date && !ws.days.includes(date) ? [...ws.days, date].sort() : ws.days;

  return (
    <div className="flex min-w-0 items-start gap-1.5">
      {/* Thẻ có chiều cao riêng để thanh cuộn ngang nằm bên dưới, không ép thấp thẻ. */}
      <div
        ref={stripRef}
        className="relative flex min-w-0 gap-1.5 overflow-x-auto pb-1"
        role="tablist"
      >
        {allowAll && (
          <button
            type="button"
            role="tab"
            aria-selected={date === null}
            onClick={() => onChange(null)}
            className={cn(
              // Đứng sau các ngày để thẻ ngày không xê dịch khi đổi chế độ xem.
              "order-last h-12 shrink-0 cursor-pointer rounded-md border px-3 text-left text-xs",
              date === null
                ? "border-primary bg-primary/10 font-semibold dark:bg-primary/30"
                : "border-app-border hover:border-primary"
            )}
          >
            Tất cả
            <span className="block font-normal text-(--ant-color-text-secondary)">
              {ws.screenings.length} suất
            </span>
          </button>
        )}
        {days.map((day) => {
          const stat = stats.get(day);
          const badge = dayBadge(ws.dayInfo.get(day));
          const selected = day === date;
          return (
            <Tooltip key={day} title={badge?.text}>
              <button
                type="button"
                role="tab"
                aria-selected={selected}
                onClick={() => onChange(day)}
                className={cn(
                  "h-12 min-w-21 shrink-0 cursor-pointer rounded-md border px-3 text-left text-xs",
                  selected
                    ? "border-primary bg-primary/10 dark:bg-primary/30"
                    : "border-app-border hover:border-primary",
                  !stat && !selected && "border-dashed"
                )}
              >
                <span className="flex items-center gap-1 text-[13px] leading-4 font-semibold whitespace-nowrap">
                  {formatDay(day)}
                  {badge && (
                    <span className="rounded-sm bg-(--ant-color-error-bg) px-1 text-[10px] leading-3.5 font-medium text-(--ant-color-error)">
                      {badge.short}
                    </span>
                  )}
                </span>
                <span
                  className={cn(
                    "leading-4 whitespace-nowrap text-(--ant-color-text-secondary)",
                    stat?.conflicts && "text-(--ant-color-error)"
                  )}
                >
                  {stat ? `${stat.count} suất` : "Trống"}
                  {stat?.conflicts ? `, ${stat.conflicts} trùng` : ""}
                </span>
              </button>
            </Tooltip>
          );
        })}
      </div>
      <Tooltip title="Chọn ngày khác">
        <DatePicker
          value={null}
          allowClear={false}
          onChange={(value: Dayjs | null) => value && onChange(value.format("YYYY-MM-DD"))}
          format="DD/MM/YYYY"
          placeholder=""
          aria-label="Chọn ngày khác"
          // Ô nhập trong suốt phủ kín nút, icon nằm đúng giữa; nút cao bằng thẻ ngày.
          className="relative h-12 w-11 shrink-0 justify-center p-0! [&_.ant-picker-input]:static! [&_.ant-picker-input]:w-auto! [&_.ant-picker-suffix]:m-0! [&_.ant-picker-suffix]:text-base! [&_.ant-picker-suffix]:text-app-text! [&_input]:absolute! [&_input]:inset-0 [&_input]:size-full! [&_input]:cursor-pointer! [&_input]:opacity-0"
          suffixIcon={<CalendarOutlined />}
        />
      </Tooltip>
      {date && (ws.can.update || ws.can.delete) && (
        <Dropdown
          trigger={["click"]}
          menu={{
            items: [
              ...(ws.can.update
                ? [
                    {
                      key: "copy",
                      icon: <CopyOutlined />,
                      label: `Sao chép ${formatDay(date)} sang ngày khác`,
                      disabled: !stats.get(date)
                    }
                  ]
                : []),
              ...(ws.can.delete
                ? [
                    {
                      key: "clear",
                      danger: true,
                      icon: <DeleteOutlined />,
                      label: `Xóa mọi suất ngày ${formatDay(date)}`,
                      disabled: !stats.get(date)
                    }
                  ]
                : [])
            ],
            onClick: ({ key }) => (key === "copy" ? onCopyDay() : onClearDay())
          }}
        >
          <Button
            className="h-12! w-11! shrink-0"
            icon={<MoreOutlined />}
            aria-label="Thao tác với ngày đang chọn"
          />
        </Dropdown>
      )}
    </div>
  );
};

export default DayStrip;
