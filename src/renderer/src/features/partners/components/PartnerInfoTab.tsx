import { formatPaymentMethod } from "@renderer/lib/utils";
import type { Partner } from "@shared/types";
import { Alert, Button, Descriptions, Tooltip, type DescriptionsProps } from "antd";
import { SquarePen } from "lucide-react";
import {
  formatPartnerDateTime,
  getPartnerStatusChanges,
  type PartnerPermissions,
  type PartnerStatusChange
} from "../partner.utils";
import { PartnerStatusTag } from "./PartnerTags";

interface PartnerInfoTabProps {
  partner: Partner;
  permissions: PartnerPermissions;
  onEdit: () => void;
  onChangeStatus: (change: PartnerStatusChange) => void;
}

const orDash = (value: string | null | undefined) => (value?.trim() ? value : "—");

const byline = (at: string | null, by: string | null) =>
  at ? `${formatPartnerDateTime(at)}${by ? ` · ${by}` : ""}` : "—";

/** Trạng thái và cách dừng bán: đúng hành vi backend Partner API V2. */
const STOP_GUIDE = [
  {
    title: "Chờ tích hợp",
    text: "Đã tạo hồ sơ, cấp được thông tin kết nối nhưng máy chủ chưa cấp token cho đại lý."
  },
  { title: "Hoạt động", text: "Đại lý gọi Partner API và tạo đơn bán vé." },
  {
    title: "Tạm dừng (dừng có kiểm soát)",
    text: "Không nhận đơn mới; đơn đã tạo vẫn xác nhận, hủy, tra cứu được. Cho hoạt động lại bất cứ lúc nào."
  },
  {
    title: "Dừng khẩn cấp (tab Kết nối API)",
    text: "Thu hồi toàn bộ thông tin kết nối: mọi yêu cầu bị từ chối ngay, kể cả đơn đang chờ xác nhận. Không hoàn tác; muốn bán lại phải cấp thông tin kết nối mới."
  }
];

const PartnerInfoTab = ({ partner, permissions, onEdit, onChangeStatus }: PartnerInfoTabProps) => {
  const statusChanges = getPartnerStatusChanges(partner.status);

  const items: DescriptionsProps["items"] = [
    { key: "code", label: "Mã đại lý", children: <b>{partner.code}</b> },
    { key: "name", label: "Tên đại lý", children: partner.name },
    {
      key: "status",
      label: "Trạng thái",
      span: "filled",
      children: (
        <div className="flex flex-col items-start gap-1">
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
    { key: "contactName", label: "Người liên hệ", children: orDash(partner.contactName) },
    { key: "contactPhone", label: "Số điện thoại", children: orDash(partner.contactPhone) },
    {
      key: "contactEmail",
      label: "Email liên hệ",
      span: "filled",
      children: <span className="break-all">{orDash(partner.contactEmail)}</span>
    },
    {
      key: "channel",
      label: "Kênh bán trên báo cáo",
      children: partner.channel.reportLabel
    },
    {
      key: "paymentMethod",
      label: "Phương thức thanh toán",
      children: (
        <div className="flex flex-col">
          <span>{formatPaymentMethod(partner.channel.paymentMethodSystemName)}</span>
          <span className="text-xs break-all text-slate-500 dark:text-slate-400">
            {partner.channel.paymentMethodSystemName} · {partner.channel.platformDetail}
          </span>
        </div>
      )
    },
    {
      key: "credentials",
      label: "Thông tin kết nối hiệu lực",
      children: `${partner.activeCredentialCount} (mọi môi trường)`
    },
    { key: "version", label: "Phiên bản dữ liệu", children: partner.version },
    { key: "created", label: "Tạo", children: byline(partner.createdAt, partner.createdBy) },
    { key: "updated", label: "Cập nhật", children: byline(partner.updatedAt, partner.updatedBy) },
    {
      key: "note",
      label: "Ghi chú",
      span: "filled",
      children: <span className="whitespace-pre-wrap">{orDash(partner.note)}</span>
    }
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-4">
      <div className="flex flex-wrap items-center justify-end gap-2">
        {permissions.canUpdate && (
          <Button icon={<SquarePen size={16} />} onClick={onEdit}>
            Sửa thông tin
          </Button>
        )}
        {statusChanges.map((change) => (
          <Tooltip
            key={change.kind}
            title={permissions.canApprove ? undefined : "Cần quyền “Duyệt” của mục Quản lý đại lý"}
          >
            <Button
              type={change.kind === "suspend" ? "default" : "primary"}
              danger={change.kind === "suspend"}
              disabled={!permissions.canApprove}
              onClick={() => onChangeStatus(change)}
            >
              {change.label}
            </Button>
          </Tooltip>
        ))}
      </div>
      <Descriptions
        bordered
        size="small"
        column={{ xs: 1, sm: 2 }}
        items={items}
        styles={{ label: { width: 180 } }}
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
    </div>
  );
};

export default PartnerInfoTab;
