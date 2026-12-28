import { CalendarOutlined, CopyOutlined, DeleteOutlined, MoreOutlined } from "@ant-design/icons";
import { cn } from "@renderer/lib/utils";
import { Button, DatePicker, Dropdown, Tooltip } from "antd";
import type { Dayjs } from "dayjs";
import { useMemo } from "react";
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
  const days = date && !ws.days.includes(date) ? [...ws.days, date].sort() : ws.days;

  return (
    <div className="flex h-11 min-w-0 items-center gap-1.5">
      <div className="flex h-full min-w-0 gap-1 overflow-x-auto" role="tablist">
        {allowAll && (
          <button
            type="button"
            role="tab"
            aria-selected={date === null}
            onClick={() => onChange(null)}
            className={cn(
              // Đứng sau các ngày để thẻ ngày không xê dịch khi đổi chế độ xem.
              "order-last h-full shrink-0 cursor-pointer rounded-md border px-3 text-left text-xs",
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
                  "h-full min-w-19 shrink-0 cursor-pointer rounded-md border px-2 text-left text-xs",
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
          className="relative size-11 shrink-0 justify-center p-0! [&_.ant-picker-input]:static! [&_.ant-picker-input]:w-auto! [&_.ant-picker-suffix]:m-0! [&_.ant-picker-suffix]:text-base! [&_.ant-picker-suffix]:text-app-text! [&_input]:absolute! [&_input]:inset-0 [&_input]:size-full! [&_input]:cursor-pointer! [&_input]:opacity-0"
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
            className="size-11!"
            icon={<MoreOutlined />}
            aria-label="Thao tác với ngày đang chọn"
          />
        </Dropdown>
      )}
    </div>
  );
};

export default DayStrip;
