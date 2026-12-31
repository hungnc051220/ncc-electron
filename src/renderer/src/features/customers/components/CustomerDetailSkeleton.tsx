import FullHeightTabs from "@renderer/components/FullHeightTabs";
import { Skeleton } from "antd";
import type { ReactNode } from "react";
import {
  CUSTOMER_TAB_LABELS,
  type CustomerPermissions,
  type CustomerTabKey
} from "../customer.utils";
import { CustomerLoyaltySkeleton } from "./CustomerLoyaltyPanel";
import CustomerProfileLayout from "./CustomerProfileLayout";

interface CustomerDetailSkeletonProps {
  permissions: CustomerPermissions;
  requestedTab: string | null;
  onTabChange: (tab: string) => void;
  backButton: ReactNode;
}

const Bar = ({ width, height }: { width: number; height: number }) => (
  <Skeleton.Node active style={{ width, height }} />
);

const TabBody = ({ tab }: { tab: CustomerTabKey }) =>
  tab === "profile" ? (
    <CustomerProfileLayout loyalty={<CustomerLoyaltySkeleton />} />
  ) : (
    <Skeleton active title={false} paragraph={{ rows: 8, width: "100%" }} />
  );

/**
 * Chi tiết khách hàng lúc đang tải: đúng chỗ của tên, nút, tab và hai cột hồ sơ. Tab và nút quay lại dùng được ngay. Chưa
 * biết khách có lịch sử khóa hay không nên chưa có tab đó.
 */
const CustomerDetailSkeleton = ({
  permissions,
  requestedTab,
  onTabChange,
  backButton
}: CustomerDetailSkeletonProps) => {
  const keys = (Object.keys(CUSTOMER_TAB_LABELS) as CustomerTabKey[]).filter(
    (key) => key !== "locks" && (key !== "sync" || permissions.canViewSync)
  );
  const buttonWidths = [
    permissions.canResync && 131,
    permissions.canLock && 154,
    permissions.canUpdate && 122,
    (permissions.canResetPassword || permissions.canDelete) && 32
  ].filter((width): width is number => width !== false);

  return (
    <div
      role="status"
      aria-busy
      aria-label="Đang tải khách hàng"
      className="flex min-h-0 flex-1 flex-col gap-3"
    >
      <div className="flex flex-wrap items-center gap-2">
        {backButton}
        <span className="flex h-7 items-center">
          <Bar width={136} height={20} />
        </span>
        <Bar width={67} height={22} />
        <Bar width={82} height={22} />
        <div className="ms-auto flex flex-wrap items-center gap-2">
          {buttonWidths.map((width) => (
            <Bar key={width} width={width} height={32} />
          ))}
        </div>
      </div>
      <div className="min-h-0 flex-1">
        <FullHeightTabs
          activeKey={keys.find((key) => key === requestedTab) ?? "profile"}
          items={keys.map((key) => ({
            key,
            label: CUSTOMER_TAB_LABELS[key],
            children: <TabBody tab={key} />
          }))}
          destroyOnHidden
          onChange={onTabChange}
        />
      </div>
    </div>
  );
};

export default CustomerDetailSkeleton;
