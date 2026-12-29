import { cn } from "@renderer/lib/utils";
import type { PlanCinemaProps } from "@shared/types";
import dayjs from "dayjs";
import { isRejectedPlan } from "../../lib/planStatus";

const factsOf = (plan: PlanCinemaProps) =>
  [
    { label: "Người lập", value: plan.createdUser },
    { label: "Ngày lập", value: dayjs(plan.createdOnUtc).format("DD/MM/YYYY") },
    ...(isRejectedPlan(plan.status)
      ? [{ label: "Lần duyệt trước", value: "Không chấp nhận" }]
      : []),
    { label: "Mô tả", value: plan.desciption, long: true },
    { label: "Rạp", value: "Trung tâm Chiếu phim Quốc gia" }
  ].filter((fact) => fact.value);
/**
 * Thông tin kế hoạch: mỗi mục có nhãn ở trên, giá trị ở dưới, cao bằng một nút. Màn hẹp thì
 * mục cuối không đủ chỗ được ẩn trọn vẹn thay vì cắt chữ; rê chuột để xem đủ.
 */
const PlanMeta = ({ plan, className }: { plan: PlanCinemaProps; className?: string }) => (
  <dl
    className={cn("flex h-8 flex-wrap overflow-hidden", className)}
    title={factsOf(plan)
      .map((fact) => `${fact.label}: ${fact.value}`)
      .join("\n")}
  >
    {factsOf(plan).map((fact) => (
      <div
        key={fact.label}
        className={cn(
          "flex h-8 flex-col justify-center border-l border-app-border px-3",
          fact.long ? "max-w-max min-w-0 flex-[1_1_9rem]" : "shrink-0"
        )}
      >
        <dt className="text-[11px] leading-3.5 text-(--ant-color-text-secondary)">{fact.label}</dt>
        <dd className="truncate text-[13px] leading-4 text-app-text">{fact.value}</dd>
      </div>
    ))}
  </dl>
);

export default PlanMeta;
