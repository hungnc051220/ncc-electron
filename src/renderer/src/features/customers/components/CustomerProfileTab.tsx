import { formatNumber } from "@renderer/lib/utils";
import type { CustomerU22Review, MemberCustomer } from "@shared/types";
import { Button, Descriptions, Typography, type DescriptionsProps } from "antd";
import type { ReactNode } from "react";
import { EMPTY, formatDateTime, formatDay, type CustomerPermissions } from "../customer.utils";
import CustomerLoyaltyPanel from "./CustomerLoyaltyPanel";
import { CustomerStatusTag, CustomerTierCell } from "./CustomerTags";

const { Text } = Typography;

interface CustomerProfileTabProps {
  customer: MemberCustomer;
  permissions: CustomerPermissions;
  issuingCard: boolean;
  onIssueCard: () => void;
}

const SEX_LABEL = { true: "Nam", false: "Nữ", null: EMPTY } as const;

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
  <section className="flex min-w-0 flex-col gap-2">
    <h3 className="m-0 text-sm font-semibold">{title}</h3>
    {children}
  </section>
);

const ReviewLine = ({ review }: { review: CustomerU22Review }) => {
  if (review.status === "PENDING") return <>Gửi yêu cầu lúc {formatDateTime(review.submittedAt)}</>;
  if (review.source === "LEGACY") return <>Đã có thẻ U22 từ trước</>;
  const by = `${review.reviewedByName ?? "Nhân viên"} lúc ${formatDateTime(review.reviewedAt)}`;
  return review.status === "APPROVED" ? (
    <>Duyệt bởi {by}</>
  ) : (
    <>
      Từ chối bởi {by}: {review.reason}
    </>
  );
};

/** Hồ sơ, thẻ và hạng trên một màn hình: câu hỏi thường gặp nhất tại quầy không phải đổi tab. */
const CustomerProfileTab = ({
  customer,
  permissions,
  issuingCard,
  onIssueCard
}: CustomerProfileTabProps) => {
  const legacyPoints = [
    customer.legacyPointReward > 0 && `Điểm thưởng ${formatNumber(customer.legacyPointReward)}`,
    customer.legacyPointCard > 0 && `Điểm thẻ ${formatNumber(customer.legacyPointCard)}`
  ].filter(Boolean);

  const personalItems: DescriptionsProps["items"] = [
    { key: "name", label: "Họ và tên", children: customer.fullName },
    { key: "phone", label: "Số điện thoại", children: customer.phone ?? EMPTY },
    {
      key: "email",
      label: "Email",
      children: <span className="break-all">{customer.email ?? EMPTY}</span>
    },
    { key: "birthDay", label: "Ngày sinh", children: formatDay(customer.birthDay) },
    {
      key: "sex",
      label: "Giới tính",
      children: SEX_LABEL[String(customer.sex) as keyof typeof SEX_LABEL]
    },
    { key: "idCard", label: "Số CCCD", children: customer.idCard ?? EMPTY },
    { key: "studentIdCard", label: "Mã HSSV", children: customer.studentIdCard ?? EMPTY },
    { key: "address", label: "Địa chỉ", children: customer.address ?? EMPTY },
    {
      key: "active",
      label: "Trạng thái",
      children: <CustomerStatusTag active={customer.active} locked={customer.locked} />
    },
    { key: "id", label: "Mã khách hàng", children: customer.id }
  ];

  const cardItems: DescriptionsProps["items"] = [
    {
      key: "cardCode",
      label: "Mã thẻ",
      children: customer.cardCode ? (
        <div className="flex flex-col">
          <Text
            strong
            copyable={{ text: customer.cardCode, tooltips: ["Sao chép mã thẻ", "Đã sao chép"] }}
          >
            {customer.cardCode}
          </Text>
          {customer.crmCardCode && (
            <Text type="danger" className="text-xs">
              Trên CRM là {customer.crmCardCode}
            </Text>
          )}
        </div>
      ) : (
        <span className="flex flex-wrap items-center gap-2">
          Chưa có
          {permissions.canUpdate && (
            <Button size="small" type="primary" loading={issuingCard} onClick={onIssueCard}>
              Cấp mã thẻ
            </Button>
          )}
        </span>
      )
    },
    { key: "issued", label: "Ngày cấp", children: formatDateTime(customer.cardIssuedAt) },
    {
      key: "tier",
      label: "Hạng",
      children: (
        <CustomerTierCell tier={customer.tier} tierName={customer.tierName} u22={customer.u22} />
      )
    },
    { key: "tierChanged", label: "Xếp hạng từ", children: formatDateTime(customer.tierChangedAt) },
    ...(customer.u22Reviews.length > 0
      ? [
          {
            key: "u22",
            label: "Duyệt U22",
            children: (
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {customer.u22Reviews.slice(0, 5).map((review) => (
                  <li key={review.id}>
                    <ReviewLine review={review} />
                  </li>
                ))}
              </ul>
            )
          }
        ]
      : []),
    ...(legacyPoints.length > 0
      ? [
          {
            key: "legacyPoints",
            label: "Điểm cũ tại NCC",
            children: `${legacyPoints.join(" · ")} (chưa quy đổi)`
          }
        ]
      : [])
  ];

  return (
    <div className="grid h-full min-h-0 content-start gap-4 overflow-y-auto pb-4 lg:grid-cols-2">
      <Section title="Thông tin cá nhân">
        <Descriptions
          bordered
          size="small"
          column={1}
          items={personalItems}
          styles={{ label: { width: 140 } }}
        />
      </Section>
      <div className="flex min-w-0 flex-col gap-4">
        <Section title="Điểm và chi tiêu">
          <div className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
            <CustomerLoyaltyPanel customer={customer} />
          </div>
        </Section>
        <Section title="Thẻ thành viên">
          <Descriptions
            bordered
            size="small"
            column={1}
            items={cardItems}
            styles={{ label: { width: 140 } }}
          />
        </Section>
      </div>
    </div>
  );
};

export default CustomerProfileTab;
