import Icon, { MoreOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { usePartnerConnectionInfo, usePartnerPage } from "@renderer/hooks/partners/usePartners";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { Partner, PartnerListQuery, PartnerStatus } from "@shared/types";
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
import { Eye, PlusIcon, SquarePen } from "lucide-react";
import { useMemo, useState } from "react";
import { useNavigate } from "react-router";
import PartnerFormModal from "./components/PartnerFormModal";
import { PartnerEnvironmentTag, PartnerLockTag, PartnerStatusTag } from "./components/PartnerTags";
import {
  classifyPartnerError,
  formatPartnerDateTime,
  getUnavailableMessage,
  PARTNER_STATUS_LABEL,
  partnerDetailPath,
  resolvePartnerPermissions
} from "./partner.utils";

const { Text } = Typography;

type StatusFilter = PartnerStatus | "ALL";

const STATUS_FILTER_OPTIONS = [
  { value: "ALL", label: "Mọi trạng thái" },
  ...(Object.keys(PARTNER_STATUS_LABEL) as PartnerStatus[]).map((value) => ({
    value,
    label: PARTNER_STATUS_LABEL[value]
  }))
];

type FormDialog = { open: false } | { open: true; partner: Partner | null };

/** Danh sách đại lý (Hệ thống › Quản lý đại lý). Bảo mật kết nối, khoá / mở khoá chỉ có ở trang chi tiết. */
const PartnersPage = () => {
  const navigate = useNavigate();
  const { can } = usePermission();
  const permissions = useMemo(() => resolvePartnerPermissions(can), [can]);
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [dialog, setDialog] = useState<FormDialog>({ open: false });

  const query = useMemo<PartnerListQuery>(
    () => ({
      keyword: debouncedKeyword || undefined,
      status: status === "ALL" ? undefined : status,
      current,
      pageSize
    }),
    [current, debouncedKeyword, pageSize, status]
  );
  const page = usePartnerPage(query, permissions.canRead);
  const connectionInfo = usePartnerConnectionInfo(permissions.canRead);
  const hasFilter = !!debouncedKeyword || status !== "ALL";

  const openDetail = (partner: Partner) => navigate(partnerDetailPath(partner.id));

  const menuItems: MenuProps["items"] = [
    { key: "view", icon: <Eye size={16} />, label: "Xem chi tiết" },
    ...(permissions.canUpdate
      ? [{ key: "edit", icon: <SquarePen size={16} />, label: "Sửa thông tin" }]
      : [])
  ];

  const columns: TableProps<Partner>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      width: 50,
      render: (_, __, index) => (current - 1) * pageSize + index + 1
    },
    {
      title: "Mã đại lý",
      key: "code",
      width: 120,
      render: (_, partner) => <Text strong>{partner.code}</Text>
    },
    {
      title: "Tên đại lý",
      key: "name",
      width: 170,
      render: (_, partner) => (
        <button
          type="button"
          className="cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
          onClick={() => openDetail(partner)}
        >
          {partner.name}
        </button>
      )
    },
    {
      title: "Trạng thái",
      key: "status",
      width: 150,
      render: (_, partner) => (
        <div className="flex flex-col items-start gap-1">
          <PartnerStatusTag status={partner.status} />
          {partner.connectionLocked && <PartnerLockTag />}
          {partner.statusReason && (
            <Text type="secondary" className="text-xs" ellipsis={{ tooltip: partner.statusReason }}>
              {partner.statusReason}
            </Text>
          )}
        </div>
      )
    },
    {
      title: "Người liên hệ",
      key: "contact",
      width: 160,
      render: (_, partner) =>
        partner.contactName || partner.contactPhone || partner.contactEmail ? (
          <div className="flex min-w-0 flex-col">
            <span>{partner.contactName ?? "—"}</span>
            {(partner.contactPhone || partner.contactEmail) && (
              <Text
                type="secondary"
                className="text-xs"
                ellipsis={{ tooltip: partner.contactEmail ?? undefined }}
              >
                {[partner.contactPhone, partner.contactEmail].filter(Boolean).join(" · ")}
              </Text>
            )}
          </div>
        ) : (
          <Text type="secondary">—</Text>
        )
    },
    {
      title: "API Key / truy cập",
      key: "credentials",
      width: 150,
      render: (_, partner) => (
        <div className="flex flex-col">
          {partner.activeCredentialCount > 0 ? (
            <span>{partner.activeCredentialCount} hiệu lực</span>
          ) : (
            <Text type="secondary">Chưa có API Key</Text>
          )}
          <Text type="secondary" className="text-xs">
            {partner.lastAccessAt
              ? `Truy cập ${formatPartnerDateTime(partner.lastAccessAt)}`
              : "Chưa có request"}
          </Text>
        </div>
      )
    },
    {
      title: "Cập nhật",
      key: "updated",
      width: 110,
      render: (_, partner) => (
        <div className="flex flex-col text-xs">
          <span>{formatPartnerDateTime(partner.updatedAt ?? partner.createdAt)}</span>
          <span className="text-slate-500 dark:text-slate-400">
            {partner.updatedBy ?? partner.createdBy}
          </span>
        </div>
      )
    },
    {
      title: "",
      key: "operation",
      width: 50,
      align: "center",
      fixed: "right",
      render: (_, partner) => (
        <Dropdown
          arrow
          trigger={["click"]}
          menu={{
            items: menuItems,
            onClick: ({ key }) =>
              key === "edit" ? setDialog({ open: true, partner }) : openDetail(partner)
          }}
        >
          <Button
            type="text"
            size="small"
            aria-label={`Thao tác ${partner.name}`}
            icon={<MoreOutlined />}
          />
        </Dropdown>
      )
    }
  ];

  const emptyText = page.isError ? (
    <div className="py-6">
      <Alert
        type="error"
        showIcon
        title={classifyPartnerError(page.error, "Không tải được danh sách đại lý").message}
        action={
          <Button size="small" onClick={() => void page.refetch()}>
            Thử lại
          </Button>
        }
      />
    </div>
  ) : hasFilter ? (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      Không có đại lý phù hợp với bộ lọc.
    </div>
  ) : (
    <div className="py-6 text-slate-500 dark:text-slate-400">
      Chưa có đại lý nào.
      {permissions.canCreate && (
        <div className="mt-2">
          <Button type="primary" onClick={() => setDialog({ open: true, partner: null })}>
            Thêm đại lý đầu tiên
          </Button>
        </div>
      )}
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          permissions.canRead ? (
            <>
              <RefreshButton
                loading={page.isFetching}
                onRefresh={() => Promise.all([page.refetch(), connectionInfo.refetch()])}
              />
              {permissions.canCreate && (
                <Button
                  type="primary"
                  icon={<Icon component={PlusIcon} />}
                  onClick={() => setDialog({ open: true, partner: null })}
                >
                  Thêm đại lý
                </Button>
              )}
            </>
          ) : null
        }
      />
      {!permissions.canRead ? (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem đại lý"
          description="Liên hệ quản trị viên cấp quyền “Truy cập”, “Xem DS” hoặc “Chi tiết” của mục Quản lý đại lý."
        />
      ) : (
        <>
          {connectionInfo.data && (
            <Alert
              type={connectionInfo.data.environment === "PRODUCTION" ? "warning" : "info"}
              showIcon
              title={
                <span className="inline-flex flex-wrap items-center gap-2">
                  Máy chủ đang kết nối:
                  <PartnerEnvironmentTag environment={connectionInfo.data.environment} />
                  <span>Đại lý, API Key và giao dịch dưới đây thuộc máy chủ này.</span>
                </span>
              }
            />
          )}
          {connectionInfo.data && !connectionInfo.data.available && (
            <Alert
              type="warning"
              showIcon
              title={getUnavailableMessage(connectionInfo.data.unavailableReason)}
            />
          )}
          <div className="flex flex-wrap items-center gap-2">
            <Input.Search
              allowClear
              aria-label="Tìm đại lý"
              placeholder="Tìm theo mã, tên đại lý, người liên hệ"
              className="w-72! max-w-full"
              maxLength={100}
              value={keyword}
              onChange={(event) => {
                setKeyword(event.target.value);
                setCurrent(1);
              }}
              onSearch={(value) => {
                setKeyword(value);
                setCurrent(1);
              }}
            />
            <Select<StatusFilter>
              aria-label="Lọc theo trạng thái đại lý"
              className="w-48"
              value={status}
              options={STATUS_FILTER_OPTIONS}
              onChange={(value) => {
                setStatus(value);
                setCurrent(1);
              }}
            />
          </div>
          <AutoHeightTable<Partner>
            rowKey="id"
            dataSource={page.isError ? [] : (page.data?.items ?? [])}
            columns={columns}
            bordered
            size="small"
            loading={page.isFetching}
            locale={{ emptyText }}
            scroll={{ x: 960 }}
            pagination={{
              current,
              pageSize,
              total: page.data?.total ?? 0,
              size: "middle",
              pageSizeOptions: [20, 50, 100],
              showSizeChanger: true,
              onChange: (nextPage, nextPageSize) => {
                setCurrent(nextPageSize !== pageSize ? 1 : nextPage);
                setPageSize(nextPageSize);
              },
              showTotal: (total) => `Tổng ${formatNumber(total)} đại lý`
            }}
          />
        </>
      )}
      {dialog.open && (
        <PartnerFormModal
          partner={dialog.partner}
          onClose={() => setDialog({ open: false })}
          onCreated={openDetail}
        />
      )}
    </div>
  );
};

export default PartnersPage;
