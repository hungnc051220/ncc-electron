import { formatPaymentMethod } from "@renderer/lib/utils";
import type { Partner } from "@shared/types";
import { Button, Descriptions, Tag, Typography, type DescriptionsProps } from "antd";
import { SquarePen } from "lucide-react";
import { formatPartnerByline, type PartnerPermissions } from "../partner.utils";
import { PartnerLockTag, PartnerStatusTag } from "./PartnerTags";

const { Text } = Typography;

interface PartnerInfoTabProps {
  partner: Partner;
  permissions: PartnerPermissions;
  onEdit: () => void;
}

const orDash = (value: string | null | undefined) => (value?.trim() ? value : "—");

const LicensedDomains = ({ domains }: { domains: string[] }) =>
  domains.length ? (
    <div className="flex flex-wrap gap-1">
      {domains.map((domain) => (
        <Tag key={domain} className="m-0! max-w-full break-all whitespace-normal">
          {domain}
        </Tag>
      ))}
    </div>
  ) : (
    <Text type="secondary">Chưa khai báo</Text>
  );

const Redistribution = ({ partner }: { partner: Partner }) =>
  partner.redistributionAllowed ? (
    <div className="flex flex-col items-start gap-0.5">
      <Tag className="m-0!" color="gold">
        Được phép
      </Tag>
      <span className="whitespace-pre-wrap">Căn cứ: {orDash(partner.redistributionNote)}</span>
    </div>
  ) : (
    <span>Không (mặc định)</span>
  );

/**
 * Tab "Thông tin chung": hồ sơ đại lý, phạm vi được cấp phép (thông tin quản lý), kênh bán trên báo cáo. Đổi trạng
 * thái / khoá kết nối nằm ở tab "Hoạt động & trạng thái".
 */
const PartnerInfoTab = ({ partner, permissions, onEdit }: PartnerInfoTabProps) => {
  const items: DescriptionsProps["items"] = [
    { key: "code", label: "Mã đại lý", children: <b>{partner.code}</b> },
    { key: "name", label: "Tên đại lý", children: partner.name },
    {
      key: "status",
      label: "Trạng thái",
      span: "filled",
      children: (
        <div className="flex flex-col items-start gap-1">
          <span className="flex flex-wrap items-center gap-1">
            <PartnerStatusTag status={partner.status} />
            {partner.connectionLocked && <PartnerLockTag />}
          </span>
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
      key: "licensedDomains",
      label: "Tên miền / ứng dụng được cấp phép",
      span: "filled",
      children: (
        <div className="flex flex-col gap-1">
          <LicensedDomains domains={partner.licensedDomains ?? []} />
          <Text type="secondary" className="text-xs">
            Thông tin quản lý, không phải cơ chế xác thực.
          </Text>
        </div>
      )
    },
    {
      key: "redistribution",
      label: "Phân phối lại",
      span: "filled",
      children: <Redistribution partner={partner} />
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
      key: "created",
      label: "Tạo",
      children: formatPartnerByline(partner.createdAt, partner.createdBy)
    },
    {
      key: "updated",
      label: "Cập nhật",
      children: formatPartnerByline(partner.updatedAt, partner.updatedBy)
    },
    {
      key: "note",
      label: "Ghi chú",
      span: "filled",
      children: <span className="whitespace-pre-wrap">{orDash(partner.note)}</span>
    }
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-4">
      {permissions.canUpdate && (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button icon={<SquarePen size={16} />} onClick={onEdit}>
            Sửa thông tin
          </Button>
        </div>
      )}
      <Descriptions
        bordered
        size="small"
        column={{ xs: 1, sm: 2 }}
        items={items}
        styles={{ label: { width: 190 } }}
      />
    </div>
  );
};

export default PartnerInfoTab;
