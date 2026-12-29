import { cn } from "@renderer/lib/utils";
import { Button, DatePicker, Tooltip } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { CalendarPlus } from "lucide-react";
import { useRef, useState } from "react";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";

/** Thêm ngày chiếu cho kế hoạch. Lịch mở tới khi bấm ra ngoài để thêm liền nhiều ngày. */
const AddDayButton = ({
  ws,
  onAdded,
  labeled
}: {
  ws: PlanWorkspace;
  onAdded: (date: string) => void;
  /** Có chữ, dùng khi kế hoạch chưa có ngày nào; không thì là nút biểu tượng cuối dải ngày. */
  labeled?: boolean;
}) => {
  const [open, setOpen] = useState(false);
  const justPicked = useRef(false);
  const lastDay = ws.days[ws.days.length - 1];
  return (
    <Tooltip title={labeled || open ? undefined : "Thêm ngày chiếu"}>
      <span className="group relative inline-flex shrink-0 rounded-md focus-within:ring-2 focus-within:ring-primary/30">
        <Button
          tabIndex={-1}
          aria-hidden
          type={labeled ? "primary" : "default"}
          icon={<CalendarPlus className={labeled ? "size-4" : "size-4.5"} />}
          className={cn(
            !labeled && "h-12! w-11! group-hover:border-primary! group-hover:text-primary!"
          )}
        >
          {labeled && "Thêm ngày chiếu"}
        </Button>
        {/* Ô chọn ngày trong suốt phủ kín nút. */}
        <DatePicker
          value={null}
          allowClear={false}
          inputReadOnly
          // Mở ở tháng của ngày cuối trong kế hoạch.
          defaultPickerValue={
            lastDay && !dayjs(lastDay).isBefore(dayjs()) ? dayjs(lastDay) : dayjs()
          }
          open={open}
          onOpenChange={(next) => {
            const isPick = justPicked.current;
            justPicked.current = false;
            if (next || !isPick) setOpen(next);
          }}
          disabledDate={(day) =>
            day.isBefore(dayjs(), "day") || ws.days.includes(day.format("YYYY-MM-DD"))
          }
          onChange={(value: Dayjs | null) => {
            if (!value) return;
            justPicked.current = true;
            const date = value.format("YYYY-MM-DD");
            ws.addDays([date]);
            onAdded(date);
          }}
          aria-label="Thêm ngày chiếu"
          className="absolute! inset-0 size-full opacity-0 [&_input]:cursor-pointer!"
        />
      </span>
    </Tooltip>
  );
};

export default AddDayButton;
