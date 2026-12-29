// Kéo thả suất trên lịch ngày: bắt dính 5 phút, báo trùng giờ ngay trong lúc kéo.
import { useCallback, useEffect, useRef, useState } from "react";
import { blockLabel, findBlocking, snap, type Screening } from "../lib/schedule";
import type { PlanWorkspace } from "./usePlanWorkspace";

export type TimeRange = { from: number; to: number };
type DragSource = { kind: "move"; item: Screening } | { kind: "new"; filmId: number };
export type DragState = {
  source: DragSource;
  filmId: number;
  duration: number;
  /** Vị trí con trỏ (px, theo cửa sổ). */
  x: number;
  y: number;
  target: { roomId: number; start: number; blocked: string | null } | null;
};

/** Khung giờ hiển thị của lịch: 08:00–01:00, nới ra khi có suất nằm ngoài. */
export const rangeOf = (items: Screening[]): TimeRange => {
  const from = Math.min(8 * 60, ...items.map((item) => Math.floor(item.start / 60) * 60));
  const to = Math.max(25 * 60, ...items.map((item) => Math.ceil(item.end / 60) * 60));
  return { from, to };
};

const THRESHOLD = 4;

export const useScheduleDrag = ({
  ws,
  date,
  range,
  onMove,
  onCreate
}: {
  ws: PlanWorkspace;
  date?: string;
  range: TimeRange;
  onMove: (item: Screening, target: { roomId: number; start: number }) => void;
  onCreate: (filmId: number, target: { roomId: number; start: number }) => void;
}) => {
  const [drag, setDrag] = useState<DragState | null>(null);
  const session = useRef<{
    source: DragSource;
    filmId: number;
    duration: number;
    grab: number;
    originX: number;
    originY: number;
    active: boolean;
  } | null>(null);
  const latest = useRef({ ws, date, range, onMove, onCreate });
  useEffect(() => {
    latest.current = { ws, date, range, onMove, onCreate };
  });

  const resolve = useCallback((x: number, y: number) => {
    const current = session.current;
    if (!current) return null;
    const track = document
      .elementsFromPoint(x, y)
      .find((element): element is HTMLElement =>
        Boolean((element as HTMLElement).dataset?.trackRoom)
      );
    if (!track) return null;
    const { ws, date, range } = latest.current;
    if (!date) return null;
    const rect = track.getBoundingClientRect();
    const ratio = (x - rect.left) / rect.width;
    const raw = range.from + ratio * (range.to - range.from) - current.grab;
    const start = Math.min(24 * 60 - 5, Math.max(range.from, snap(raw)));
    const roomId = Number(track.dataset.trackRoom);
    const blocking = findBlocking(
      ws.busy,
      { date, roomId, start, end: start + current.duration },
      current.source.kind === "move" ? [current.source.item.id] : []
    );
    return {
      roomId,
      start,
      blocked: blocking ? blockLabel(blocking) : null
    };
  }, []);

  const begin = useCallback(
    (event: React.PointerEvent, source: DragSource, duration: number) => {
      if (event.button !== 0) return;
      const { range } = latest.current;
      const track = (event.currentTarget as HTMLElement).closest<HTMLElement>("[data-track-room]");
      let grab = duration / 2;
      if (source.kind === "move" && track) {
        const rect = track.getBoundingClientRect();
        const ratio = (event.clientX - rect.left) / rect.width;
        grab = range.from + ratio * (range.to - range.from) - source.item.start;
      } else if (source.kind === "new") grab = 0;
      session.current = {
        source,
        filmId: source.kind === "move" ? source.item.filmId : source.filmId,
        duration,
        grab,
        originX: event.clientX,
        originY: event.clientY,
        active: false
      };
      const move = (next: PointerEvent) => {
        const current = session.current;
        if (!current) return;
        if (
          !current.active &&
          Math.hypot(next.clientX - current.originX, next.clientY - current.originY) < THRESHOLD
        ) {
          return;
        }
        current.active = true;
        setDrag({
          source: current.source,
          filmId: current.filmId,
          duration: current.duration,
          x: next.clientX,
          y: next.clientY,
          target: resolve(next.clientX, next.clientY)
        });
      };
      const stop = () => {
        window.removeEventListener("pointermove", move);
        window.removeEventListener("pointerup", up);
        window.removeEventListener("keydown", cancel);
        session.current = null;
        setDrag(null);
      };
      const up = (next: PointerEvent) => {
        const current = session.current;
        const target = current?.active ? resolve(next.clientX, next.clientY) : null;
        if (current?.active) {
          // Chặn click sinh ra ngay sau khi thả để không mở nhầm ô thêm suất hoặc chi tiết suất.
          const swallow = (click: MouseEvent) => click.stopPropagation();
          window.addEventListener("click", swallow, { capture: true, once: true });
          setTimeout(() => window.removeEventListener("click", swallow, { capture: true }), 0);
        }
        stop();
        if (!current || !target) return;
        if (current.source.kind === "new") latest.current.onCreate(current.filmId, target);
        else if (
          target.roomId !== current.source.item.roomId ||
          target.start !== current.source.item.start
        ) {
          latest.current.onMove(current.source.item, target);
        }
      };
      const cancel = (key: KeyboardEvent) => key.key === "Escape" && stop();
      window.addEventListener("pointermove", move);
      window.addEventListener("pointerup", up);
      window.addEventListener("keydown", cancel);
    },
    [resolve]
  );

  return {
    drag,
    startMove: (event: React.PointerEvent, item: Screening) =>
      begin(event, { kind: "move", item }, item.duration),
    startNew: (event: React.PointerEvent, filmId: number, duration: number) =>
      begin(event, { kind: "new", filmId }, duration)
  };
};
export type ScheduleDrag = ReturnType<typeof useScheduleDrag>;
