// Các ô nhập của form thêm suất: phim, phòng, nhiều giờ, giá vé, U22 và bán online.
import { CheckCircleFilled, WarningFilled } from "@ant-design/icons";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { cn, formatNumber } from "@renderer/lib/utils";
import type { PlanScreeningPriceMode } from "@shared/types";
import { Alert, Button, Checkbox, InputNumber, Segmented, Select } from "antd";
import { useState } from "react";
import type { Composer } from "../../hooks/useComposer";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import {
  formatDay,
  formatMinutes,
  formatRange,
  parseTime,
  roomShort,
  searchOption,
  type PlannedSlot
} from "../../lib/schedule";
import { SEAT_LABELS, SEAT_ORDER } from "../../lib/screeningPrice";
import PlanPriceBreakdown from "../tabScheduling/PlanPriceBreakdown";
import { getPlanPricingReason } from "../tabScheduling/planPricing";

/** Ô nhập nhiều giờ: gõ "9h, 11h30 1400" rồi Enter. */
export const TimesInput = ({
  value,
  onChange
}: {
  value: number[];
  onChange: (value: number[]) => void;
}) => {
  const { message } = useAntdApp();
  return (
    <Select
      mode="tags"
      className="w-full"
      open={false}
      suffixIcon={null}
      placeholder="Ví dụ: 9h, 11h30, 1400"
      tokenSeparators={[",", " ", ";"]}
      value={value.map(formatMinutes)}
      onChange={(texts: string[]) => {
        const parsed = texts.map((text) => ({ text, minutes: parseTime(text) }));
        const bad = parsed.filter((item) => item.minutes === null).map((item) => item.text);
        if (bad.length) message.warning(`Không đọc được giờ: ${bad.join(", ")}`);
        onChange(
          [
            ...new Set(parsed.flatMap((item) => (item.minutes === null ? [] : [item.minutes])))
          ].sort((left, right) => left - right)
        );
      }}
    />
  );
};

export const Field = ({ label, children }: { label: string; children: React.ReactNode }) => (
  <div className="flex flex-col gap-1">
    <span className="text-xs text-(--ant-color-text-secondary)">{label}</span>
    {children}
  </div>
);

export const FilmSelect = ({
  ws,
  value,
  onChange,
  autoFocus
}: {
  ws: PlanWorkspace;
  value?: number;
  onChange: (value: number) => void;
  autoFocus?: boolean;
}) => (
  <Select
    className="w-full"
    autoFocus={autoFocus}
    placeholder="Chọn phim"
    value={value}
    onChange={onChange}
    showSearch={searchOption}
    popupMatchSelectWidth={340}
    options={ws.films.map((film) => ({
      value: film.filmId,
      title: film.film?.filmName,
      label: (
        <span className="flex items-center gap-2">
          <span
            className="h-3.5 w-1 shrink-0 rounded-full"
            style={{ background: ws.colorOf(film.filmId) }}
          />
          <span className="truncate">{film.film?.filmName}</span>
          <span className="ml-auto shrink-0 text-xs opacity-65">
            {film.film?.versionCode} · {film.film?.duration}′
          </span>
        </span>
      )
    }))}
  />
);

export const PriceSection = ({
  composer,
  compact
}: {
  composer: Composer;
  /** Dùng trong popover: chi tiết phụ thu chỉ mở khi cần để khung không cao quá màn hình. */
  compact?: boolean;
}) => {
  const [showDetail, setShowDetail] = useState(false);
  const { firstPricing, priceMode } = composer;
  const codes = SEAT_ORDER.filter((code) => firstPricing?.pricings[code] !== undefined);
  const isMulti = composer.planned.length > 1;
  const reason = isMulti ? null : getPlanPricingReason(firstPricing);
  return (
    <div className="flex flex-col gap-1.5">
      {composer.pricingError && <Alert type="error" showIcon title={composer.pricingError} />}
      <Segmented<PlanScreeningPriceMode>
        block
        size="small"
        value={priceMode}
        onChange={composer.setPriceMode}
        options={[
          { value: "LIST", label: "Giá bảng" },
          { value: "MANUAL", label: "Nhập tay" },
          { value: "UNIFORM", label: "Đồng giá" }
        ]}
      />
      {priceMode === "UNIFORM" ? (
        <InputNumber<number>
          className="w-full"
          min={0}
          step={5000}
          placeholder="Giá áp dụng cho mọi loại ghế"
          value={composer.uniformPrice}
          onChange={(value) => composer.setUniformPrice(value ?? undefined)}
          formatter={(value) => (value ? Number(value).toLocaleString("en-US") : "")}
          parser={(value) => Number((value ?? "").replace(/[^\d]/g, ""))}
          suffix="đ"
        />
      ) : (
        codes.length > 0 && (
          <div className="grid grid-cols-3 gap-2">
            {codes.map((code) =>
              priceMode === "MANUAL" ? (
                <Field key={code} label={`${SEAT_LABELS[code] ?? code} (${code})`}>
                  <InputNumber<number>
                    className="w-full"
                    min={0}
                    step={5000}
                    controls={false}
                    value={composer.manualPrices[code] ?? firstPricing?.pricings[code]}
                    onChange={(value) =>
                      composer.setManualPrices((prices) => ({
                        ...prices,
                        [code]: value ?? undefined
                      }))
                    }
                    formatter={(value) => (value ? Number(value).toLocaleString("en-US") : "")}
                    parser={(value) => Number((value ?? "").replace(/[^\d]/g, ""))}
                  />
                </Field>
              ) : (
                <div key={code} className="flex flex-col">
                  <span className="text-xs text-(--ant-color-text-secondary)">
                    {SEAT_LABELS[code] ?? code}
                  </span>
                  <span className="text-sm font-medium tabular-nums">
                    {isMulti
                      ? summarizePrices(composer.prices.map((item) => item?.pricings[code]))
                      : formatNumber(firstPricing!.pricings[code])}
                  </span>
                </div>
              )
            )}
          </div>
        )
      )}
      {reason && priceMode !== "UNIFORM" && (
        <span className="text-xs text-(--ant-color-text-secondary)">{reason}</span>
      )}
      {compact && !showDetail && priceMode === "LIST" && firstPricing && (
        <Button
          type="link"
          size="small"
          className="self-start px-0! text-xs!"
          onClick={() => setShowDetail(true)}
        >
          Chi tiết giá
        </Button>
      )}
      {!isMulti && priceMode === "LIST" && firstPricing && (!compact || showDetail) && (
        <div className="text-xs">
          <PlanPriceBreakdown pricing={firstPricing} />
        </div>
      )}
      {priceMode === "MANUAL" && isMulti && (
        <span className="text-xs text-(--ant-color-text-secondary)">
          Giá nhập tay áp dụng cho cả {composer.planned.length} suất.
        </span>
      )}
    </div>
  );
};

const summarizePrices = (values: (number | undefined)[]) => {
  const known = values.filter((value): value is number => value !== undefined);
  if (!known.length) return "…";
  const min = Math.min(...known);
  const max = Math.max(...known);
  return min === max ? formatNumber(min) : `${min / 1000}k–${max / 1000}k`;
};

export const U22AndOnline = ({ composer }: { composer: Composer }) => (
  <div className="flex flex-col gap-1">
    <div className="flex flex-wrap gap-x-5 gap-y-1">
      <Checkbox
        checked={composer.online}
        onChange={(event) => composer.setOnline(event.target.checked)}
      >
        Bán online
      </Checkbox>
      {composer.u22.visible && (
        <Checkbox
          checked={composer.u22.checked}
          disabled={composer.u22.disabled}
          onChange={(event) => composer.setU22Choice(event.target.checked)}
        >
          Áp dụng ưu đãi U22
        </Checkbox>
      )}
    </div>
    {composer.planned.length === 1 && composer.u22.reason && (
      <span className="text-xs text-(--ant-color-text-secondary)">{composer.u22.reason}</span>
    )}
    {composer.planned.length > 1 && composer.blockedU22 > 0 && (
      <span className="text-xs text-(--ant-color-text-secondary)">
        {composer.blockedU22} suất rơi vào ngày lễ hoặc ngày không áp ưu đãi: tự tắt U22.
      </span>
    )}
  </div>
);

export const SlotPreview = ({
  ws,
  planned,
  className
}: {
  ws: PlanWorkspace;
  planned: PlannedSlot[];
  className?: string;
}) => {
  const conflicts = planned.filter((slot) => slot.conflict).length;
  if (!planned.length) return null;
  return (
    <div className={cn("flex min-h-0 flex-col gap-1", className)}>
      <div className="text-xs text-(--ant-color-text-secondary)">
        {planned.length} suất
        {conflicts > 0 && (
          <span className="text-(--ant-color-error)"> · {conflicts} trùng giờ, sẽ bỏ qua</span>
        )}
      </div>
      <div className="min-h-0 overflow-y-auto rounded-md border border-(--ant-color-border-secondary)">
        {planned.map((slot) => (
          <div
            key={slot.key}
            className="flex items-start gap-2 border-b border-(--ant-color-border-secondary) px-2 py-1 text-xs last:border-b-0"
          >
            {slot.conflict ? (
              <WarningFilled className="mt-0.5 text-(--ant-color-error)" />
            ) : (
              <CheckCircleFilled className="mt-0.5 text-(--ant-color-success)" />
            )}
            <span className="min-w-0 flex-1 tabular-nums">
              {formatDay(slot.date)} ·{" "}
              {roomShort(ws.rooms.find((room) => room.id === slot.roomId)?.name ?? "")} ·{" "}
              {formatRange(slot.start, slot.end)}
              {slot.conflict && (
                <span className="block text-(--ant-color-error)">
                  Trùng với {slot.conflict.label}
                </span>
              )}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
};

/** Chọn phòng bằng dãy nút: số phòng ít và cố định, không cần danh sách xổ xuống che các ô bên dưới. */
export const RoomPicker = ({
  ws,
  value,
  onChange
}: {
  ws: PlanWorkspace;
  value: number[];
  onChange: (value: number[]) => void;
}) => {
  const all = value.length === ws.rooms.length;
  const cell =
    "h-7 cursor-pointer rounded-md border text-xs tabular-nums transition-colors hover:border-primary";
  return (
    <div className="grid grid-cols-6 gap-1">
      {ws.rooms.map((room) => {
        const checked = value.includes(room.id);
        return (
          <button
            key={room.id}
            type="button"
            title={room.name}
            aria-pressed={checked}
            onClick={() =>
              onChange(checked ? value.filter((id) => id !== room.id) : [...value, room.id])
            }
            className={cn(
              cell,
              checked
                ? "border-primary bg-primary font-semibold text-white"
                : "border-app-border text-app-text"
            )}
          >
            {roomShort(room.name)}
          </button>
        );
      })}
      <button
        type="button"
        onClick={() => onChange(all ? [] : ws.rooms.map((room) => room.id))}
        className={cn(cell, "border-dashed border-app-border text-(--ant-color-text-secondary)")}
      >
        {all ? "Bỏ hết" : "Tất cả"}
      </button>
    </div>
  );
};
