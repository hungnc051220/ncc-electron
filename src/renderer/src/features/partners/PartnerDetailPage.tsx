import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import FullHeightTabs from "@renderer/components/FullHeightTabs";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { partnerKeys } from "@renderer/hooks/partners/keys";
import { usePartnerConnectionInfo, usePartnerDetail } from "@renderer/hooks/partners/usePartners";
import { usePermission } from "@renderer/permissions/usePermission";
import type { Partner } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Result, Spin, type TabsProps } from "antd";
import { ArrowLeft } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import PartnerFormModal from "./components/PartnerFormModal";
import PartnerGuideTab from "./components/PartnerGuideTab";
import PartnerInfoTab from "./components/PartnerInfoTab";
import PartnerSecurityTab from "./components/PartnerSecurityTab";
import PartnerStatusTab from "./components/PartnerStatusTab";
import { PartnerEnvironmentTag, PartnerLockTag, PartnerStatusTag } from "./components/PartnerTags";
import PartnerTransactionsTab from "./components/PartnerTransactionsTab";
import {
  classifyPartnerError,
  formatPartnerByline,
  PARTNERS_ROUTE,
  resolvePartnerPermissions
} from "./partner.utils";

export const PARTNER_DETAIL_TABS = ["info", "security", "status", "transactions", "guide"] as const;
type PartnerDetailTab = (typeof PARTNER_DETAIL_TABS)[number];

const isDetailTab = (value: string | null): value is PartnerDetailTab =>
  !!value && (PARTNER_DETAIL_TABS as readonly string[]).includes(value);

const parsePartnerId = (value: string | undefined) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

/** Băng "Đã khoá kết nối" trên mọi tab: lý do, thời điểm, người khoá. */
const LockBanner = ({ partner }: { partner: Partner }) => (
  <Alert
    type="error"
    showIcon
    title="Đã khoá kết nối: mọi request Partner API của đại lý đang bị từ chối trên tất cả server."
    description={
      <span>
        {partner.connectionLockReason ? `Lý do: ${partner.connectionLockReason}. ` : ""}
        Khoá lúc {formatPartnerByline(partner.connectionLockedAt, partner.connectionLockedBy)}. Mở
        khoá ở tab “Hoạt động &amp; trạng thái”.
      </span>
    }
  />
);

/**
 * Chi tiết đại lý: Thông tin chung, Bảo mật kết nối, Hoạt động & trạng thái, Giao dịch, Hướng dẫn kết nối. Tab đang
 * mở nằm trong query `?tab=` (không chứa dữ liệu nhạy cảm) để làm mới / quay lại giữ đúng tab.
 */
const PartnerDetailPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { id: rawId } = useParams();
  const partnerId = parsePartnerId(rawId);
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: PartnerDetailTab = isDetailTab(tabParam) ? tabParam : "info";
  const { can } = usePermission();
  const permissions = useMemo(() => resolvePartnerPermissions(can), [can]);
  const detail = usePartnerDetail(partnerId, permissions.canRead);
  const connectionInfo = usePartnerConnectionInfo(permissions.canRead);
  const [editing, setEditing] = useState(false);
  const partner = detail.data;

  const backToList = () => navigate(PARTNERS_ROUTE);
  const refresh = () => queryClient.invalidateQueries({ queryKey: partnerKeys.all });

  const breadcrumb = (
    <AppBreadcrumb
      items={[
        { title: "Hệ thống" },
        { title: "Quản lý đại lý", to: PARTNERS_ROUTE },
        partner?.name ?? "Chi tiết đại lý"
      ]}
    />
  );

  const renderBody = () => {
    if (!permissions.canRead)
      return (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem đại lý"
          description="Liên hệ quản trị viên cấp quyền “Truy cập”, “Xem DS” hoặc “Chi tiết” của mục Quản lý đại lý."
        />
      );
    if (!partnerId)
      return (
        <Result
          status="404"
          title="Đường dẫn đại lý không hợp lệ"
          extra={<Button onClick={backToList}>Về danh sách đại lý</Button>}
        />
      );
    if (detail.isPending) return <Spin className="mt-10 block" />;
    if (detail.isError || !partner) {
      const classified = classifyPartnerError(detail.error, "Không tải được thông tin đại lý");
      return classified.kind === "notFound" ? (
        <Result
          status="404"
          title="Không tìm thấy đại lý"
          subTitle={classified.message}
          extra={<Button onClick={backToList}>Về danh sách đại lý</Button>}
        />
      ) : (
        <Alert
          type="error"
          showIcon
          title={classified.message}
          action={
            <Button size="small" onClick={() => void detail.refetch()}>
              Thử lại
            </Button>
          }
        />
      );
    }

    const tabs: TabsProps["items"] = [
      {
        key: "info",
        label: "Thông tin chung",
        children: (
          <PartnerInfoTab
            partner={partner}
            permissions={permissions}
            onEdit={() => setEditing(true)}
          />
        )
      },
      {
        key: "security",
        label: "Bảo mật kết nối",
        children: (
          <PartnerSecurityTab
            partner={partner}
            permissions={permissions}
            connectionInfo={connectionInfo.data}
          />
        )
      },
      {
        key: "status",
        label: "Hoạt động & trạng thái",
        children: <PartnerStatusTab partner={partner} permissions={permissions} />
      },
      {
        key: "transactions",
        label: "Giao dịch",
        children: <PartnerTransactionsTab partnerId={partner.id} canView={permissions.canView} />
      },
      {
        key: "guide",
        label: "Hướng dẫn kết nối",
        children: (
          <PartnerGuideTab
            partner={partner}
            connectionInfo={connectionInfo.data}
            loading={connectionInfo.isPending}
            error={connectionInfo.error}
            onRetry={() => void connectionInfo.refetch()}
          />
        )
      }
    ];

    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="text"
            size="small"
            aria-label="Về danh sách đại lý"
            icon={<ArrowLeft size={16} />}
            onClick={backToList}
          />
          <h2 className="m-0 text-lg font-semibold">{partner.name}</h2>
          <span className="font-medium text-slate-500 dark:text-slate-400">{partner.code}</span>
          <PartnerStatusTag status={partner.status} />
          {partner.connectionLocked && <PartnerLockTag />}
          {connectionInfo.data && (
            <span className="inline-flex items-center gap-1 text-sm">
              Máy chủ: <PartnerEnvironmentTag environment={connectionInfo.data.environment} />
            </span>
          )}
        </div>
        {partner.connectionLocked && <LockBanner partner={partner} />}
        <div className="min-h-0 flex-1">
          <FullHeightTabs
            activeKey={activeTab}
            items={tabs}
            onChange={(key) => setSearchParams({ tab: key }, { replace: true })}
          />
        </div>
        {editing && <PartnerFormModal partner={partner} onClose={() => setEditing(false)} />}
      </>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={breadcrumb}
        right={
          permissions.canRead && partnerId ? (
            <RefreshButton loading={detail.isFetching} onRefresh={refresh} />
          ) : null
        }
      />
      {renderBody()}
    </div>
  );
};

export default PartnerDetailPage;
