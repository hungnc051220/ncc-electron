import { MoreOutlined } from "@ant-design/icons";
import { usePartnerCredentials } from "@renderer/hooks/partners/usePartners";
import type {
  IssuedPartnerCredential,
  Partner,
  PartnerConnectionInfo,
  PartnerCredential,
  PartnerCredentialState,
  PartnerEnvironment
} from "@shared/types";
import {
  Alert,
  Button,
  Dropdown,
  Empty,
  Switch,
  Table,
  Tag,
  Tooltip,
  Typography,
  type MenuProps,
  type TableProps
} from "antd";
import { KeyRound, SquarePen } from "lucide-react";
import { useMemo, useState } from "react";
import {
  classifyPartnerError,
  countUsableCredentials,
  formatPartnerDateTime,
  getCredentialActions,
  MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT,
  type PartnerPermissions
} from "../partner.utils";
import CopyButton from "./CopyButton";
import {
  IssueCredentialModal,
  RevokeCredentialModal,
  RotateCredentialModal
} from "./PartnerCredentialModals";
import PartnerSecretModal from "./PartnerSecretModal";
import PartnerSecurityModal from "./PartnerSecurityModal";
import { CredentialStateTag, PartnerEnvironmentTag } from "./PartnerTags";

const { Text } = Typography;

interface PartnerSecurityTabProps {
  partner: Partner;
  permissions: PartnerPermissions;
  connectionInfo: PartnerConnectionInfo | undefined;
}

type SecurityDialog =
  | { kind: "issue" }
  | { kind: "rotate"; credential: PartnerCredential }
  | { kind: "revoke"; credential: PartnerCredential }
  | { kind: "settings" };

const STATE_ORDER: Record<PartnerCredentialState, number> = {
  ACTIVE: 0,
  GRACE_PERIOD: 1,
  EXPIRED: 2,
  REVOKED: 3
};

/** Môi trường của máy chủ trước, rồi theo trạng thái (hiệu lực → chuyển tiếp → hết hạn → thu hồi), mới trước. */
const sortCredentials = (
  items: PartnerCredential[],
  serverEnvironment: PartnerEnvironment | null
) =>
  [...items].sort(
    (a, b) =>
      Number(b.environment === serverEnvironment) - Number(a.environment === serverEnvironment) ||
      a.environment.localeCompare(b.environment) ||
      (STATE_ORDER[a.state] ?? 9) - (STATE_ORDER[b.state] ?? 9) ||
      b.createdAt.localeCompare(a.createdAt)
  );

const EnvironmentBanner = ({ environment }: { environment: PartnerEnvironment | null }) => {
  if (!environment)
    return (
      <Alert
        type="warning"
        showIcon
        title="Máy chủ đang kết nối chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT): chưa cấp được API Key."
      />
    );
  return (
    <Alert
      type={environment === "PRODUCTION" ? "warning" : "info"}
      showIcon
      title={
        <span className="inline-flex flex-wrap items-center gap-2">
          Máy chủ đang kết nối: <PartnerEnvironmentTag environment={environment} />
        </span>
      }
      description={
        environment === "PRODUCTION"
          ? "API Key cấp tại đây dùng để BÁN VÉ THẬT. Chỉ cấp khi đại lý đã kiểm thử xong trên Sandbox."
          : "API Key cấp tại đây chỉ dùng được trên máy chủ Sandbox (thử nghiệm)."
      }
    />
  );
};

/** IP Whitelist + giới hạn request/phút của đại lý (đọc từ chi tiết đại lý, quyền đọc `partners`). */
const SecuritySettings = ({
  partner,
  canEdit,
  onEdit
}: {
  partner: Partner;
  canEdit: boolean;
  onEdit: () => void;
}) => (
  <section className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
    <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
      <h3 className="m-0 text-sm font-semibold">IP Whitelist và giới hạn request</h3>
      {canEdit && (
        <Button size="small" icon={<SquarePen size={14} />} onClick={onEdit}>
          Sửa IP Whitelist / giới hạn
        </Button>
      )}
    </div>
    {partner.ipWhitelistEnabled && partner.allowedIps.length === 0 && (
      <Alert
        className="mb-2"
        type="error"
        showIcon
        title="IP Whitelist đang bật nhưng chưa có IP. Mọi request của đại lý sẽ bị từ chối."
      />
    )}
    {!partner.ipWhitelistEnabled && (
      <Alert
        className="mb-2"
        type="warning"
        showIcon
        title="IP Whitelist đang tắt (ngoại lệ): nhận request từ mọi IP."
        description={
          partner.ipWhitelistNote ? `Lý do ngoại lệ: ${partner.ipWhitelistNote}` : undefined
        }
      />
    )}
    <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      <dt className="text-slate-500 dark:text-slate-400">IP Whitelist</dt>
      <dd className="m-0">
        <Tag className="m-0!" color={partner.ipWhitelistEnabled ? "success" : "warning"}>
          {partner.ipWhitelistEnabled ? "Đang bật" : "Đang tắt"}
        </Tag>
      </dd>
      <dt className="text-slate-500 dark:text-slate-400">IP được phép</dt>
      <dd className="m-0 min-w-0">
        {partner.allowedIps.length ? (
          <div className="flex flex-wrap gap-1">
            {partner.allowedIps.map((ip) => (
              <Tag key={ip} className="m-0! break-all whitespace-normal">
                {ip}
              </Tag>
            ))}
          </div>
        ) : (
          <Text type="secondary">Chưa có IP</Text>
        )}
      </dd>
      <dt className="text-slate-500 dark:text-slate-400">Giới hạn request/phút</dt>
      <dd className="m-0">
        {partner.effectiveRateLimitPerMinute ?? "—"}
        <Text type="secondary">
          {partner.rateLimitPerMinute !== null ? " (riêng cho đại lý)" : " (mặc định máy chủ)"}
        </Text>
      </dd>
    </dl>
  </section>
);

const StateCell = ({ credential }: { credential: PartnerCredential }) => (
  <div className="flex flex-col items-start gap-0.5 text-xs">
    <CredentialStateTag credential={credential} />
    {credential.state === "GRACE_PERIOD" && credential.expiresAt && (
      <span>Dùng được tới {formatPartnerDateTime(credential.expiresAt)}</span>
    )}
    {credential.state === "REVOKED" && (
      <Tooltip title={credential.revokeReason ? `Lý do: ${credential.revokeReason}` : undefined}>
        <span>
          {formatPartnerDateTime(credential.revokedAt)}
          {credential.revokedBy ? ` · ${credential.revokedBy}` : ""}
        </span>
      </Tooltip>
    )}
  </div>
);

/**
 * Tab "Bảo mật kết nối": môi trường máy chủ, IP Whitelist + giới hạn request (đại lý), danh sách API Key (chỉ metadata,
 * không bao giờ có Secret Key) và các thao tác cấp / thay / thu hồi theo quyền `partner_credentials`.
 */
const PartnerSecurityTab = ({ partner, permissions, connectionInfo }: PartnerSecurityTabProps) => {
  const access = permissions.credentials;
  const credentials = usePartnerCredentials(partner.id, access.canView);
  const [dialog, setDialog] = useState<SecurityDialog | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  // Secret Key vừa cấp/thay: chỉ sống ở đây cho tới khi đóng modal hiển thị một lần.
  const [issued, setIssued] = useState<IssuedPartnerCredential | null>(null);

  const serverEnvironment =
    credentials.data?.serverEnvironment ?? connectionInfo?.environment ?? null;
  const items = useMemo(() => credentials.data?.items ?? [], [credentials.data]);
  const usableInServer = countUsableCredentials(items, serverEnvironment);
  const limitReached = usableInServer >= MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT;
  const visibleItems = useMemo(() => {
    const sorted = sortCredentials(items, serverEnvironment);
    return showInactive
      ? sorted
      : sorted.filter((item) => item.state === "ACTIVE" || item.state === "GRACE_PERIOD");
  }, [items, serverEnvironment, showInactive]);
  const hiddenCount = items.length - visibleItems.length;

  const close = () => setDialog(null);

  const menuItems = (credential: PartnerCredential): NonNullable<MenuProps["items"]> => {
    const actions = getCredentialActions(credential, serverEnvironment);
    return [
      ...(access.canUpdate && actions.canRotate ? [{ key: "rotate", label: "Thay API Key" }] : []),
      ...(access.canRevoke && actions.canRevoke
        ? [{ key: "revoke", label: "Thu hồi", danger: true }]
        : [])
    ];
  };

  const columns: TableProps<PartnerCredential>["columns"] = [
    {
      title: "API Key",
      key: "apiKey",
      width: 250,
      render: (_, credential) => (
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1">
            <Text strong className="min-w-0 break-all">
              {credential.apiKey}
            </Text>
            <CopyButton
              value={credential.apiKey}
              label={`Sao chép API Key ${credential.apiKey}`}
              successMessage="Đã sao chép API Key"
            />
          </div>
          {/* Lịch sử hoạt động gọi API Key theo "Credential #Id" (log không có giá trị API Key). */}
          <Text type="secondary" className="block text-xs">
            Credential #{credential.id}
            {credential.note ? ` · ${credential.note}` : ""}
          </Text>
        </div>
      )
    },
    {
      title: "Môi trường",
      key: "environment",
      width: 105,
      render: (_, credential) => <PartnerEnvironmentTag environment={credential.environment} />
    },
    {
      title: "Trạng thái",
      key: "state",
      width: 140,
      render: (_, credential) => <StateCell credential={credential} />
    },
    {
      title: "Hết hạn",
      key: "expiresAt",
      width: 110,
      render: (_, credential) =>
        credential.expiresAt ? (
          <span className="text-xs">{formatPartnerDateTime(credential.expiresAt)}</span>
        ) : (
          <Text type="secondary" className="text-xs">
            Không thời hạn
          </Text>
        )
    },
    {
      title: "Dùng gần nhất",
      key: "lastUsed",
      width: 135,
      render: (_, credential) =>
        credential.lastUsedAt ? (
          <div className="flex flex-col text-xs">
            <span>{formatPartnerDateTime(credential.lastUsedAt)}</span>
            {credential.lastUsedIp && (
              <span className="break-all text-slate-500 dark:text-slate-400">
                IP {credential.lastUsedIp}
              </span>
            )}
          </div>
        ) : (
          <Text type="secondary" className="text-xs">
            Chưa dùng
          </Text>
        )
    },
    {
      title: "Tạo",
      key: "created",
      width: 115,
      render: (_, credential) => (
        <div className="flex flex-col text-xs">
          <span>{formatPartnerDateTime(credential.createdAt)}</span>
          <span className="text-slate-500 dark:text-slate-400">{credential.createdBy}</span>
        </div>
      )
    },
    {
      title: "",
      key: "operation",
      width: 50,
      align: "center",
      fixed: "right",
      render: (_, credential) => {
        const itemsForRow = menuItems(credential);
        if (!itemsForRow.length) return null;
        return (
          <Dropdown
            arrow
            trigger={["click"]}
            menu={{
              items: itemsForRow,
              onClick: ({ key }) => setDialog({ kind: key as "rotate" | "revoke", credential })
            }}
          >
            <Button
              type="text"
              size="small"
              aria-label={`Thao tác ${credential.apiKey}`}
              icon={<MoreOutlined />}
            />
          </Dropdown>
        );
      }
    }
  ];

  const issueBlockedReason = !serverEnvironment
    ? "Máy chủ chưa cấu hình môi trường Partner API"
    : limitReached
      ? `Môi trường này đã có ${MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} API Key hiệu lực: thu hồi bớt trước khi cấp mới`
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-4">
      <EnvironmentBanner environment={serverEnvironment} />
      <SecuritySettings
        partner={partner}
        canEdit={access.canUpdate}
        onEdit={() => setDialog({ kind: "settings" })}
      />

      {!access.canView ? (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem API Key của đại lý"
          description="Liên hệ quản trị viên cấp quyền “Chi tiết” (và Thêm / Sửa / Xóa nếu cần thao tác) của mục “Bảo mật kết nối đại lý”."
        />
      ) : (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="m-0 text-sm font-semibold">API Key</h3>
              <span className="inline-flex items-center gap-2 text-sm">
                <Switch
                  size="small"
                  aria-label="Hiện cả API Key đã thu hồi / hết hạn"
                  checked={showInactive}
                  onChange={setShowInactive}
                />
                Hiện cả đã thu hồi / hết hạn
                {!showInactive && hiddenCount > 0 ? ` (${hiddenCount})` : ""}
              </span>
            </div>
            {access.canIssue && (
              <Tooltip title={issueBlockedReason}>
                <Button
                  type="primary"
                  icon={<KeyRound size={16} />}
                  disabled={!!issueBlockedReason || credentials.isLoading}
                  onClick={() => setDialog({ kind: "issue" })}
                >
                  Cấp API Key
                </Button>
              </Tooltip>
            )}
          </div>
          <Text type="secondary" className="text-xs">
            Mỗi API Key đi kèm một Secret Key dùng ký (HMAC-SHA256) mọi request. Secret Key chỉ hiện
            MỘT LẦN khi cấp hoặc thay, NCC chỉ lưu bản mã hoá. Tối đa{" "}
            {MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} API Key hiệu lực mỗi môi trường
            {serverEnvironment ? ` (đang có ${usableInServer} ở máy chủ này)` : ""}.
          </Text>
          {credentials.isError ? (
            <Alert
              type="error"
              showIcon
              title={classifyPartnerError(credentials.error, "Không tải được API Key").message}
              action={
                <Button size="small" onClick={() => void credentials.refetch()}>
                  Thử lại
                </Button>
              }
            />
          ) : (
            <Table<PartnerCredential>
              rowKey="id"
              size="small"
              bordered
              loading={credentials.isFetching}
              dataSource={visibleItems}
              columns={columns}
              pagination={false}
              scroll={{ x: 900 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      items.length ? "Không có API Key còn hiệu lực" : "Đại lý chưa có API Key"
                    }
                  />
                )
              }}
            />
          )}
        </section>
      )}

      {dialog?.kind === "settings" && (
        <PartnerSecurityModal
          partner={partner}
          defaultRateLimitPerMinute={connectionInfo?.defaultRateLimitPerMinute ?? null}
          onClose={close}
        />
      )}
      {dialog?.kind === "issue" && serverEnvironment && (
        <IssueCredentialModal
          partner={partner}
          serverEnvironment={serverEnvironment}
          usableCount={usableInServer}
          onIssued={setIssued}
          onClose={close}
        />
      )}
      {dialog?.kind === "rotate" && (
        <RotateCredentialModal
          partner={partner}
          credential={dialog.credential}
          limitReached={limitReached}
          onIssued={setIssued}
          onClose={close}
        />
      )}
      {dialog?.kind === "revoke" && (
        <RevokeCredentialModal
          partner={partner}
          credential={dialog.credential}
          remainingUsable={
            countUsableCredentials(items, dialog.credential.environment) -
            (dialog.credential.usable ? 1 : 0)
          }
          onClose={close}
        />
      )}
      {issued && (
        <PartnerSecretModal
          issued={issued}
          partnerName={partner.name}
          baseUrl={connectionInfo?.baseUrl ?? null}
          onClose={() => setIssued(null)}
        />
      )}
    </div>
  );
};

export default PartnerSecurityTab;
