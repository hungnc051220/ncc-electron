import { MoreOutlined } from "@ant-design/icons";
import { customersApi } from "@renderer/api/customers.api";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { customerKeys } from "@renderer/hooks/customers/keys";
import { useCustomerResync } from "@renderer/hooks/customers/useCustomerResync";
import { isWaitingForSync, useCustomerPage } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import {
  CUSTOMER_TIERS,
  type CustomerSort,
  type CustomerSyncStatus,
  type MemberCustomer,
  type MemberCustomerListItem
} from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Dropdown,
  Input,
  Select,
  Typography,
  type MenuProps,
  type TableProps
} from "antd";
import { Eye, KeyRound, PlusIcon, RefreshCcw, SquarePen, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import CustomerDeleteModal from "./components/CustomerDeleteModal";
import CustomerFormModal from "./components/CustomerFormModal";
import CustomerPasswordModal from "./components/CustomerPasswordModal";
import { CustomerStatusTag, CustomerSyncTag, CustomerTierCell } from "./components/CustomerTags";
import {
  customerDetailPath,
  CUSTOMERS_ROUTE,
  EMPTY,
  formatDay,
  getCustomerErrorMessage,
  resolveCustomerPermissions,
  standardPhone,
  SYNC_STATUS_LABEL
} from "./customer.utils";
import {
  CUSTOMER_PAGE_SIZES,
  toCustomerListQuery,
  useCustomerListState,
  useCustomerReturnState,
  type CustomerReturnState,
  type StatusFilter,
  type TierFilter
} from "./customerListState";

const { Text } = Typography;

const TIER_OPTIONS: { value: TierFilter; label: string }[] = [
  ...CUSTOMER_TIERS.map((tier) => ({ value: tier, label: tier })),
  { value: "NONE", label: "Chưa có hạng" }
];
const STATUS_OPTIONS: { value: StatusFilter; label: string }[] = [
  { value: "active", label: "Hoạt động" },
  { value: "locked", label: "Đã khóa" }
];
const SYNC_OPTIONS = (Object.entries(SYNC_STATUS_LABEL) as [CustomerSyncStatus, string][]).map(
  ([value, label]) => ({ value, label })
);

type SortField = "fullName" | "cardIssuedAt";
const ANTD_ORDER = { asc: "ascend", desc: "descend" } as const;

type FormDialog = { open: false } | { open: true; customer: MemberCustomer | null };
type AccountDialog = { kind: "delete" | "password"; customer: MemberCustomerListItem } | null;

const SecondLine = ({ children }: { children: string }) => (
  <Text type="secondary" className="text-xs" ellipsis={{ tooltip: children }}>
    {children}
  </Text>
);

/** Danh sách khách hàng: một ô tìm cho tên, mã khách hàng, SĐT, email, CCCD/HSSV và mã thẻ (quét thẻ vào ô này được luôn). */
const CustomersPage = () => {
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const { message } = useAntdApp();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveCustomerPermissions(can), [can]);
  const { state, update, search } = useCustomerListState();
  const [keyword, setKeyword] = useState(useCustomerReturnState().keyword);
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [dialog, setDialog] = useState<FormDialog>({ open: false });
  const [accountDialog, setAccountDialog] = useState<AccountDialog>(null);
  const [openingId, setOpeningId] = useState<number | null>(null);
  const resync = useCustomerResync();

  const query = useMemo(
    () => toCustomerListQuery(state, debouncedKeyword),
    [debouncedKeyword, state]
  );
  const page = useCustomerPage(query, permissions.canList);
  // Tự đọc lại trong lúc chờ gửi sang CRM thì không che bảng bằng biểu tượng tải
  const isAutoReading = !page.isPlaceholderData && !!page.data?.data.some(isWaitingForSync);
  const isLoading = page.isFetching && !isAutoReading;
  const hasFilter = !!(debouncedKeyword || state.tier || state.status || state.sync);

  const openDetail = (id: number) => {
    const returnState: CustomerReturnState = {
      returnTo: `${CUSTOMERS_ROUTE}${search ? `?${search}` : ""}`,
      keyword: keyword.trim()
    };
    navigate(customerDetailPath(id), { state: returnState });
  };

  const changeKeyword = (value: string) => {
    setKeyword(value);
    if (state.current !== 1) update({ current: 1 });
  };

  /** Danh sách che CCCD và không có `revision`: đọc chi tiết trước khi mở form sửa. */
  const openEdit = async (id: number) => {
    setOpeningId(id);
    try {
      const customer = await queryClient.fetchQuery({
        queryKey: customerKeys.detail(id),
        queryFn: () => customersApi.getById(id),
        staleTime: 0
      });
      setDialog({ open: true, customer });
    } catch (error) {
      message.error(getCustomerErrorMessage(error, "Không mở được hồ sơ"));
    } finally {
      setOpeningId(null);
    }
  };

  const menuItems: NonNullable<MenuProps["items"]> = [
    ...(permissions.canView
      ? [{ key: "view", icon: <Eye size={16} strokeWidth={1.75} />, label: "Xem chi tiết" }]
      : []),
    // Form sửa đọc hồ sơ đầy đủ qua API chi tiết nên cần cả quyền xem
    ...(permissions.canUpdate && permissions.canView
      ? [{ key: "edit", icon: <SquarePen size={16} strokeWidth={1.75} />, label: "Sửa hồ sơ" }]
      : []),
    ...(permissions.canResync
      ? [{ key: "resync", icon: <RefreshCcw size={16} strokeWidth={1.75} />, label: "Đồng bộ lại" }]
      : []),
    // Hộp thoại đọc hồ sơ mới nhất qua API chi tiết (để chắc đúng tài khoản) nên cần cả quyền xem
    ...(permissions.canResetPassword && permissions.canView
      ? [
          {
            key: "password",
            icon: <KeyRound size={16} strokeWidth={1.75} />,
            label: "Đặt lại mật khẩu"
          }
        ]
      : []),
    // Luôn ở cuối, tách riêng: thao tác không hoàn tác được từ màn hình
    ...(permissions.canDelete
      ? [
          { type: "divider" as const },
          {
            key: "delete",
            icon: <Trash2 size={16} strokeWidth={1.75} />,
            label: "Xóa khách hàng",
            danger: true
          }
        ]
      : [])
  ];

  const onMenuClick = (customer: MemberCustomerListItem, key: string) => {
    if (key === "view") openDetail(customer.id);
    else if (key === "edit") void openEdit(customer.id);
    else if (key === "delete" || key === "password") setAccountDialog({ kind: key, customer });
    else void resync.run(customer.id, customer.fullName);
  };

  const sortOrderOf = (field: SortField) => {
    const [sortField, direction] = (state.sort ?? "").split(".");
    return sortField === field ? ANTD_ORDER[direction as keyof typeof ANTD_ORDER] : null;
  };

  /** Mã và tên khách đều mở chi tiết. */
  const detailLink = (id: number, text: string | number) =>
    permissions.canView ? (
      <button
        type="button"
        className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
        onClick={() => openDetail(id)}
      >
        {text}
      </button>
    ) : (
      <span className="font-medium">{text}</span>
    );

  // Mọi cột đều có bề rộng: màn hình rộng hơn thì chỗ thừa chia đều, không dồn hết vào cột Khách hàng
  const columns: TableProps<MemberCustomerListItem>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 46,
      render: (_, __, index) => (state.current - 1) * state.pageSize + index + 1
    },
    {
      title: "Mã khách hàng",
      key: "id",
      width: 118,
      className: "whitespace-nowrap",
      render: (_, { id }) => detailLink(id, id)
    },
    {
      title: "Thẻ thành viên",
      key: "cardIssuedAt",
      width: 138,
      sorter: true,
      sortOrder: sortOrderOf("cardIssuedAt"),
      showSorterTooltip: { title: "Sắp xếp theo ngày cấp" },
      render: (_, customer) => (
        <div className="flex flex-col">
          <span>{customer.cardCode ?? EMPTY}</span>
          {customer.cardIssuedOn && (
            <SecondLine>{`Cấp ${formatDay(customer.cardIssuedOn)}`}</SecondLine>
          )}
        </div>
      )
    },
    {
      title: "Khách hàng",
      key: "fullName",
      width: 190,
      sorter: true,
      sortOrder: sortOrderOf("fullName"),
      render: (_, customer) => (
        <div className="flex min-w-0 flex-col items-start">
          {detailLink(customer.id, customer.fullName)}
          {customer.email && <SecondLine>{customer.email}</SecondLine>}
        </div>
      )
    },
    {
      title: "Số điện thoại",
      key: "phone",
      width: 110,
      render: (_, customer) => standardPhone(customer.phone) ?? EMPTY
    },
    {
      title: "CCCD / HSSV",
      key: "identity",
      width: 120,
      render: (_, customer) => (
        <div className="flex flex-col">
          <span>{customer.idCardMasked ?? EMPTY}</span>
          {customer.studentIdCardMasked && <SecondLine>{customer.studentIdCardMasked}</SecondLine>}
        </div>
      )
    },
    {
      title: "Hạng",
      key: "tier",
      width: 160,
      render: (_, { tier, tierName, u22 }) => (
        <CustomerTierCell tier={tier} tierName={tierName} u22={u22} />
      )
    },
    {
      title: "Điểm",
      key: "points",
      width: 92,
      align: "right",
      className: "whitespace-nowrap",
      render: (_, { points }) => (points === null ? EMPTY : formatNumber(points))
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 104,
      render: (_, { locked }) => <CustomerStatusTag locked={locked} />
    },
    {
      title: "Đồng bộ CRM",
      key: "sync",
      width: 122,
      render: (_, { sync }) => <CustomerSyncTag sync={sync} />
    },
    ...(menuItems.length > 0
      ? [
          {
            title: "",
            key: "operation",
            width: 44,
            align: "center" as const,
            fixed: "right" as const,
            render: (_: unknown, customer: MemberCustomerListItem) => (
              <Dropdown
                arrow
                trigger={["click"]}
                menu={{ items: menuItems, onClick: ({ key }) => onMenuClick(customer, key) }}
              >
                <Button
                  type="text"
                  size="small"
                  aria-label={`Thao tác ${customer.fullName}`}
                  loading={openingId === customer.id}
                  icon={<MoreOutlined />}
                />
              </Dropdown>
            )
          }
        ]
      : [])
  ];

  const onTableChange: TableProps<MemberCustomerListItem>["onChange"] = (
    pagination,
    _filters,
    sorter,
    { action }
  ) => {
    if (action === "paginate") {
      const pageSize = pagination.pageSize ?? state.pageSize;
      const isSamePageSize = pageSize === state.pageSize;
      update({ current: isSamePageSize ? (pagination.current ?? 1) : 1, pageSize });
      return;
    }
    const { columnKey, order } = Array.isArray(sorter) ? sorter[0] : sorter;
    const direction = order === "ascend" ? "asc" : "desc";
    update({ sort: order ? (`${columnKey}.${direction}` as CustomerSort) : undefined });
  };

  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={getCustomerErrorMessage(page.error, "Không tải được danh sách khách hàng")}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      {hasFilter ? "Không có khách hàng phù hợp." : "Chưa có khách hàng nào."}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb items={[{ title: "Quản lý khách hàng" }, "Danh sách khách hàng"]} />}
        right={
          <>
            {permissions.canList && (
              <RefreshButton loading={isLoading} onRefresh={() => page.refetch()} />
            )}
            {permissions.canCreate && (
              <Button
                type="primary"
                icon={<PlusIcon size={16} strokeWidth={1.75} />}
                onClick={() => setDialog({ open: true, customer: null })}
              >
                Thêm khách hàng
              </Button>
            )}
          </>
        }
      />
      {permissions.canList ? (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <Input.Search
              allowClear
              autoFocus
              aria-label="Tìm khách hàng"
              placeholder="Tên, mã khách hàng, SĐT, email, CCCD/HSSV, mã thẻ"
              className="w-96! max-w-full"
              maxLength={100}
              value={keyword}
              onChange={(event) => changeKeyword(event.target.value)}
            />
            <Select<TierFilter>
              allowClear
              aria-label="Lọc theo hạng"
              placeholder="Mọi hạng"
              className="w-36"
              value={state.tier}
              options={TIER_OPTIONS}
              onChange={(tier) => update({ tier })}
            />
            <Select<StatusFilter>
              allowClear
              aria-label="Lọc theo trạng thái"
              placeholder="Mọi trạng thái"
              className="w-44"
              value={state.status}
              options={STATUS_OPTIONS}
              onChange={(status) => update({ status })}
            />
            <Select<CustomerSyncStatus>
              allowClear
              aria-label="Lọc theo đồng bộ CRM"
              placeholder="Đồng bộ CRM"
              className="w-44"
              value={state.sync}
              options={SYNC_OPTIONS}
              onChange={(sync) => update({ sync })}
            />
          </div>
          <AutoHeightTable<MemberCustomerListItem>
            rowKey="id"
            dataSource={page.isError ? [] : (page.data?.data ?? [])}
            columns={columns}
            bordered
            size="small"
            loading={isLoading}
            locale={{ emptyText }}
            scroll={{ x: 1244 }}
            onChange={onTableChange}
            pagination={{
              current: state.current,
              pageSize: state.pageSize,
              total: page.data?.total ?? 0,
              size: "middle",
              pageSizeOptions: CUSTOMER_PAGE_SIZES,
              showSizeChanger: true,
              showTotal: (total) => `Tổng ${formatNumber(total)} khách hàng`
            }}
          />
        </>
      ) : (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem danh sách khách hàng"
          description="Liên hệ quản trị viên cấp quyền “Xem DS” của mục Danh sách khách hàng."
        />
      )}
      {dialog.open && (
        <CustomerFormModal
          customer={dialog.customer}
          onClose={() => setDialog({ open: false })}
          onSaved={(saved) => {
            if (!dialog.customer && permissions.canView) openDetail(saved.id);
          }}
          onOpenCustomer={permissions.canView ? openDetail : undefined}
        />
      )}
      {accountDialog?.kind === "delete" && (
        <CustomerDeleteModal
          customer={accountDialog.customer}
          onClose={() => setAccountDialog(null)}
        />
      )}
      {accountDialog?.kind === "password" && (
        <CustomerPasswordModal
          customer={accountDialog.customer}
          onClose={() => setAccountDialog(null)}
        />
      )}
    </div>
  );
};

export default CustomersPage;
