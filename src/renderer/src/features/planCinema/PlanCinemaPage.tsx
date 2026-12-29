import { usePlanCinemas } from "@renderer/hooks/planCinemas/usePlanCinemas";
import { Alert, Button, Empty } from "antd";
import { useEffect, useRef, useState } from "react";
import PlanDesk from "./components/PlanDesk";
import { PlanDeskSkeleton, PlanHeaderSkeleton } from "./components/PlanSkeleton";
import CreatePlanButton from "./components/plans/CreatePlanButton";
import PlanActions from "./components/plans/PlanActions";
import PlanMeta from "./components/plans/PlanMeta";
import PlanSwitcher from "./components/plans/PlanSwitcher";
import StatusBadge from "./components/plans/StatusBadge";
import { usePlanScheduler } from "./hooks/usePlanScheduler";
import { usePlanWorkspace, type PlanWorkspace } from "./hooks/usePlanWorkspace";

/** Lần đầu vào màn: mở kế hoạch đang cập nhật mới nhất thay vì để khung trống. */
const useOpenPlan = () => {
  const [planId, setPlanId] = useState<number>();
  const { data, isPending } = usePlanCinemas({
    current: 1,
    pageSize: 20,
    statusGroup: "updating"
  });
  const isDone = useRef(false);
  useEffect(() => {
    if (isDone.current || !data) return;
    isDone.current = true;
    setPlanId((current) => current ?? data.data[0]?.id);
  }, [data]);
  return { planId, setPlanId, isFinding: isPending && planId === undefined };
};

const ReloadAlert = ({
  ws,
  type,
  title
}: {
  ws: PlanWorkspace;
  type: "error" | "warning";
  title: string;
}) => (
  <Alert
    type={type}
    showIcon
    className="shrink-0"
    title={title}
    action={
      <Button size="small" loading={ws.isFetching} onClick={() => void ws.refetch()}>
        Tải lại
      </Button>
    }
  />
);

const PlanCinemaPage = () => {
  const { planId, setPlanId, isFinding } = useOpenPlan();
  const ws = usePlanWorkspace(planId);
  const scheduler = usePlanScheduler(ws);

  /** Chưa có cả thông tin kế hoạch: tên và thanh trạng thái cũng đang chờ. */
  const isPlanPending = isFinding || (ws.isLoading && !ws.plan);

  const renderBody = () => {
    if (isFinding || ws.isLoading) return <PlanDeskSkeleton rooms={ws.rooms.length} />;
    if (planId && ws.isLoadError) {
      return <ReloadAlert ws={ws} type="error" title="Chưa tải được kế hoạch chiếu phim" />;
    }
    if (!ws.plan) {
      return (
        <div className="flex h-full items-center justify-center">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description="Chọn một kế hoạch để xem, hoặc tạo kế hoạch mới"
          >
            <CreatePlanButton type="primary" onCreated={setPlanId} />
          </Empty>
        </div>
      );
    }
    return (
      <>
        {ws.isIncomplete && (
          <ReloadAlert
            ws={ws}
            type="warning"
            title="Chưa tải được đầy đủ dữ liệu, lịch đang hiển thị có thể thiếu hoặc cũ."
          />
        )}
        <PlanDesk key={planId} ws={ws} scheduler={scheduler} />
      </>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2.5 overflow-hidden px-4 py-3">
      <div className="flex h-8 shrink-0 items-center gap-3">
        <PlanSwitcher planId={planId} plan={ws.plan} loading={isPlanPending} onSelect={setPlanId} />
        <CreatePlanButton onCreated={setPlanId} />
        {isPlanPending && <PlanHeaderSkeleton />}
        {ws.plan && (
          <>
            <StatusBadge status={ws.plan.status} className="ml-1" />
            <PlanMeta plan={ws.plan} className="min-w-0 flex-1" />
            <PlanActions ws={ws} plan={ws.plan} onDeleted={() => setPlanId(undefined)} />
          </>
        )}
      </div>
      {renderBody()}
    </div>
  );
};

export default PlanCinemaPage;
