import type { CustomerSync, MemberCustomerListItem } from "@shared/types";
import { Tag, Tooltip } from "antd";
import {
  describeSync,
  formatDay,
  SYNC_STATUS_COLOR,
  SYNC_STATUS_LABEL,
  syncStateOf,
  TIER_COLOR
} from "../customer.utils";

type TierOwner = Pick<MemberCustomerListItem, "tier" | "tierName" | "u22">;

/** Hạng đang giữ. Khách chưa có hạng (có thể đã có mã thẻ) không được coi là MEMBER. */
export const CustomerTierTag = ({ tier, tierName }: Omit<TierOwner, "u22">) => {
  if (tier)
    return (
      <Tag className="m-0!" color={TIER_COLOR[tier]}>
        {tier}
      </Tag>
    );
  return <Tag className="m-0! border-dashed!">{tierName ?? "Chưa có hạng"}</Tag>;
};

/** Quyền U22 đứng cạnh hạng: khách VIP được duyệt vẫn có ưu đãi U22. */
export const CustomerU22Tag = ({ tier, u22 }: Omit<TierOwner, "tierName">) => {
  if (u22.status === "PENDING")
    return (
      <Tag className="m-0!" color="processing">
        Chờ duyệt U22
      </Tag>
    );
  if (u22.status === "ACTIVE" && tier !== "U22")
    return (
      <Tooltip title="Được hưởng ưu đãi U22 cùng với hạng hiện tại">
        <Tag className="m-0!" color={TIER_COLOR.U22}>
          + U22
        </Tag>
      </Tooltip>
    );
  if (u22.status === "EXPIRED" && tier === "U22") return <Tag className="m-0!">Đã đủ 22 tuổi</Tag>;
  return null;
};

export const CustomerTierCell = ({ tier, tierName, u22 }: TierOwner) => (
  <div className="flex flex-col items-start gap-1">
    <span className="flex flex-wrap items-center gap-1">
      <CustomerTierTag tier={tier} tierName={tierName} />
      <CustomerU22Tag tier={tier} u22={u22} />
    </span>
    {u22.status === "ACTIVE" && (
      <span className="text-xs text-slate-500 dark:text-slate-400">
        Hết hạn {formatDay(u22.validUntil)}
      </span>
    )}
  </div>
);

export const CustomerLockedTag = () => (
  <Tag className="m-0!" color="error">
    Đã khóa
  </Tag>
);

/** Chỉ khóa của nhân viên mới chặn được khách. Không hiện cột `active` của dữ liệu cũ: khách có `false` vẫn mua vé, tích điểm. */
export const CustomerStatusTag = ({ locked }: Pick<MemberCustomerListItem, "locked">) =>
  locked ? (
    <CustomerLockedTag />
  ) : (
    <Tag className="m-0!" color="success">
      Hoạt động
    </Tag>
  );

export const CustomerSyncTag = ({ sync }: { sync: CustomerSync }) => (
  <Tooltip title={describeSync(sync)}>
    <Tag className="m-0!" color={SYNC_STATUS_COLOR[syncStateOf(sync)]}>
      {SYNC_STATUS_LABEL[syncStateOf(sync)]}
    </Tag>
  </Tooltip>
);
