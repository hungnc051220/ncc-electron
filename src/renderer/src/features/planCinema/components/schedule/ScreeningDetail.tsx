import { DeleteOutlined } from "@ant-design/icons";
import { formatNumber } from "@renderer/lib/utils";
import { Alert, Button, DatePicker, Descriptions, InputNumber, Select, Switch, Tag } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { formatEnd, formatRange, type Screening, type SlotDraft } from "../../lib/schedule";
import { pricesOf, SEAT_LABELS, storedPriceModeOf } from "../../lib/screeningPrice";
import VersionTag from "../films/VersionTag";
import ScreeningU22PolicyCell from "../tabScheduling/ScreeningU22PolicyCell";

const PRICE_MODE_LABELS = { LIST: "Giá bảng", MANUAL: "Nhập tay", UNIFORM: "Đồng giá" } as const;

/** Chi tiết một suất: xem đủ thông tin và sửa ngay giờ, phòng, ngày. */
const ScreeningDetail = ({
  ws,
  scheduler,
  item,
  onDeleted
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  item: Screening;
  onDeleted?: () => void;
}) => {
  const [draft, setDraft] = useState<Partial<SlotDraft>>({});
  const [saving, setSaving] = useState(false);
  const editable = ws.can.update && !item.isPastDay;
  const start = draft.start ?? item.start;
  const changed = Object.entries(draft).some(
    ([key, value]) => value !== item[key as "start" | "roomId" | "date"]
  );
  const mode = storedPriceModeOf(item.raw);
  return (
    <div className="flex flex-col gap-3">
      <div className="flex items-start gap-2">
        <span
          className="mt-0.5 h-9 w-1 shrink-0 rounded-full"
          style={{ background: ws.colorOf(item.filmId) }}
        />
        <div className="min-w-0 flex-1">
          <div className="text-sm leading-5 font-semibold">{item.filmName}</div>
          <div className="text-xs text-(--ant-color-text-secondary)">
            {item.duration} phút · Suất #{item.id}
          </div>
        </div>
        <VersionTag code={item.versionCode} />
      </div>
      {item.conflictWith && (
        <Alert
          type="error"
          showIcon
          title={`Trùng giờ với ${item.conflictWith.filmName} (${formatRange(item.conflictWith.start, item.conflictWith.end)})`}
        />
      )}
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-xs text-(--ant-color-text-secondary)">
          Ngày chiếu
          <DatePicker
            allowClear={false}
            disabled={!editable}
            format="DD/MM/YYYY"
            value={dayjs(draft.date ?? item.date)}
            onChange={(value) =>
              value && setDraft((current) => ({ ...current, date: value.format("YYYY-MM-DD") }))
            }
          />
        </label>
        <label className="flex flex-col gap-1 text-xs text-(--ant-color-text-secondary)">
          Phòng chiếu
          <Select
            disabled={!editable}
            value={draft.roomId ?? item.roomId}
            onChange={(roomId) => setDraft((current) => ({ ...current, roomId }))}
            options={ws.rooms.map((room) => ({ value: room.id, label: room.name }))}
          />
        </label>
        <div className="flex flex-col gap-1 text-xs text-(--ant-color-text-secondary)">
          Bắt đầu
          <div className="flex items-center gap-1">
            <InputNumber
              disabled={!editable}
              min={0}
              max={23}
              controls={false}
              className="w-full"
              value={Math.floor(start / 60)}
              formatter={(value) => String(value ?? "").padStart(2, "0")}
              onChange={(hour) =>
                hour !== null &&
                setDraft((current) => ({ ...current, start: Number(hour) * 60 + (start % 60) }))
              }
              aria-label="Giờ"
            />
            :
            <InputNumber
              disabled={!editable}
              min={0}
              max={59}
              step={5}
              controls={false}
              className="w-full"
              value={start % 60}
              formatter={(value) => String(value ?? "").padStart(2, "0")}
              onChange={(minute) =>
                minute !== null &&
                setDraft((current) => ({
                  ...current,
                  start: Math.floor(start / 60) * 60 + Number(minute)
                }))
              }
              aria-label="Phút"
            />
          </div>
        </div>
        <div className="flex flex-col gap-1 text-xs text-(--ant-color-text-secondary)">
          Kết thúc
          <span className="flex h-8 items-center text-sm text-app-text tabular-nums">
            {formatEnd(start + item.duration)}
          </span>
        </div>
      </div>
      {changed && (
        <div className="flex gap-2">
          <Button
            type="primary"
            size="small"
            loading={saving}
            onClick={async () => {
              setSaving(true);
              if (await scheduler.move(item, draft)) setDraft({});
              setSaving(false);
            }}
          >
            Lưu thay đổi
          </Button>
          <Button size="small" onClick={() => setDraft({})}>
            Hủy
          </Button>
        </div>
      )}
      <Descriptions
        size="small"
        column={1}
        styles={{ label: { width: 92 } }}
        items={[
          {
            key: "price",
            label: "Giá vé",
            children: (
              <span className="flex flex-col">
                {pricesOf(item.raw).map((price) => (
                  <span key={price.code} className="tabular-nums">
                    {SEAT_LABELS[price.code] ?? price.code}: {formatNumber(price.amount)}
                  </span>
                ))}
              </span>
            )
          },
          // Suất cũ chưa ghi nguồn giá: không khẳng định là giá bảng hay nhập tay.
          ...(mode
            ? [
                {
                  key: "mode",
                  label: "Nguồn giá",
                  children: (
                    <Tag
                      variant="filled"
                      color={mode === "LIST" ? undefined : "gold"}
                      className="m-0"
                    >
                      {PRICE_MODE_LABELS[mode]}
                    </Tag>
                  )
                }
              ]
            : []),
          {
            key: "online",
            label: "Bán online",
            children: (
              <Switch
                size="small"
                checked={item.online}
                disabled={!ws.can.online || item.isPastDay}
                onChange={(online) => void scheduler.setOnline([item], online)}
              />
            )
          },
          ...(ws.rules?.schema.screeningPolicy
            ? [
                {
                  key: "u22",
                  label: "Ưu đãi U22",
                  children: (
                    <ScreeningU22PolicyCell
                      screening={item.raw}
                      canUpdate={ws.can.update}
                      canToggle={ws.rules?.ready === true}
                      day={ws.dayInfo.get(item.date)}
                      versionCode={item.versionCode || undefined}
                    />
                  )
                }
              ]
            : [])
        ]}
      />
      {ws.can.delete && !item.isPastDay && (
        <Button
          danger
          icon={<DeleteOutlined />}
          onClick={() => scheduler.confirmDelete([item], onDeleted)}
        >
          Xóa suất chiếu
        </Button>
      )}
    </div>
  );
};

export default ScreeningDetail;
