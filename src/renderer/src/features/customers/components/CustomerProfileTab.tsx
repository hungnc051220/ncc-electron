import { formatNumber } from "@renderer/lib/utils";
import type { CustomerU22Review, MemberCustomer } from "@shared/types";
import { Button, Typography } from "antd";
import {
  EMPTY,
  formatDateTime,
  formatDay,
  standardPhone,
  type CustomerPermissions
} from "../customer.utils";
import CustomerLoyaltyPanel from "./CustomerLoyaltyPanel";
import CustomerProfileLayout from "./CustomerProfileLayout";
import { CustomerStatusTag, CustomerTierCell } from "./CustomerTags";

const { Text } = Typography;

interface CustomerProfileTabProps {
  customer: MemberCustomer;
  permissions: CustomerPermissions;
  issuingCard: boolean;
  onIssueCard: () => void;
}

const SEX_LABEL = { true: "Nam", false: "Nữ", null: EMPTY } as const;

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

  const extraCardItems = [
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

  const cardCode = customer.cardCode ? (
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
  );

  return (
    <CustomerProfileLayout
      personal={{
        id: customer.id,
        name: customer.fullName,
        phone: standardPhone(customer.phone) ?? EMPTY,
        email: <span className="break-all">{customer.email ?? EMPTY}</span>,
        birthDay: formatDay(customer.birthDay),
        sex: SEX_LABEL[String(customer.sex) as keyof typeof SEX_LABEL],
        idCard: customer.idCard ?? EMPTY,
        studentIdCard: customer.studentIdCard ?? EMPTY,
        address: customer.address ?? EMPTY,
        status: <CustomerStatusTag locked={customer.locked} />
      }}
      loyalty={<CustomerLoyaltyPanel customer={customer} />}
      card={{
        cardCode,
        issued: formatDateTime(customer.cardIssuedAt),
        tier: (
          <CustomerTierCell tier={customer.tier} tierName={customer.tierName} u22={customer.u22} />
        ),
        tierChanged: formatDateTime(customer.tierChangedAt)
      }}
      extraCardItems={extraCardItems}
    />
  );
};

export default CustomerProfileTab;
