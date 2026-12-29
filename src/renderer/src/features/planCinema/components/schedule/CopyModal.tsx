import { cn } from "@renderer/lib/utils";
import { Alert, Checkbox, DatePicker, Modal } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { formatDay, planSlots, type Screening, type SlotDraft } from "../../lib/schedule";

/** Sao chép suất sang một hoặc nhiều ngày; xem trước số suất thêm được và số suất trùng giờ. */
const CopyModal = ({
  ws,
  scheduler,
  items,
  onClose
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  items: Screening[] | null;
  onClose: () => void;
}) => {
  const [targets, setTargets] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const sources = [...new Set((items ?? []).map((item) => item.date))].sort();
  const candidates = ws.days.filter((day) => !(sources.length === 1 && day === sources[0]));
  const draftsOf = (day: string): SlotDraft[] =>
    (items ?? [])
      .filter((item) => ws.slotFilms.has(item.filmId))
      .map((item) => ({
        filmId: item.filmId,
        roomId: item.roomId,
        date: day,
        start: item.start,
        online: item.online
      }));
  const drafts = targets.flatMap(draftsOf);
  const planned = planSlots(drafts, ws.slotFilms, ws.busy);
  const conflicts = planned.filter((slot) => slot.conflict).length;
  const close = () => {
    setTargets([]);
    onClose();
  };
  return (
    <Modal
      open={Boolean(items)}
      title={
        sources.length === 1
          ? `Sao chép ${items?.length} suất ngày ${formatDay(sources[0])}`
          : `Sao chép ${items?.length ?? 0} suất`
      }
      okText={
        targets.length ? `Sao chép ${planned.length - conflicts} suất` : "Chọn ngày để sao chép"
      }
      okButtonProps={{ disabled: planned.length === conflicts, loading: saving }}
      onCancel={close}
      onOk={async () => {
        setSaving(true);
        const count = await scheduler.create(drafts);
        setSaving(false);
        if (count) close();
      }}
    >
      <div className="space-y-3">
        <div>Sao chép sang các ngày:</div>
        <div className="grid grid-cols-4 gap-2">
          {candidates.map((day) => {
            const existing = ws.screenings.filter((item) => item.date === day).length;
            const checked = targets.includes(day);
            return (
              <button
                key={day}
                type="button"
                onClick={() =>
                  setTargets((list) =>
                    checked ? list.filter((item) => item !== day) : [...list, day]
                  )
                }
                className={cn(
                  "flex cursor-pointer items-start gap-2 rounded-md border px-2 py-1.5 text-left",
                  checked ? "border-primary bg-primary/10 dark:bg-primary/30" : "border-app-border"
                )}
              >
                <Checkbox checked={checked} tabIndex={-1} />
                <span className="text-sm leading-5">
                  {formatDay(day)}
                  <span className="block text-xs text-(--ant-color-text-secondary)">
                    {existing ? `Đã có ${existing}` : "Trống"}
                  </span>
                </span>
              </button>
            );
          })}
        </div>
        <DatePicker
          multiple
          className="w-full [&_.ant-picker-selection-placeholder]:leading-5.5"
          format="DD/MM/YYYY"
          placeholder="Hoặc chọn ngày ngoài kế hoạch"
          value={targets.filter((day) => !candidates.includes(day)).map((day) => dayjs(day))}
          onChange={(value) =>
            setTargets((list) => [
              ...list.filter((day) => candidates.includes(day)),
              ...(value ?? []).map((day) => day.format("YYYY-MM-DD"))
            ])
          }
        />
        {conflicts > 0 && (
          <Alert
            type="warning"
            showIcon
            title={`${conflicts} suất trùng giờ với suất đã có, sẽ được bỏ qua.`}
          />
        )}
        <div className="text-xs text-(--ant-color-text-secondary)">
          Giá vé lấy theo bảng giá của ngày mới, kể cả suất đang nhập tay hoặc Đồng giá. Trạng thái
          bán online giữ nguyên.
        </div>
      </div>
    </Modal>
  );
};

export default CopyModal;
