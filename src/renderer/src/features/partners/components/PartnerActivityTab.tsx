import { buildActivityViewModel } from "@renderer/features/accessHistory/accessHistory.presenter";
import { getAuditEntityReferenceKey } from "@renderer/features/accessHistory/accessHistory.entity";
import type {
  ActivityViewModel,
  AuditReferenceLabels
} from "@renderer/features/accessHistory/accessHistory.types";
import ActivityDetailsDrawer from "@renderer/features/accessHistory/components/ActivityDetailsDrawer";
import ActivityHistoryTable from "@renderer/features/accessHistory/components/ActivityHistoryTable";
import { usePartnerActivity } from "@renderer/hooks/partners/usePartners";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { Partner, PartnerActivity } from "@shared/types";
import { Alert, Button } from "antd";
import { useMemo, useState } from "react";
import { classifyPartnerError } from "../partner.utils";

const AUDIT_MODELS = ["Partner", "PartnerCredential"];

/**
 * Bản ghi BE (không có EntityId: mọi dòng đều của đại lý này) → view-model của Lịch sử truy cập. Tên đại lý hiện tại
 * dùng làm nhãn đối tượng khi dòng log không tự mang tên (đổi trạng thái, thông tin kết nối).
 */
export const toPartnerActivityViewModel = (partner: Pick<Partner, "id" | "name">) => {
  const entity = Object.fromEntries(
    AUDIT_MODELS.map((model) => [
      getAuditEntityReferenceKey(model, partner.id) ?? model,
      { label: partner.name, source: "current" as const }
    ])
  );
  const references: AuditReferenceLabels = { entity };
  return (activity: PartnerActivity): ActivityViewModel =>
    buildActivityViewModel({ ...activity, entityId: String(partner.id) }, { references });
};

interface PartnerActivityTabProps {
  partner: Partner;
  /** Backend chỉ trả lịch sử khi có quyền "Chi tiết" (`partners.view`). */
  canView: boolean;
}

/** Tab "Lịch sử hoạt động": StaffAuditLog của đại lý và thông tin kết nối (không bao giờ có secret). */
const PartnerActivityTab = ({ partner, canView }: PartnerActivityTabProps) => {
  const { can } = usePermission();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [selected, setSelected] = useState<ActivityViewModel | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const activity = usePartnerActivity(partner.id, { current, pageSize }, canView);

  const toViewModel = useMemo(() => toPartnerActivityViewModel(partner), [partner]);
  const activities = useMemo(
    () => (activity.data?.items ?? []).map(toViewModel),
    [activity.data, toViewModel]
  );

  if (!canView)
    return (
      <Alert
        type="warning"
        showIcon
        title="Bạn chưa được cấp quyền xem lịch sử hoạt động của đại lý"
        description="Liên hệ quản trị viên cấp quyền “Chi tiết” của mục Quản lý đại lý."
      />
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      {activity.isError && (
        <Alert
          type="error"
          showIcon
          title={classifyPartnerError(activity.error, "Không tải được lịch sử hoạt động").message}
          action={
            <Button size="small" onClick={() => void activity.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      <div className="flex min-h-0 flex-1 flex-col">
        <ActivityHistoryTable
          dataSource={activity.isError ? [] : activities}
          loading={activity.isFetching}
          onViewDetails={(item) => {
            setSelected(item);
            setDrawerOpen(true);
          }}
          pagination={{
            current,
            pageSize,
            total: activity.data?.total ?? 0,
            size: "middle",
            pageSizeOptions: [20, 50, 100],
            showSizeChanger: true,
            showTotal: (total) => `Tổng ${formatNumber(total)} hoạt động`,
            onChange: (nextPage, nextPageSize) => {
              setCurrent(nextPageSize !== pageSize ? 1 : nextPage);
              setPageSize(nextPageSize);
              setDrawerOpen(false);
            }
          }}
        />
      </div>
      <ActivityDetailsDrawer
        activity={selected}
        open={drawerOpen}
        canViewTechnicalData={can("access_history", "view")}
        onClose={() => setDrawerOpen(false)}
      />
    </div>
  );
};

export default PartnerActivityTab;
