import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useDeletedCustomers } from "@renderer/hooks/customers/useCustomers";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { DeletedCustomer, DeletedCustomerStatus } from "@shared/types";
import { Alert, Button, Input, Select, Tag, Typography, type TableProps } from "antd";
import { RotateCcw } from "lucide-react";
import { useMemo, useState } from "react";
import CustomerRestoreModal from "./components/CustomerRestoreModal";
import {
  EMPTY,
  formatDateTime,
  getCustomerErrorMessage,
  resolveCustomerPermissions
} from "./customer.utils";
import { CUSTOMER_PAGE_SIZES } from "./customerListState";

const { Text } = Typography;

const STATUS_OPTIONS: { value: DeletedCustomerStatus; label: string }[] = [
  { value: "DELETED", label: "Đang xóa" },
  { value: "RESTORED", label: "Đã khôi phục" },
  { value: "ALL", label: "Tất cả" }
];

const SecondLine = ({ children }: { children: string }) => (
  <Text type="secondary" className="text-xs" ellipsis={{ tooltip: children }}>
    {children}
  </Text>
);

/**
 * Khách hàng nhân viên đã xóa dù có cảnh báo (còn điểm, voucher, vé, hoàn tiền, hạng, U22). Khôi phục được khi chưa
 * ai dùng lại SĐT, email, tên đăng nhập, CCCD hay mã thẻ của khách.
 */
const DeletedCustomersPage = () => {
  const { can } = usePermission();
  const permissions = useMemo(() => resolveCustomerPermissions(can), [can]);
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [status, setStatus] = useState<DeletedCustomerStatus>("DELETED");
  const [paging, setPaging] = useState({ current: 1, pageSize: CUSTOMER_PAGE_SIZES[0] });
  const [restoring, setRestoring] = useState<DeletedCustomer | null>(null);
  const page = useDeletedCustomers(
    { keyword: debouncedKeyword || undefined, status, ...paging },
    permissions.canListDeleted
  );
  const resetPage = () => setPaging((previous) => ({ ...previous, current: 1 }));

  const columns: TableProps<DeletedCustomer>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 46,
      render: (_, __, index) => (paging.current - 1) * paging.pageSize + index + 1
    },
    {
      title: "Khách hàng",
      key: "customer",
      width: 175,
      render: (_, row) => (
        <div className="flex flex-col">
          <span className="font-medium">{row.fullName || EMPTY}</span>
          <SecondLine>
            {[`#${row.customerId}`, row.cardCode].filter(Boolean).join(" · ")}
          </SecondLine>
        </div>
      )
    },
    {
      title: "SĐT / Email trước khi xóa",
      key: "contact",
      width: 175,
      render: (_, row) => (
        <div className="flex flex-col">
          <span>{row.oldPhone || EMPTY}</span>
          {row.oldEmail && <SecondLine>{row.oldEmail}</SecondLine>}
        </div>
      )
    },
    {
      title: "Xóa lúc · Lý do",
      key: "deletedAt",
      width: 170,
      render: (_, row) => (
        <div className="flex flex-col">
          <span>{formatDateTime(row.deletedAt)}</span>
          <SecondLine>{`${row.deletedByName} · ${row.reason}`}</SecondLine>
        </div>
      )
    },
    {
      title: "Cảnh báo lúc xóa",
      key: "warnings",
      width: 250,
      render: (_, row) => (
        <ul className="m-0 list-disc pl-4 text-xs">
          {row.warnings.map((warning) => (
            <li key={warning.code}>{warning.message}</li>
          ))}
        </ul>
      )
    },
    {
      // Trạng thái và thao tác chung một cột: bảng vừa màn POS 1024×768, không cuộn ngang
      title: "Trạng thái",
      key: "status",
      width: 128,
      align: "center",
      fixed: "right",
      render: (_, row) => {
        if (row.restoredAt)
          return (
            <div className="flex flex-col items-center">
              <Tag color="green" className="m-0">
                Đã khôi phục
              </Tag>
              <SecondLine>{`${formatDateTime(row.restoredAt)} · ${row.restoredByName ?? ""}`}</SecondLine>
            </div>
          );
        if (row.restorable && permissions.canRestore)
          return (
            <Button
              size="small"
              icon={<RotateCcw size={14} strokeWidth={1.75} />}
              aria-label={`Khôi phục ${row.fullName ?? row.customerId}`}
              onClick={() => setRestoring(row)}
            >
              Khôi phục
            </Button>
          );
        return (
          <Tag color="red" className="m-0">
            Đã xóa
          </Tag>
        );
      }
    }
  ];

  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={getCustomerErrorMessage(page.error, "Không tải được danh sách khách hàng đã xóa")}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      {debouncedKeyword
        ? "Không có khách hàng phù hợp."
        : "Chưa có khách hàng nào bị xóa khi có cảnh báo."}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb items={[{ title: "Quản lý khách hàng" }, "Khách hàng đã xóa"]} />}
        right={
          permissions.canListDeleted ? (
            <RefreshButton loading={page.isFetching} onRefresh={() => page.refetch()} />
          ) : null
        }
      />
      {permissions.canListDeleted ? (
        <>
          <div className="flex flex-wrap gap-2">
            <Input.Search
              allowClear
              autoFocus
              aria-label="Tìm khách hàng đã xóa"
              placeholder="Tên, SĐT, email, mã thẻ, mã khách"
              className="w-80! max-w-full"
              maxLength={100}
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                resetPage();
              }}
            />
            <Select
              aria-label="Trạng thái"
              className="w-40"
              options={STATUS_OPTIONS}
              value={status}
              onChange={(value) => {
                setStatus(value);
                resetPage();
              }}
            />
          </div>
          <AutoHeightTable<DeletedCustomer>
            rowKey="deletionId"
            dataSource={page.isError ? [] : (page.data?.data ?? [])}
            columns={columns}
            bordered
            size="small"
            loading={page.isFetching}
            locale={{ emptyText }}
            scroll={{ x: 944 }}
            pagination={{
              ...paging,
              total: page.data?.total ?? 0,
              size: "middle",
              pageSizeOptions: CUSTOMER_PAGE_SIZES,
              showSizeChanger: true,
              showTotal: (total) => `Tổng ${formatNumber(total)} khách hàng`,
              onChange: (current, pageSize) =>
                setPaging({ current: pageSize === paging.pageSize ? current : 1, pageSize })
            }}
          />
        </>
      ) : (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem khách hàng đã xóa"
          description="Liên hệ quản trị viên cấp quyền “Xem DS” của mục Xóa khách hàng."
        />
      )}
      {restoring && (
        <CustomerRestoreModal
          key={restoring.deletionId}
          customer={restoring}
          onClose={() => setRestoring(null)}
        />
      )}
    </div>
  );
};

export default DeletedCustomersPage;
