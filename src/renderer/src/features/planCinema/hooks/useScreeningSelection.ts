import { useState } from "react";
import type { PlanWorkspace } from "./usePlanWorkspace";

/** Các suất đang chọn; suất vừa bị xóa tự rời khỏi lựa chọn. */
export const useScreeningSelection = (ws: PlanWorkspace) => {
  const [ids, setIds] = useState<number[]>([]);
  const items = ws.screenings.filter((item) => ids.includes(item.id));
  return { ids: items.map((item) => item.id), items, set: setIds, clear: () => setIds([]) };
};
export type ScreeningSelection = ReturnType<typeof useScreeningSelection>;
