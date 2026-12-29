import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DEFAULT_TRAY_WIDTH = 248;

type PlanDeskState = {
  /** Bề rộng khay phim ở màn Lập kế hoạch chiếu phim, giữ lại khi đổi kế hoạch và mở lại app. */
  trayWidth: number;
  setTrayWidth: (width: number) => void;
  /**
   * Ngày chiếu người dùng tự thêm, theo id kế hoạch. Backend không có chỗ lưu ngày chưa có suất nên chỉ nhớ trên máy
   * này; ngày đã có suất thì lấy từ danh sách suất.
   */
  addedDays: Record<number, string[]>;
  addDays: (planId: number, dates: string[]) => void;
  removeDay: (planId: number, date: string) => void;
};

export const usePlanDeskStore = create<PlanDeskState>()(
  persist(
    (set) => ({
      trayWidth: DEFAULT_TRAY_WIDTH,
      setTrayWidth: (trayWidth) => set({ trayWidth }),
      addedDays: {},
      addDays: (planId, dates) =>
        set(({ addedDays }) => ({
          addedDays: {
            ...addedDays,
            [planId]: [...new Set([...(addedDays[planId] ?? []), ...dates])]
          }
        })),
      removeDay: (planId, date) =>
        set(({ addedDays }) => {
          const { [planId]: current = [], ...rest } = addedDays;
          const days = current.filter((day) => day !== date);
          return { addedDays: days.length ? { ...rest, [planId]: days } : rest };
        })
    }),
    { name: "plan-desk-storage" }
  )
);
