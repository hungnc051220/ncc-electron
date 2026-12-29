// Trạng thái kế hoạch trên màn hình. Bị từ chối (2) là Đang cập nhật; kế hoạch lưu trữ cũ (4) nằm chung nhóm Đã duyệt.
import type { PlanStatusGroup } from "@renderer/api/planCinemas.api";

export const PLAN_STATUS_GROUPS: PlanStatusGroup[] = ["updating", "pending", "approved"];

export const PLAN_STATUS_META: Record<PlanStatusGroup, { label: string; dot: string }> = {
  updating: { label: "Đang cập nhật", dot: "bg-krillin" },
  pending: { label: "Chờ duyệt", dot: "bg-whis" },
  approved: { label: "Đã duyệt", dot: "bg-hit" }
};

const REJECTED = 2;
const ARCHIVED = 4;

export const statusGroupOf = (status: number | null | undefined): PlanStatusGroup =>
  status === 1 ? "pending" : status === 3 || status === ARCHIVED ? "approved" : "updating";

export const isRejectedPlan = (status: number | null | undefined) => status === REJECTED;

/**
 * Kế hoạch đã lưu trữ hoặc đã xóa không còn giữ phòng. Kế hoạch bị từ chối vẫn giữ phòng vì nó đang ở Đang cập nhật và
 * sẽ được gửi duyệt lại. Cùng quy tắc với backend (`PlanScreeningSlotGuard`).
 */
export const isPlanHoldingRooms = (plan: { status: number | null; deleted?: boolean }) =>
  plan.status !== ARCHIVED && !plan.deleted;
