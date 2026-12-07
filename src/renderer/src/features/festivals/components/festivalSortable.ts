import {
  KeyboardSensor,
  PointerSensor,
  useSensor,
  useSensors,
  type Announcements,
  type ScreenReaderInstructions,
  type UniqueIdentifier
} from "@dnd-kit/core";
import { sortableKeyboardCoordinates } from "@dnd-kit/sortable";

/**
 * Sensors shared by the film table and the event reorder modal: a small pointer distance so clicks on the handle
 * do not start a drag, and keyboard dragging (Space/Enter to lift, arrows to move, Space/Enter to drop, Esc to
 * cancel). dnd-kit auto-scrolls the scrollable ancestor (table body / list) while dragging.
 */
export const useFestivalSortSensors = () =>
  useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

const SCREEN_READER_INSTRUCTIONS: ScreenReaderInstructions = {
  draggable:
    "Nhấn Space hoặc Enter để nhấc dòng lên, dùng phím mũi tên lên/xuống để di chuyển, nhấn Space hoặc Enter để thả, Esc để hủy."
};

/** Vietnamese screen reader texts; `getName` turns a sortable id into a row name. */
export const createSortAccessibility = (
  getName: (id: UniqueIdentifier) => string,
  getPosition: (id: UniqueIdentifier) => number
): { announcements: Announcements; screenReaderInstructions: ScreenReaderInstructions } => ({
  screenReaderInstructions: SCREEN_READER_INSTRUCTIONS,
  announcements: {
    onDragStart: ({ active }) =>
      `Đã nhấc ${getName(active.id)} ở vị trí ${getPosition(active.id)}.`,
    onDragOver: ({ active, over }) =>
      over ? `${getName(active.id)} đang ở vị trí ${getPosition(over.id)}.` : undefined,
    onDragEnd: ({ active, over }) =>
      over
        ? `Đã thả ${getName(active.id)} vào vị trí ${getPosition(over.id)}.`
        : `Đã thả ${getName(active.id)}.`,
    onDragCancel: ({ active }) => `Đã hủy kéo ${getName(active.id)}, giữ nguyên vị trí.`
  }
});
