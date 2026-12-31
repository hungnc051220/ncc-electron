import { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import FullHeightTabs from "@renderer/components/FullHeightTabs";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import OrderDetailDialog from "@renderer/features/orderHistory/components/OrderDetailDialog";
import { customerKeys } from "@renderer/hooks/customers/keys";
import { useIssueCustomerCard } from "@renderer/hooks/customers/useCustomerMutations";
import { useCustomerResync } from "@renderer/hooks/customers/useCustomerResync";
import { syncMarkOf, useCustomerDetail } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import type { MemberCustomer } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Dropdown, Result, type MenuProps, type TabsProps } from "antd";
import {
  ArrowLeft,
  IdCard,
  KeyRound,
  Lock,
  LockOpen,
  RefreshCcw,
  SquarePen,
  Trash2
} from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router";
import AccountLockModal from "./components/AccountLockModal";
import CustomerDeleteModal from "./components/CustomerDeleteModal";
import CustomerDetailSkeleton from "./components/CustomerDetailSkeleton";
import CustomerFormModal from "./components/CustomerFormModal";
import {
  orderColumns,
  pointColumns,
  syncLogColumns,
  tierHistoryColumns,
  voucherColumns
} from "./components/customerHistoryColumns";
import CustomerHistoryTab from "./components/CustomerHistoryTab";
import CustomerLocksTab from "./components/CustomerLocksTab";
import CustomerPasswordModal from "./components/CustomerPasswordModal";
import CustomerProfileTab from "./components/CustomerProfileTab";
import CustomerSyncHeader from "./components/CustomerSyncHeader";
import {
  CustomerLockedTag,
  CustomerSyncTag,
  CustomerTierTag,
  CustomerU22Tag
} from "./components/CustomerTags";
import U22ReviewModal from "./components/U22ReviewModal";
import {
  classifyCustomerError,
  CUSTOMER_TAB_LABELS,
  customerDetailPath,
  CUSTOMERS_ROUTE,
  formatDateTime,
  getCustomerErrorMessage,
  resolveCustomerPermissions
} from "./customer.utils";
import { useCustomerReturnState } from "./customerListState";

const parseCustomerId = (value: string | undefined) => {
  const id = Number(value);
  return Number.isInteger(id) && id > 0 ? id : null;
};

type AccountAction = "password" | "delete";

/** Chi tiết khách hàng. Tab đang mở nằm trong `?tab=` để làm mới và quay lại giữ đúng chỗ. */
const CustomerDetailPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = useAntdApp();
  const { id: rawId } = useParams();
  const customerId = parseCustomerId(rawId);
  const [searchParams, setSearchParams] = useSearchParams();
  const { returnTo, keyword } = useCustomerReturnState();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveCustomerPermissions(can), [can]);
  const canOpenOrder = can("order_history", "view");
  const detail = useCustomerDetail(customerId, permissions.canView);
  const issueCard = useIssueCustomerCard();
  const resync = useCustomerResync();
  const [editing, setEditing] = useState(false);
  const [reviewing, setReviewing] = useState(false);
  const [changingLock, setChangingLock] = useState(false);
  const [accountAction, setAccountAction] = useState<AccountAction | null>(null);
  const [openOrderId, setOpenOrderId] = useState<number | null>(null);
  const customer = detail.data;

  const backToList = () => navigate(returnTo ?? CUSTOMERS_ROUTE, { state: { keyword } });
  const openCustomer = (id: number) => {
    setEditing(false);
    setReviewing(false);
    setChangingLock(false);
    setAccountAction(null);
    navigate(customerDetailPath(id), { state: { returnTo, keyword } });
  };
  const refresh = () => queryClient.invalidateQueries({ queryKey: customerKeys.all });

  const run = async (action: () => Promise<unknown>, done: string, failed: string) => {
    try {
      await action();
      message.success(done);
    } catch (error) {
      message.error(getCustomerErrorMessage(error, failed));
    }
  };

  const accountMenu: NonNullable<MenuProps["items"]> = [
    ...(permissions.canResetPassword
      ? [
          {
            key: "password",
            icon: <KeyRound size={16} strokeWidth={1.75} />,
            label: "Đặt lại mật khẩu"
          }
        ]
      : []),
    // Luôn ở cuối, tách riêng: thao tác không hoàn tác được từ màn hình này
    ...(permissions.canDelete
      ? [
          ...(permissions.canResetPassword ? [{ type: "divider" as const }] : []),
          {
            key: "delete",
            icon: <Trash2 size={16} strokeWidth={1.75} />,
            label: "Xóa khách hàng",
            danger: true
          }
        ]
      : [])
  ];

  const getTabs = (current: MemberCustomer): NonNullable<TabsProps["items"]> => [
    {
      key: "profile",
      label: CUSTOMER_TAB_LABELS.profile,
      children: (
        <CustomerProfileTab
          customer={current}
          permissions={permissions}
          issuingCard={issueCard.isPending}
          onIssueCard={() =>
            void run(
              () => issueCard.mutateAsync(current.id),
              "Đã cấp mã thẻ",
              "Không cấp được mã thẻ"
            )
          }
        />
      )
    },
    {
      key: "tiers",
      label: CUSTOMER_TAB_LABELS.tiers,
      children: (
        <CustomerHistoryTab
          kind="tierHistory"
          customerId={current.id}
          syncMark={syncMarkOf(current)}
          columns={tierHistoryColumns}
          scrollX={760}
          emptyText="Chưa có lần đổi hạng nào"
          unit="lần đổi hạng"
        />
      )
    },
    {
      key: "points",
      label: CUSTOMER_TAB_LABELS.points,
      children: (
        <CustomerHistoryTab
          kind="points"
          customerId={current.id}
          columns={pointColumns}
          scrollX={760}
          emptyText="Chưa có giao dịch điểm nào"
          unit="giao dịch điểm"
        />
      )
    },
    {
      key: "orders",
      label: CUSTOMER_TAB_LABELS.orders,
      children: (
        <CustomerHistoryTab
          kind="orders"
          customerId={current.id}
          columns={orderColumns(canOpenOrder ? setOpenOrderId : undefined)}
          scrollX={975}
          emptyText="Chưa mua vé lần nào"
          unit="đơn"
        />
      )
    },
    {
      key: "vouchers",
      label: CUSTOMER_TAB_LABELS.vouchers,
      children: (
        <CustomerHistoryTab
          kind="vouchers"
          customerId={current.id}
          columns={voucherColumns}
          scrollX={960}
          emptyText="Chưa có voucher nào"
          unit="voucher"
        />
      )
    },
    ...(current.locks.length > 0
      ? [
          {
            key: "locks",
            label: CUSTOMER_TAB_LABELS.locks,
            children: <CustomerLocksTab locks={current.locks} />
          }
        ]
      : []),
    ...(permissions.canViewSync
      ? [
          {
            key: "sync",
            label: CUSTOMER_TAB_LABELS.sync,
            children: (
              <CustomerHistoryTab
                kind="syncLogs"
                customerId={current.id}
                syncMark={syncMarkOf(current)}
                columns={syncLogColumns}
                scrollX={860}
                emptyText="Chưa có lịch sử đồng bộ"
                unit="lần đồng bộ"
                header={<CustomerSyncHeader customer={current} onOpenCustomer={openCustomer} />}
              />
            )
          }
        ]
      : [])
  ];

  const renderUnavailable = () => {
    const classified = classifyCustomerError(detail.error, "Không tải được khách hàng");
    return !customerId || classified.kind === "notFound" ? (
      <Result
        status="404"
        title="Không tìm thấy khách hàng"
        extra={<Button onClick={backToList}>Về danh sách khách hàng</Button>}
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
  };

  const changeTab = (tab: string) =>
    setSearchParams({ tab }, { replace: true, state: { returnTo, keyword } });
  const backButton = (
    <Button
      type="text"
      size="small"
      aria-label="Về danh sách"
      icon={<ArrowLeft size={16} strokeWidth={1.75} />}
      onClick={backToList}
    />
  );

  const renderBody = () => {
    if (!permissions.canView)
      return (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem chi tiết khách hàng"
          description="Liên hệ quản trị viên cấp quyền “Chi tiết” của mục Danh sách khách hàng."
        />
      );
    const requestedTab = searchParams.get("tab");
    if (customerId && detail.isPending)
      return (
        <CustomerDetailSkeleton
          permissions={permissions}
          requestedTab={requestedTab}
          onTabChange={changeTab}
          backButton={backButton}
        />
      );
    if (!customer) return renderUnavailable();

    const tabs = getTabs(customer);
    const activeTab = tabs.find(({ key }) => key === requestedTab)?.key ?? "profile";
    const openLock = customer.locked ? customer.locks.find(({ unlockedAt }) => !unlockedAt) : null;

    return (
      <>
        <div className="flex flex-wrap items-center gap-2">
          {backButton}
          <h2 className="m-0 text-lg font-semibold">{customer.fullName}</h2>
          <CustomerTierTag tier={customer.tier} tierName={customer.tierName} />
          <CustomerU22Tag tier={customer.tier} u22={customer.u22} />
          {customer.locked && <CustomerLockedTag />}
          <CustomerSyncTag sync={customer.sync} />
          <div className="ms-auto flex flex-wrap items-center gap-2">
            {permissions.canResync && (
              <Button
                icon={<RefreshCcw size={16} strokeWidth={1.75} />}
                loading={resync.isRunning(customer.id)}
                onClick={() => void resync.run(customer.id)}
              >
                Đồng bộ lại
              </Button>
            )}
            {permissions.canLock && (
              <Button
                danger={!customer.locked}
                icon={
                  customer.locked ? (
                    <LockOpen size={16} strokeWidth={1.75} />
                  ) : (
                    <Lock size={16} strokeWidth={1.75} />
                  )
                }
                onClick={() => setChangingLock(true)}
              >
                {customer.locked ? "Mở khóa" : "Khóa tài khoản"}
              </Button>
            )}
            {permissions.canUpdate && (
              <Button
                icon={<SquarePen size={16} strokeWidth={1.75} />}
                onClick={() => setEditing(true)}
              >
                Sửa hồ sơ
              </Button>
            )}
            {permissions.canApproveU22 && customer.u22Request && (
              <Button
                type="primary"
                icon={<IdCard size={16} strokeWidth={1.75} />}
                onClick={() => setReviewing(true)}
              >
                Duyệt U22
              </Button>
            )}
            {accountMenu.length > 0 && (
              <Dropdown
                arrow
                trigger={["click"]}
                placement="bottomRight"
                menu={{
                  items: accountMenu,
                  onClick: ({ key }) => setAccountAction(key as AccountAction)
                }}
              >
                <Button aria-label="Thao tác khác" icon={<MoreOutlined />} />
              </Dropdown>
            )}
          </div>
        </div>
        {openLock && (
          <Alert
            type="error"
            showIcon
            title={`Tài khoản bị khóa lúc ${formatDateTime(openLock.lockedAt)} bởi ${openLock.lockedByName}. Lý do: ${openLock.lockReason}`}
          />
        )}
        {/* key: sang khách hàng khác thì không giữ lại số liệu của khách trước trong lúc chờ */}
        <div key={customer.id} className="min-h-0 flex-1">
          <FullHeightTabs activeKey={activeTab} items={tabs} destroyOnHidden onChange={changeTab} />
        </div>
        {editing && (
          <CustomerFormModal
            customer={customer}
            onClose={() => setEditing(false)}
            onOpenCustomer={openCustomer}
          />
        )}
        {changingLock && (
          <AccountLockModal customer={customer} onClose={() => setChangingLock(false)} />
        )}
        {accountAction === "password" && (
          <CustomerPasswordModal customer={customer} onClose={() => setAccountAction(null)} />
        )}
        {accountAction === "delete" && (
          <CustomerDeleteModal
            customer={customer}
            onDeleted={backToList}
            onClose={() => setAccountAction(null)}
          />
        )}
        {reviewing && customer.u22Request && (
          <U22ReviewModal
            customer={customer}
            request={customer.u22Request}
            onClose={() => setReviewing(false)}
            onOpenCustomer={openCustomer}
          />
        )}
      </>
    );
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={
          <AppBreadcrumb
            items={[
              { title: "Quản lý khách hàng" },
              { title: "Danh sách khách hàng", to: CUSTOMERS_ROUTE },
              customer?.fullName ?? "Chi tiết khách hàng"
            ]}
          />
        }
        right={
          permissions.canView && customerId ? (
            <RefreshButton loading={detail.isFetching} onRefresh={refresh} />
          ) : null
        }
      />
      {renderBody()}
      {openOrderId !== null && (
        <OrderDetailDialog
          open
          selectedOrderId={openOrderId}
          onOpenChange={(open) => {
            if (!open) setOpenOrderId(null);
          }}
        />
      )}
    </div>
  );
};

export default CustomerDetailPage;
