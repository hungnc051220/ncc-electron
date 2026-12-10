import { partnerKeys } from "@renderer/hooks/partners/keys";
import type { Partner } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Descriptions, Tag, Tooltip, type DescriptionsProps } from "antd";
import { Lock, LockOpen } from "lucide-react";
import { useState } from "react";
import {
  formatPartnerByline,
  formatPartnerDateTime,
  getPartnerStatusChanges,
  NEED_APPROVE_HINT,
  NEED_CREDENTIAL_UPDATE_HINT,
  type PartnerPermissions,
  type PartnerStatusChange
} from "../partner.utils";
import PartnerActivityTab from "./PartnerActivityTab";
import { LockConnectionModal, UnlockConnectionModal } from "./PartnerLockModals";
import PartnerStatusModal from "./PartnerStatusModal";
import { PartnerLockTag, PartnerStatusTag } from "./PartnerTags";

interface PartnerStatusTabProps {
  partner: Partner;
  permissions: PartnerPermissions;
}

type StatusDialog =
  | { kind: "status"; change: PartnerStatusChange }
  | { kind: "lock" }
  | { kind: "unlock" };

/** Hai cách dừng bán: đúng hành vi backend Partner API V2. */
const STOP_GUIDE = [
  {
    title: "Chờ tích hợp",
    text: "Đã tạo hồ sơ, cấp được API Key nhưng máy chủ từ chối mọi request của đại lý cho tới khi kích hoạt."
  },
  { title: "Hoạt động", text: "Đại lý gọi Partner API và tạo đơn bán vé." },
  {
    title: "Tạm dừng bán vé mới (dừng có kiểm soát, quyền Duyệt)",
    text: "Không nhận đơn mới; đơn đang giữ ghế vẫn xác nhận / huỷ được, tra cứu vẫn hoạt động. Tiếp tục bán vé mới bất cứ lúc nào."
  },
  {
    title: "Khoá kết nối (khẩn cấp, quyền Sửa của Bảo mật kết nối đại lý)",
    text: "Mọi server từ chối mọi request chậm nhất sau 60 giây (thường ngay lập tức), kể cả xác nhận đơn đang giữ ghế. Không huỷ vé/đơn đã thanh toán, không hoàn tiền tự động. Mở khoá được."
  }
];

/**
 * Tab "Hoạt động & trạng thái": truy cập gần nhất, đơn đang giữ ghế, Tạm dừng / Tiếp tục bán vé mới (quyền "Duyệt"),
 * Khoá / Mở khoá kết nối (quyền `partner_credentials.update`) và lịch sử hoạt động.
 */
const PartnerStatusTab = ({ partner, permissions }: PartnerStatusTabProps) => {
  const queryClient = useQueryClient();
  const [dialog, setDialog] = useState<StatusDialog | null>(null);
  const statusChanges = getPartnerStatusChanges(partner.status);
  const canLock = permissions.credentials.canUpdate;

  const openLock = (kind: "lock" | "unlock") => {
    // Số đơn đang giữ ghế đổi liên tục: đọc lại chi tiết khi mở hộp thoại.
    void queryClient.invalidateQueries({ queryKey: partnerKeys.detail(partner.id) });
    setDialog({ kind });
  };

  const items: DescriptionsProps["items"] = [
    {
      key: "status",
      label: "Trạng thái bán vé",
      children: (
        <div className="flex flex-col items-start gap-0.5">
          <PartnerStatusTag status={partner.status} />
          {partner.statusChangedAt && (
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Đổi lúc {formatPartnerDateTime(partner.statusChangedAt)}
            </span>
          )}
          {partner.statusReason && <span>Lý do: {partner.statusReason}</span>}
        </div>
      )
    },
    {
      key: "connection",
      label: "Kết nối",
      children: partner.connectionLocked ? (
        <div className="flex flex-col items-start gap-0.5">
          <PartnerLockTag />
          <span className="text-xs text-slate-500 dark:text-slate-400">
            {formatPartnerByline(partner.connectionLockedAt, partner.connectionLockedBy)}
          </span>
          {partner.connectionLockReason && <span>Lý do: {partner.connectionLockReason}</span>}
        </div>
      ) : (
        <Tag className="m-0!" color="success">
          Đang mở
        </Tag>
      )
    },
    {
      key: "lastAccess",
      label: "Truy cập gần nhất",
      children: (
        <div className="flex flex-col">
          <span>
            {partner.lastAccessAt ? formatPartnerDateTime(partner.lastAccessAt) : "Chưa có request"}
          </span>
          <span className="text-xs text-slate-500 dark:text-slate-400">
            Request xác thực thành công, chính xác tới 5 phút
          </span>
        </div>
      )
    },
    {
      key: "pendingOrders",
      label: "Đơn đang giữ ghế",
      children: `${partner.pendingOrderCount} đơn chờ đại lý xác nhận`
    },
    {
      key: "credentials",
      label: "API Key hiệu lực",
      children: `${partner.activeCredentialCount} (mọi môi trường)`
    }
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-2">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {statusChanges.map((change) => (
          <Tooltip key={change.kind} title={permissions.canApprove ? undefined : NEED_APPROVE_HINT}>
            <Button
              type={change.kind === "suspend" ? "default" : "primary"}
              danger={change.kind === "suspend"}
              disabled={!permissions.canApprove}
              onClick={() => setDialog({ kind: "status", change })}
            >
              {change.label}
            </Button>
          </Tooltip>
        ))}
        <Tooltip title={canLock ? undefined : NEED_CREDENTIAL_UPDATE_HINT}>
          {partner.connectionLocked ? (
            <Button
              icon={<LockOpen size={16} />}
              disabled={!canLock}
              onClick={() => openLock("unlock")}
            >
              Mở khoá kết nối
            </Button>
          ) : (
            <Button
              danger
              type="primary"
              icon={<Lock size={16} />}
              disabled={!canLock}
              onClick={() => openLock("lock")}
            >
              Khoá kết nối
            </Button>
          )}
        </Tooltip>
      </div>
      <Descriptions
        bordered
        size="small"
        column={{ xs: 1, sm: 2 }}
        items={items}
        styles={{ label: { width: 170 } }}
      />
      <Alert
        type="info"
        showIcon
        title="Trạng thái và cách dừng bán"
        description={
          <ul className="m-0 list-disc space-y-1 pl-5">
            {STOP_GUIDE.map((item) => (
              <li key={item.title}>
                <b>{item.title}:</b> {item.text}
              </li>
            ))}
          </ul>
        }
      />
      <section className="flex min-h-90 flex-1 flex-col gap-2">
        <h3 className="m-0 text-sm font-semibold">Lịch sử hoạt động</h3>
        <PartnerActivityTab partner={partner} canView={permissions.canView} />
      </section>

      {dialog?.kind === "status" && (
        <PartnerStatusModal
          partner={partner}
          change={dialog.change}
          onClose={() => setDialog(null)}
        />
      )}
      {dialog?.kind === "lock" && (
        <LockConnectionModal partner={partner} onClose={() => setDialog(null)} />
      )}
      {dialog?.kind === "unlock" && (
        <UnlockConnectionModal partner={partner} onClose={() => setDialog(null)} />
      )}
    </div>
  );
};

export default PartnerStatusTab;
