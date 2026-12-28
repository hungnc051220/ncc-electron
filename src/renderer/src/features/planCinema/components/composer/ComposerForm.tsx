import { Button, DatePicker, InputNumber } from "antd";
import dayjs from "dayjs";
import { useComposer, type ComposerInitial } from "../../hooks/useComposer";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import {
  Field,
  FilmSelect,
  PriceSection,
  RoomPicker,
  SlotPreview,
  TimesInput,
  U22AndOnline
} from "./ComposerFields";
import StalePriceModal from "./StalePriceModal";

/** Form thêm suất hàng loạt. */
const ComposerForm = ({
  ws,
  scheduler,
  initial
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  initial?: ComposerInitial;
}) => {
  const composer = useComposer(ws, scheduler, initial);
  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {/* Chỉ phần nhập cuộn khi màn hình thấp, nút Thêm luôn nhìn thấy. */}
      <div className="flex min-h-0 flex-col gap-3 overflow-y-auto *:shrink-0">
        <Field label="Phim">
          <FilmSelect ws={ws} value={composer.filmId} onChange={composer.setFilmId} />
        </Field>
        <Field label="Ngày chiếu">
          <DatePicker
            multiple
            maxTagCount="responsive"
            format="DD/MM/YYYY"
            className="w-full"
            placeholder="Chọn một hoặc nhiều ngày"
            defaultPickerValue={dayjs(composer.dates[0] ?? ws.days[0])}
            value={composer.dates.map((date) => dayjs(date))}
            onChange={(value) =>
              composer.setDates((value ?? []).map((day) => day.format("YYYY-MM-DD")))
            }
          />
        </Field>
        <Field label="Phòng chiếu">
          <RoomPicker ws={ws} value={composer.roomIds} onChange={composer.setRoomIds} />
        </Field>
        <Field label="Giờ bắt đầu">
          <TimesInput value={composer.times} onChange={composer.setTimes} />
        </Field>
        <div className="flex items-center gap-2 text-sm">
          <InputNumber
            size="small"
            min={1}
            max={8}
            className="w-14"
            value={composer.chain}
            onChange={(value) => composer.setChain(value ?? 1)}
            aria-label="Số suất liên tiếp"
          />
          suất liên tiếp, nghỉ
          <InputNumber
            size="small"
            min={5}
            max={60}
            step={5}
            className="w-14"
            value={composer.gap}
            onChange={(value) => composer.setGap(value ?? 15)}
            aria-label="Phút nghỉ giữa hai suất"
          />
          phút
        </div>
        <U22AndOnline composer={composer} />
        <Field label="Giá vé">
          <PriceSection composer={composer} />
        </Field>
        <SlotPreview ws={ws} planned={composer.planned} className="max-h-44" />
      </div>
      <Button
        type="primary"
        block
        className="shrink-0"
        loading={composer.saving}
        disabled={Boolean(composer.reasonMissing)}
        onClick={() => void composer.submit()}
      >
        {composer.reasonMissing ?? `Thêm ${composer.valid.length} suất chiếu`}
      </Button>
      <StalePriceModal details={composer.stale} onClose={composer.closeStale} />
    </div>
  );
};

export default ComposerForm;
