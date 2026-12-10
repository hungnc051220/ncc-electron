import { MoreOutlined } from "@ant-design/icons";
import { usePartnerCredentials } from "@renderer/hooks/partners/usePartners";
import type {
  IssuedPartnerCredential,
  Partner,
  PartnerConnectionInfo,
  PartnerCredential,
  PartnerEnvironment
} from "@shared/types";
import {
  Alert,
  Button,
  Dropdown,
  Empty,
  Switch,
  Table,
  Tooltip,
  Typography,
  type MenuProps,
  type TableProps
} from "antd";
import { KeyRound, OctagonX } from "lucide-react";
import { useMemo, useState } from "react";
import {
  classifyPartnerError,
  countUsableCredentials,
  formatPartnerDateTime,
  formatTokenTtl,
  getCredentialActions,
  getCredentialState,
  maskSecretHint,
  MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT,
  PARTNER_ENVIRONMENT_LABEL,
  type PartnerCredentialState,
  type PartnerPermissions
} from "../partner.utils";
import CopyButton from "./CopyButton";
import {
  AllowedIpsModal,
  IssueCredentialModal,
  RevokeCredentialModal,
  RotateCredentialModal
} from "./PartnerCredentialModals";
import PartnerSecretModal from "./PartnerSecretModal";
import { CredentialStateTag, PartnerEnvironmentTag } from "./PartnerTags";

const { Text } = Typography;

interface PartnerConnectionTabProps {
  partner: Partner;
  permissions: PartnerPermissions;
  connectionInfo: PartnerConnectionInfo | undefined;
  connectionInfoError: unknown;
}

type CredentialDialog =
  | { kind: "issue" }
  | { kind: "rotate"; credential: PartnerCredential }
  | { kind: "ips"; credential: PartnerCredential }
  | { kind: "revoke"; credential: PartnerCredential }
  | { kind: "revokeAll" };

const STATE_ORDER: Record<PartnerCredentialState, number> = {
  active: 0,
  grace: 1,
  expired: 2,
  revoked: 3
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
      STATE_ORDER[getCredentialState(a)] - STATE_ORDER[getCredentialState(b)] ||
      b.createdAt.localeCompare(a.createdAt)
  );

const EnvironmentBanner = ({ environment }: { environment: PartnerEnvironment | null }) => {
  if (!environment)
    return (
      <Alert
        type="warning"
        showIcon
        title="Máy chủ đang kết nối chưa cấu hình môi trường Partner API (PARTNER_API_ENVIRONMENT): chưa cấp được thông tin kết nối."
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
          ? "Thông tin kết nối cấp tại đây dùng để BÁN VÉ THẬT. Chỉ cấp khi đại lý đã kiểm thử xong trên Sandbox."
          : "Thông tin kết nối cấp tại đây chỉ dùng được trên máy chủ Sandbox (thử nghiệm)."
      }
    />
  );
};

const GuideValue = ({ value, label }: { value: string | null; label: string }) =>
  value ? (
    <span className="flex min-w-0 items-center gap-1">
      <Text className="min-w-0 break-all">{value}</Text>
      <CopyButton
        value={value}
        label={`Sao chép ${label}`}
        successMessage={`Đã sao chép ${label}`}
      />
    </span>
  ) : (
    <Text type="secondary">Chưa cấu hình</Text>
  );

/** Hướng dẫn kết nối (GET connection-info): URL, token, giới hạn gọi, kiểm tra IP của máy chủ này. */
const ConnectionGuide = ({ info }: { info: PartnerConnectionInfo }) => (
  <section className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
    <h3 className="mt-0 mb-2 text-sm font-semibold">Hướng dẫn kết nối cho đại lý</h3>
    {!info.available && (
      <Alert
        className="mb-2"
        type="warning"
        showIcon
        title="Partner API chưa bật hoặc chưa cấu hình đủ trên máy chủ này: đại lý chưa gọi được API."
      />
    )}
    <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
      <dt className="text-slate-500 dark:text-slate-400">Base URL</dt>
      <dd className="m-0 min-w-0">
        <GuideValue value={info.baseUrl} label="Base URL" />
      </dd>
      <dt className="text-slate-500 dark:text-slate-400">Token URL</dt>
      <dd className="m-0 min-w-0">
        <GuideValue value={info.tokenUrl} label="Token URL" />
      </dd>
      <dt className="text-slate-500 dark:text-slate-400">Đặc tả API</dt>
      <dd className="m-0">Phiên bản {info.specVersion}</dd>
      <dt className="text-slate-500 dark:text-slate-400">Access token</dt>
      <dd className="m-0">Hiệu lực {formatTokenTtl(info.tokenTtlSeconds)}</dd>
      <dt className="text-slate-500 dark:text-slate-400">Giới hạn gọi API</dt>
      <dd className="m-0">
        {info.rateLimitPerMinute
          ? `${info.rateLimitPerMinute} yêu cầu/phút cho mỗi thông tin kết nối`
          : "—"}
      </dd>
      <dt className="text-slate-500 dark:text-slate-400">Kiểm tra IP</dt>
      <dd className="m-0">
        {info.ipAllowlistEnforced
          ? "Đang bật: chỉ IP trong danh sách được gọi API"
          : "Đang tắt: danh sách IP được lưu nhưng chưa áp dụng"}
      </dd>
    </dl>
    <ol className="mt-2 mb-0 space-y-0.5 pl-5 text-sm">
      <li>Bàn giao Client ID và Client secret cho đại lý qua kênh bảo mật.</li>
      <li>
        Đại lý lấy access token: POST Token URL với grant_type=client_credentials, gửi client_id và
        client_secret trong body (form hoặc JSON) hoặc qua HTTP Basic (chỉ dùng một cách).
      </li>
      <li>
        Gọi API tại Base URL kèm header “Authorization: Bearer &lt;access token&gt;”; token hết hạn
        thì lấy token mới.
      </li>
    </ol>
  </section>
);

const AllowedIpsCell = ({ credential }: { credential: PartnerCredential }) => {
  const ips = credential.allowedIps;
  if (!ips.length)
    return (
      <Text type="warning" className="text-xs">
        Chưa có IP (bị từ chối khi bật kiểm tra IP)
      </Text>
    );
  const shown = ips.slice(0, 2);
  return (
    <Tooltip title={ips.length > shown.length ? ips.join(", ") : undefined}>
      <div className="flex flex-col text-xs">
        {shown.map((ip) => (
          <span key={ip} className="break-all">
            {ip}
          </span>
        ))}
        {ips.length > shown.length && (
          <span className="text-slate-500 dark:text-slate-400">
            +{ips.length - shown.length} địa chỉ khác
          </span>
        )}
      </div>
    </Tooltip>
  );
};

const StateCell = ({ credential }: { credential: PartnerCredential }) => {
  const state = getCredentialState(credential);
  return (
    <div className="flex flex-col items-start gap-0.5 text-xs">
      <CredentialStateTag credential={credential} />
      {state === "grace" && credential.expiresAt && (
        <span>Hết hạn {formatPartnerDateTime(credential.expiresAt)}</span>
      )}
      {state === "expired" && credential.expiresAt && (
        <span>Từ {formatPartnerDateTime(credential.expiresAt)}</span>
      )}
      {state === "revoked" && (
        <Tooltip title={credential.revokeReason ? `Lý do: ${credential.revokeReason}` : undefined}>
          <span>
            {formatPartnerDateTime(credential.revokedAt)}
            {credential.revokedBy ? ` · ${credential.revokedBy}` : ""}
          </span>
        </Tooltip>
      )}
    </div>
  );
};

/**
 * Tab "Kết nối API": môi trường của máy chủ, hướng dẫn kết nối, bảng thông tin kết nối (chỉ metadata, secret chỉ còn
 * 4 ký tự cuối) và các thao tác cấp / thay / sửa IP / thu hồi / dừng khẩn cấp theo quyền `partner_credentials`.
 */
const PartnerConnectionTab = ({
  partner,
  permissions,
  connectionInfo,
  connectionInfoError
}: PartnerConnectionTabProps) => {
  const access = permissions.credentials;
  const credentials = usePartnerCredentials(partner.id, access.canView);
  const [dialog, setDialog] = useState<CredentialDialog | null>(null);
  const [showInactive, setShowInactive] = useState(false);
  // Secret vừa cấp/thay: chỉ sống ở đây cho tới khi đóng modal hiển thị một lần.
  const [issued, setIssued] = useState<IssuedPartnerCredential | null>(null);

  const serverEnvironment =
    credentials.data?.serverEnvironment ?? connectionInfo?.environment ?? null;
  const items = useMemo(() => credentials.data?.items ?? [], [credentials.data]);
  const usableInServer = countUsableCredentials(items, serverEnvironment);
  const limitReached = usableInServer >= MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT;
  const hasActive = items.some((item) => item.status === "ACTIVE");
  const visibleItems = useMemo(() => {
    const sorted = sortCredentials(items, serverEnvironment);
    return showInactive
      ? sorted
      : sorted.filter((item) => ["active", "grace"].includes(getCredentialState(item)));
  }, [items, serverEnvironment, showInactive]);
  const hiddenCount = items.length - visibleItems.length;

  const close = () => setDialog(null);

  const remainingAfterRevoke = (credential: PartnerCredential) =>
    countUsableCredentials(items, credential.environment) - (credential.usable ? 1 : 0);

  const menuItems = (credential: PartnerCredential): NonNullable<MenuProps["items"]> => {
    const actions = getCredentialActions(credential, serverEnvironment);
    return [
      ...(access.canUpdate && actions.canRotate
        ? [{ key: "rotate", label: "Thay (secret mới)" }]
        : []),
      ...(access.canUpdate && actions.canEditIps
        ? [{ key: "ips", label: "Sửa danh sách IP" }]
        : []),
      ...(access.canRevoke && actions.canRevoke
        ? [{ key: "revoke", label: "Thu hồi", danger: true }]
        : [])
    ];
  };

  const columns: TableProps<PartnerCredential>["columns"] = [
    {
      title: "Client ID",
      key: "clientId",
      width: 230,
      render: (_, credential) => (
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-1">
            <Text strong className="min-w-0 break-all">
              {credential.clientId}
            </Text>
            <CopyButton
              value={credential.clientId}
              label={`Sao chép Client ID ${credential.clientId}`}
              successMessage="Đã sao chép Client ID"
            />
          </div>
          <Text type="secondary" className="block text-xs">
            #{credential.id} · Secret {maskSecretHint(credential.secretHint)}
          </Text>
        </div>
      )
    },
    {
      title: "Môi trường",
      key: "environment",
      width: 110,
      render: (_, credential) => (
        <Tooltip title={PARTNER_ENVIRONMENT_LABEL[credential.environment]}>
          <span>
            <PartnerEnvironmentTag environment={credential.environment} />
          </span>
        </Tooltip>
      )
    },
    {
      title: "Trạng thái",
      key: "state",
      width: 140,
      render: (_, credential) => <StateCell credential={credential} />
    },
    {
      title: "IP được phép",
      key: "allowedIps",
      width: 170,
      render: (_, credential) => <AllowedIpsCell credential={credential} />
    },
    {
      title: "Cấp token gần nhất",
      key: "lastTokenIssuedAt",
      width: 120,
      render: (_, credential) =>
        credential.lastTokenIssuedAt ? (
          formatPartnerDateTime(credential.lastTokenIssuedAt)
        ) : (
          <Text type="secondary">Chưa dùng</Text>
        )
    },
    {
      title: "Tạo",
      key: "created",
      width: 120,
      render: (_, credential) => (
        <Tooltip title={credential.note ? `Ghi chú: ${credential.note}` : undefined}>
          <div className="flex flex-col text-xs">
            <span>{formatPartnerDateTime(credential.createdAt)}</span>
            <span className="text-slate-500 dark:text-slate-400">{credential.createdBy}</span>
          </div>
        </Tooltip>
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
              onClick: ({ key }) =>
                setDialog({ kind: key as "rotate" | "ips" | "revoke", credential })
            }}
          >
            <Button
              type="text"
              size="small"
              aria-label={`Thao tác ${credential.clientId}`}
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
      ? `Môi trường này đã có ${MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} thông tin kết nối hiệu lực: thu hồi bớt trước khi cấp mới`
      : undefined;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-4">
      <EnvironmentBanner environment={serverEnvironment} />
      {connectionInfo ? (
        <ConnectionGuide info={connectionInfo} />
      ) : connectionInfoError ? (
        <Alert
          type="error"
          showIcon
          title={
            classifyPartnerError(connectionInfoError, "Không tải được hướng dẫn kết nối").message
          }
        />
      ) : null}

      {!access.canView ? (
        <Alert
          type="warning"
          showIcon
          title="Bạn chưa được cấp quyền xem thông tin kết nối"
          description="Liên hệ quản trị viên cấp quyền “Chi tiết” (và Thêm / Sửa / Xóa nếu cần thao tác) của mục “Thông tin kết nối đại lý”."
        />
      ) : (
        <section className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex flex-wrap items-center gap-3">
              <h3 className="m-0 text-sm font-semibold">Thông tin kết nối</h3>
              <span className="inline-flex items-center gap-2 text-sm">
                <Switch size="small" checked={showInactive} onChange={setShowInactive} />
                Hiện cả đã thu hồi / hết hạn
                {!showInactive && hiddenCount > 0 ? ` (${hiddenCount})` : ""}
              </span>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {access.canRevoke && (
                <Tooltip
                  title={hasActive ? undefined : "Không còn thông tin kết nối nào để thu hồi"}
                >
                  <Button
                    danger
                    icon={<OctagonX size={16} />}
                    disabled={!hasActive}
                    onClick={() => setDialog({ kind: "revokeAll" })}
                  >
                    Dừng khẩn cấp
                  </Button>
                </Tooltip>
              )}
              {access.canIssue && (
                <Tooltip title={issueBlockedReason}>
                  <Button
                    type="primary"
                    icon={<KeyRound size={16} />}
                    disabled={!!issueBlockedReason || credentials.isLoading}
                    onClick={() => setDialog({ kind: "issue" })}
                  >
                    Cấp thông tin kết nối
                  </Button>
                </Tooltip>
              )}
            </div>
          </div>
          <Text type="secondary" className="text-xs">
            Client secret chỉ hiện MỘT LẦN khi cấp hoặc thay; bảng chỉ hiện 4 ký tự cuối. Tối đa{" "}
            {MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} thông tin kết nối hiệu lực mỗi môi trường
            {serverEnvironment ? ` (đang có ${usableInServer} ở máy chủ này)` : ""}.
          </Text>
          {credentials.isError ? (
            <Alert
              type="error"
              showIcon
              title={
                classifyPartnerError(credentials.error, "Không tải được thông tin kết nối").message
              }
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
              scroll={{ x: 940 }}
              locale={{
                emptyText: (
                  <Empty
                    image={Empty.PRESENTED_IMAGE_SIMPLE}
                    description={
                      items.length
                        ? "Không có thông tin kết nối còn hiệu lực"
                        : "Đại lý chưa có thông tin kết nối"
                    }
                  />
                )
              }}
            />
          )}
        </section>
      )}

      {dialog?.kind === "issue" && serverEnvironment && (
        <IssueCredentialModal
          partner={partner}
          serverEnvironment={serverEnvironment}
          ipAllowlistEnforced={connectionInfo?.ipAllowlistEnforced}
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
      {dialog?.kind === "ips" && (
        <AllowedIpsModal
          partner={partner}
          credential={dialog.credential}
          ipAllowlistEnforced={connectionInfo?.ipAllowlistEnforced}
          onClose={close}
        />
      )}
      {dialog?.kind === "revoke" && (
        <RevokeCredentialModal
          partner={partner}
          credential={dialog.credential}
          remainingUsable={remainingAfterRevoke(dialog.credential)}
          onClose={close}
        />
      )}
      {dialog?.kind === "revokeAll" && (
        <RevokeCredentialModal partner={partner} credential={null} onClose={close} />
      )}
      {issued && (
        <PartnerSecretModal
          issued={issued}
          partnerName={partner.name}
          tokenUrl={connectionInfo?.tokenUrl ?? null}
          onClose={() => setIssued(null)}
        />
      )}
    </div>
  );
};

export default PartnerConnectionTab;
