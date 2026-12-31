import { useCustomerLoyalty } from "@renderer/hooks/customers/useCustomers";
import { formatMoney, formatNumber } from "@renderer/lib/utils";
import type { MemberCustomer } from "@shared/types";
import { Alert, Button, Progress, Skeleton } from "antd";
import type { ReactNode } from "react";
import { EMPTY, formatDateTime, formatDay, getCustomerErrorMessage } from "../customer.utils";

const Figure = ({ label, children }: { label: ReactNode; children: ReactNode }) => (
  <div className="min-w-0">
    <div className="text-xs text-slate-500 dark:text-slate-400">{label}</div>
    <div className="text-lg leading-7 font-semibold">{children}</div>
  </div>
);

/** Lúc đang đọc CRM: đúng chỗ của hai con số và thanh tiến độ. */
export const CustomerLoyaltySkeleton = () => (
  <div className="flex flex-col gap-3">
    <div className="grid grid-cols-2 gap-4">
      {["Điểm hiện có", "Chi tiêu năm"].map((label) => (
        <Figure key={label} label={label}>
          <span className="flex h-7 items-center">
            <Skeleton.Node active style={{ width: 96, height: 18 }} />
          </span>
        </Figure>
      ))}
    </div>
    <div>
      <div className="flex h-5.5 items-center">
        <Skeleton.Node active rootClassName="w-full" style={{ width: "100%", height: 6 }} />
      </div>
      <div className="flex h-4 items-center">
        <Skeleton.Node active style={{ width: 156, height: 12 }} />
      </div>
    </div>
  </div>
);

/**
 * Điểm, chi tiêu và tiến độ lên hạng do CRM quản lý: chỉ xem. CRM không trả lời thì hiện số liệu lần đọc gần nhất. Hạng
 * hai bên đang khác nhau thì không hiện tiến độ, vì nó tính từ hạng của CRM.
 */
const CustomerLoyaltyPanel = ({ customer }: { customer: MemberCustomer }) => {
  const { data, error, isPending, isError, refetch } = useCustomerLoyalty(customer);

  if (isPending) return <CustomerLoyaltySkeleton />;
  if (isError)
    return (
      <Alert
        type="warning"
        showIcon
        title={getCustomerErrorMessage(error, "Không đọc được điểm và chi tiêu")}
        action={
          <Button size="small" onClick={() => void refetch()}>
            Thử lại
          </Button>
        }
      />
    );

  const { nextTierName, nextTierThreshold, remainingToNextTier } = data;
  const isTierDifferent = !!data.tierCode && data.tierCode !== (customer.tier ?? "MEMBER");

  return (
    <div className="flex flex-col gap-3">
      {data.source === "SAVED" && (
        <Alert
          type="warning"
          showIcon
          title={
            data.readAt
              ? `Chưa đọc được CRM. Số liệu lúc ${formatDateTime(data.readAt)}.`
              : "Chưa đọc được CRM và chưa có số liệu đã lưu."
          }
        />
      )}
      {isTierDifferent && (
        <Alert
          type="warning"
          showIcon
          title={`Hạng trên CRM là ${data.tierCode}, NCC chưa cập nhật.`}
        />
      )}
      <div className="grid grid-cols-2 gap-4">
        <Figure label="Điểm hiện có">
          {data.points === null ? EMPTY : formatNumber(data.points)}
        </Figure>
        <Figure label={`Chi tiêu năm ${data.spendingYear ?? ""}`}>
          {data.yearSpending === null ? EMPTY : formatMoney(data.yearSpending)}
        </Figure>
      </div>
      {data.tierHeldUntil && (
        <div>Hạng được bảo lưu đến hết ngày {formatDay(data.tierHeldUntil)}.</div>
      )}
      {!isTierDifferent && nextTierName && nextTierThreshold && remainingToNextTier !== null && (
        <div>
          <Progress
            size="small"
            showInfo={false}
            percent={Math.min(100, (1 - remainingToNextTier / nextTierThreshold) * 100)}
            aria-label={`Tiến độ lên hạng ${nextTierName}`}
          />
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Còn {formatMoney(remainingToNextTier)} để lên {nextTierName}
          </div>
        </div>
      )}
    </div>
  );
};

export default CustomerLoyaltyPanel;
