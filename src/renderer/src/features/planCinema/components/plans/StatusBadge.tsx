import { cn } from "@renderer/lib/utils";
import { PLAN_STATUS_META, statusGroupOf } from "../../lib/planStatus";

const StatusBadge = ({
  status,
  className
}: {
  status: number | null | undefined;
  className?: string;
}) => (
  <span
    className={cn(
      "inline-flex shrink-0 items-center gap-1.5 rounded-full border border-app-border px-2 py-0.5 text-xs font-medium whitespace-nowrap",
      className
    )}
  >
    <span className={cn("size-2 rounded-full", PLAN_STATUS_META[statusGroupOf(status)].dot)} />
    {PLAN_STATUS_META[statusGroupOf(status)].label}
  </span>
);

export default StatusBadge;
