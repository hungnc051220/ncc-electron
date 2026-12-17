import { useMissingInvoices } from "@renderer/hooks/invoices/useMissingInvoices";
import { usePendingInvoices } from "@renderer/hooks/invoices/usePendingInvoices";
import type { InvoiceProps } from "@shared/types";
import { Alert, Segmented } from "antd";
import { useMemo, useState } from "react";
import { isFailedWalkIn } from "../missingInvoice.utils";
import MissingInvoicesTable from "./MissingInvoicesTable";
import PendingInvoicesTable from "./PendingInvoicesTable";

type FailedKind = "request" | "walkIn";

interface FailedInvoicesTabProps {
  canView: boolean;
  canUpdate: boolean;
  canExport: boolean;
  onViewOrder: (orderId: number) => void;
  onEdit: (item: InvoiceProps) => void;
}

/** Hóa đơn xuất lỗi: yêu cầu "Lấy hóa đơn" (sửa được người mua) và hóa đơn khách lẻ của 30 ngày gần nhất. */
const FailedInvoicesTab = ({
  canView,
  canUpdate,
  canExport,
  onViewOrder,
  onEdit
}: FailedInvoicesTabProps) => {
  const [kind, setKind] = useState<FailedKind>("request");
  const requests = usePendingInvoices();
  const missing = useMissingInvoices();
  const walkIns = useMemo(() => (missing.data?.items ?? []).filter(isFailedWalkIn), [missing.data]);

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2">
      <Segmented<FailedKind>
        className="shrink-0 self-start"
        value={kind}
        onChange={setKind}
        options={[
          { value: "request", label: `Có yêu cầu hóa đơn (${requests.data?.total ?? 0})` },
          { value: "walkIn", label: `Khách lẻ (${walkIns.length})` }
        ]}
      />
      {kind === "request" ? (
        <PendingInvoicesTable
          canView={canView}
          canUpdate={canUpdate}
          onViewOrder={(item) => onViewOrder(item.orderId)}
          onEdit={onEdit}
        />
      ) : (
        <>
          {missing.isError && (
            <Alert type="error" showIcon title="Không tải được danh sách hóa đơn khách lẻ bị lỗi" />
          )}
          <MissingInvoicesTable
            items={walkIns}
            loading={missing.isFetching}
            emptyText="Không có hóa đơn khách lẻ nào bị lỗi trong 30 ngày gần nhất"
            canView={canView}
            canExport={canExport}
            onViewOrder={onViewOrder}
          />
        </>
      )}
    </div>
  );
};

export default FailedInvoicesTab;
