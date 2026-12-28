// Thông điệp giữa khung điều khiển (cửa sổ ngoài) và màn chạy thử (iframe).
import type { AppTheme } from "@shared/types";
import type { Scenario } from "./mock/client";

export type Role = "full" | "planner" | "approver" | "viewer";
export type FrameSettings = { theme: AppTheme; role: Role; scenario: Scenario };
export type FrameMessage = { source: "plan-preview"; settings: FrameSettings };
export const FRAME_READY = "plan-preview-ready";
