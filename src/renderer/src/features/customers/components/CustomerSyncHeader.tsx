import type { MemberCustomer } from "@shared/types";
import { Alert, Button } from "antd";
import { describeSync, formatDateTime } from "../customer.utils";
import { CustomerSyncTag } from "./CustomerTags";

interface CustomerSyncHeaderProps {
  customer: MemberCustomer;
  onOpenCustomer: (id: number) => void;
}

/** Tình trạng hiện tại và việc cần làm, đứng trên bảng lịch sử đồng bộ. */
const CustomerSyncHeader = ({ customer, onOpenCustomer }: CustomerSyncHeaderProps) => {
  const { sync, nextSyncAttemptAt } = customer;
  const explanation = describeSync(sync);
  const facts = [
    `Lần đồng bộ gần nhất: ${sync.lastSyncedAt ? formatDateTime(sync.lastSyncedAt) : "chưa có"}`,
    sync.status === "RETRYING" && nextSyncAttemptAt
      ? `Gửi lại lúc ${formatDateTime(nextSyncAttemptAt)}`
      : ""
  ].filter(Boolean);

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center gap-3">
        <CustomerSyncTag sync={sync} />
        <span className="text-slate-500 dark:text-slate-400">{facts.join(" · ")}</span>
      </div>
      {explanation && (
        <Alert
          type={sync.status === "NEEDS_ATTENTION" ? "error" : "info"}
          showIcon
          title={explanation}
          action={
            sync.conflictCustomerId ? (
              <Button size="small" onClick={() => onOpenCustomer(sync.conflictCustomerId!)}>
                Mở khách hàng {sync.conflictCustomerId}
              </Button>
            ) : undefined
          }
        />
      )}
    </div>
  );
};

export default CustomerSyncHeader;
