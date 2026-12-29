import { create } from "zustand";
import { persist } from "zustand/middleware";

export const DEFAULT_TRAY_WIDTH = 248;

type PlanDeskState = {
  /** Bề rộng khay phim ở màn Lập kế hoạch chiếu phim, giữ lại khi đổi kế hoạch và mở lại app. */
  trayWidth: number;
  setTrayWidth: (width: number) => void;
};

export const usePlanDeskStore = create<PlanDeskState>()(
  persist(
    (set) => ({
      trayWidth: DEFAULT_TRAY_WIDTH,
      setTrayWidth: (trayWidth) => set({ trayWidth })
    }),
    { name: "plan-desk-storage" }
  )
);
