import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useU22Requests } from "@renderer/hooks/customers/useCustomers";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { U22Request } from "@shared/types";
import { Alert, Button, Input, Tag, Typography, type TableProps } from "antd";
import { ClipboardCheck } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import { CustomerTierTag } from "./components/CustomerTags";
import U22ReviewModal from "./components/U22ReviewModal";
import {
  customerDetailPath,
  EMPTY,
  formatDateTime,
  formatDay,
  getCustomerErrorMessage,
  resolveCustomerPermissions,
  standardPhone,
  U22_NOTICE_LABEL,
  U22_REQUESTS_ROUTE,
  u22NoticeColor
} from "./customer.utils";
import { CUSTOMER_PAGE_SIZES, useCustomerReturnState } from "./customerListState";

const { Text } = Typography;

/** Yêu cầu U22 từ Website/App chờ NCC đối chiếu giấy tờ. Tự làm mới mỗi phút. */
const U22RequestsPage = () => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveCustomerPermissions(can), [can]);
  const [keyword, setKeyword] = useState(useCustomerReturnState().keyword);
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [paging, setPaging] = useState({ current: 1, pageSize: CUSTOMER_PAGE_SIZES[0] });
  const [reviewingId, setReviewingId] = useState<number | null>(null);
  const page = useU22Requests(
    { keyword: debouncedKeyword || undefined, ...paging },
    permissions.canListU22
  );
  // Lấy từ dữ liệu mới nhất: khách vừa gửi lại hồ sơ thì hộp thoại hiện đúng bản mới
  const reviewing = page.data?.data.find(({ id }) => id === reviewingId);

  const openCustomer = (id: number) =>
    navigate(customerDetailPath(id), {
      state: { returnTo: U22_REQUESTS_ROUTE, keyword: keyword.trim() }
    });

  const columns: TableProps<U22Request>["columns"] = [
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
      width: 145,
      render: (_, request) => (
        <div className="flex min-w-0 flex-col items-start">
          {permissions.canView ? (
            <button
              type="button"
              className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
              onClick={() => openCustomer(request.id)}
            >
              {request.fullName}
            </button>
          ) : (
            <span className="font-medium">{request.fullName}</span>
          )}
          <Text type="secondary" className="text-xs">
            {standardPhone(request.phone) ?? EMPTY}
          </Text>
        </div>
      )
    },
    {
      title: "Ngày sinh",
      key: "birthDay",
      width: 96,
      render: (_, { birthDay, u22Request }) => (
        <div className="flex flex-col">
          <span>{formatDay(birthDay)}</span>
          {u22Request.age !== null && (
            <Text type="secondary" className="text-xs">
              {u22Request.age} tuổi
            </Text>
          )}
        </div>
      )
    },
    { title: "Số CCCD", key: "idCard", width: 122, render: (_, { idCard }) => idCard ?? EMPTY },
    {
      title: "Mã HSSV",
      key: "studentIdCard",
      width: 102,
      render: (_, { studentIdCard }) => studentIdCard ?? EMPTY
    },
    {
      title: "Hạng",
      key: "tier",
      width: 90,
      render: (_, { tier, tierName }) => <CustomerTierTag tier={tier} tierName={tierName} />
    },
    {
      title: "Lưu ý",
      key: "notices",
      width: 150,
      render: (_, { u22Request }) => (
        <div className="flex flex-col items-start gap-1">
          {u22Request.notices.map((notice) => (
            <Tag key={notice} className="m-0!" color={u22NoticeColor(notice)}>
              {U22_NOTICE_LABEL[notice]}
            </Tag>
          ))}
        </div>
      )
    },
    {
      title: "Gửi lúc",
      key: "submittedAt",
      width: 135,
      render: (_, { u22Request }) => formatDateTime(u22Request.submittedAt)
    },
    ...(permissions.canApproveU22
      ? [
          {
            title: "",
            key: "operation",
            width: 88,
            align: "center" as const,
            fixed: "right" as const,
            render: (_: unknown, request: U22Request) => (
              <Button
                size="small"
                icon={<ClipboardCheck size={14} strokeWidth={1.75} />}
                aria-label={`Xử lý yêu cầu của ${request.fullName}`}
                onClick={() => setReviewingId(request.id)}
              >
                Xử lý
              </Button>
            )
          }
        ]
      : [])
  ];

  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={getCustomerErrorMessage(page.error, "Không tải được yêu cầu U22")}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      {debouncedKeyword ? "Không có yêu cầu phù hợp." : "Không có yêu cầu U22 nào đang chờ."}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb items={[{ title: "Quản lý khách hàng" }, "Chờ duyệt U22"]} />}
        right={
          permissions.canListU22 ? (
            <RefreshButton loading={page.isFetching} onRefresh={() => page.refetch()} />
          ) : null
        }
      />
      {permissions.canListU22 ? (
        <>
          <Input.Search
            allowClear
            autoFocus
            aria-label="Tìm yêu cầu U22"
            placeholder="Tên, SĐT, email, CCCD/HSSV"
            className="w-80! max-w-full"
            maxLength={100}
            value={keyword}
            onChange={(event) => {
              setKeyword(event.target.value);
              setPaging((previous) => ({ ...previous, current: 1 }));
            }}
          />
          <AutoHeightTable<U22Request>
            rowKey="id"
            dataSource={page.isError ? [] : (page.data?.data ?? [])}
            columns={columns}
            bordered
            size="small"
            loading={page.isFetching}
            locale={{ emptyText }}
            scroll={{ x: 974 }}
            pagination={{
              ...paging,
              total: page.data?.total ?? 0,
              size: "middle",
              pageSizeOptions: CUSTOMER_PAGE_SIZES,
              showSizeChanger: true,
              showTotal: (total) => `Tổng ${formatNumber(total)} yêu cầu`,
              onChange: (current, pageSize) =>
                setPaging({ current: pageSize === paging.pageSize ? current : 1, pageSize })
            }}
          />
        </>
      ) : (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem yêu cầu U22"
          description="Liên hệ quản trị viên cấp quyền “Xem DS” của mục Duyệt U22."
        />
      )}
      {reviewing && (
        <U22ReviewModal
          key={reviewing.id}
          customer={reviewing}
          request={reviewing.u22Request}
          onClose={() => setReviewingId(null)}
          onOpenCustomer={permissions.canView ? openCustomer : undefined}
        />
      )}
    </div>
  );
};

export default U22RequestsPage;
