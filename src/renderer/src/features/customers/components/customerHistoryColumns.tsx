import { formatMoney, formatNumber } from "@renderer/lib/utils";
import {
  CUSTOMER_TIERS,
  type CustomerOrderItem,
  type CustomerPointItem,
  type CustomerSyncLogItem,
  type CustomerTier,
  type CustomerTierHistoryItem,
  type CustomerVoucherItem
} from "@shared/types";
import { Button, Tag, type TableProps } from "antd";
import { ArrowRight } from "lucide-react";
import {
  describeSyncLog,
  EMPTY,
  formatDateTime,
  formatPoints,
  formatVoucherValue,
  ORDER_CHANNEL_LABEL,
  VOUCHER_STATUS_COLOR,
  VOUCHER_STATUS_LABEL
} from "../customer.utils";
import { CustomerTierTag } from "./CustomerTags";

type Columns<T> = NonNullable<TableProps<T>["columns"]>;

const SECONDARY = "text-xs text-slate-500 dark:text-slate-400";

const TierCode = ({ code }: { code: string }) => (
  <CustomerTierTag
    tier={CUSTOMER_TIERS.includes(code as CustomerTier) ? (code as CustomerTier) : null}
    tierName={code}
  />
);

export const tierHistoryColumns: Columns<CustomerTierHistoryItem> = [
  {
    title: "Thời gian",
    key: "changedAt",
    width: 140,
    render: (_, item) => formatDateTime(item.changedAt)
  },
  {
    title: "Hạng",
    key: "tier",
    width: 190,
    render: (_, item) => (
      <span className="flex items-center gap-1.5">
        {item.oldTierCode && (
          <>
            <TierCode code={item.oldTierCode} />
            <ArrowRight size={14} strokeWidth={1.75} aria-label="thành" />
          </>
        )}
        <TierCode code={item.tierCode} />
      </span>
    )
  },
  {
    title: "Lý do",
    key: "reason",
    render: (_, item) => (
      <span className="flex flex-wrap items-center gap-2">
        {item.reason ?? EMPTY}
        {item.reverted && <Tag className="m-0!">Đã thu hồi do hoàn vé</Tag>}
      </span>
    )
  },
  {
    title: "Chi tiêu năm khi đó",
    key: "yearSpending",
    width: 170,
    align: "right",
    render: (_, item) => formatMoney(item.yearSpending)
  }
];

const POINT_STATUS_LABEL: Record<CustomerPointItem["status"], string> = {
  PENDING: "Chờ CRM duyệt",
  APPROVED: "",
  REJECTED: "CRM từ chối"
};

export const pointColumns: Columns<CustomerPointItem> = [
  {
    title: "Thời gian",
    key: "createdAt",
    width: 140,
    render: (_, item) => formatDateTime(item.createdAt)
  },
  {
    title: "Nội dung",
    key: "reason",
    render: (_, item) => (
      <span className="flex flex-wrap items-center gap-2">
        {item.reason ?? EMPTY}
        {item.status !== "APPROVED" && (
          <Tag className="m-0!" color={item.status === "PENDING" ? "processing" : "error"}>
            {POINT_STATUS_LABEL[item.status]}
          </Tag>
        )}
      </span>
    )
  },
  {
    title: "Đơn hàng",
    key: "orderId",
    width: 110,
    render: (_, item) => item.orderId ?? EMPTY
  },
  {
    title: "Điểm",
    key: "points",
    width: 110,
    align: "right",
    render: (_, item) => (
      <b
        className={
          item.points > 0
            ? "text-emerald-600 dark:text-emerald-400"
            : "text-red-600 dark:text-red-400"
        }
      >
        {formatPoints(item.points)}
      </b>
    )
  },
  {
    title: "Số dư",
    key: "balance",
    width: 110,
    align: "right",
    render: (_, item) => formatNumber(item.balance)
  }
];

/** `onOpenOrder` chỉ có khi nhân viên được xem chi tiết đơn. */
export const orderColumns = (onOpenOrder?: (id: number) => void): Columns<CustomerOrderItem> => [
  {
    title: "Mã đơn",
    key: "id",
    width: 100,
    render: (_, order) =>
      onOpenOrder ? (
        <Button type="link" size="small" className="p-0!" onClick={() => onOpenOrder(order.id)}>
          {order.id}
        </Button>
      ) : (
        order.id
      )
  },
  {
    title: "Thời gian mua",
    key: "boughtAt",
    width: 140,
    render: (_, order) => formatDateTime(order.boughtAt)
  },
  {
    title: "Phim và suất chiếu",
    key: "film",
    render: (_, order) => (
      <div className="flex flex-col">
        <span>{order.filmName ?? EMPTY}</span>
        <span className={SECONDARY}>
          {[formatDateTime(order.showTime), order.roomName].filter(Boolean).join(" · ")}
        </span>
      </div>
    )
  },
  { title: "Ghế", key: "seats", width: 120, render: (_, order) => order.seats ?? EMPTY },
  {
    title: "Thành tiền",
    key: "orderTotal",
    width: 130,
    align: "right",
    render: (_, order) => (
      <div className="flex flex-col items-end">
        <span>{formatMoney(order.orderTotal)}</span>
        {order.orderDiscount > 0 && (
          <span className={SECONDARY}>Giảm {formatMoney(order.orderDiscount)}</span>
        )}
      </div>
    )
  },
  {
    title: "Ưu đãi",
    key: "voucherCode",
    width: 120,
    ellipsis: true,
    render: (_, order) => (order.voucherCode === "U22Ticket" ? "U22" : (order.voucherCode ?? EMPTY))
  },
  {
    title: "Kênh",
    key: "channel",
    width: 90,
    render: (_, order) => ORDER_CHANNEL_LABEL[order.channel]
  },
  {
    title: "Trạng thái",
    key: "status",
    width: 110,
    render: (_, order) => (
      <Tag className="m-0!" color={order.status === "COMPLETED" ? "success" : "default"}>
        {order.status === "COMPLETED" ? "Hoàn thành" : "Đã hủy"}
      </Tag>
    )
  }
];

export const voucherColumns: Columns<CustomerVoucherItem> = [
  { title: "Mã voucher", key: "code", width: 150, render: (_, voucher) => voucher.codeMasked },
  {
    title: "Chương trình",
    key: "name",
    render: (_, voucher) => (
      <div className="flex flex-col">
        <span>{voucher.name}</span>
        <span className={SECONDARY}>{formatVoucherValue(voucher)}</span>
      </div>
    )
  },
  {
    title: "Trạng thái",
    key: "status",
    width: 120,
    render: (_, voucher) => (
      <Tag className="m-0!" color={VOUCHER_STATUS_COLOR[voucher.status]}>
        {VOUCHER_STATUS_LABEL[voucher.status]}
      </Tag>
    )
  },
  {
    title: "Ngày tặng",
    key: "assignedAt",
    width: 140,
    render: (_, voucher) => formatDateTime(voucher.assignedAt)
  },
  {
    title: "Hết hạn",
    key: "expiresAt",
    width: 140,
    render: (_, voucher) => formatDateTime(voucher.expiresAt)
  },
  {
    title: "Đã dùng",
    key: "usedAt",
    width: 150,
    render: (_, voucher) =>
      voucher.usedAt ? (
        <div className="flex flex-col">
          <span>{formatDateTime(voucher.usedAt)}</span>
          {voucher.usedOrderId && <span className={SECONDARY}>Đơn {voucher.usedOrderId}</span>}
        </div>
      ) : (
        EMPTY
      )
  }
];

export const syncLogColumns: Columns<CustomerSyncLogItem> = [
  {
    title: "Thời gian",
    key: "createdAt",
    width: 140,
    render: (_, item) => formatDateTime(item.createdAt)
  },
  {
    title: "Chiều",
    key: "direction",
    width: 110,
    render: (_, item) => (item.direction === "TO_CRM" ? "NCC → CRM" : "CRM → NCC")
  },
  {
    title: "Kết quả",
    key: "outcome",
    width: 230,
    render: (_, item) => describeSyncLog(item).label
  },
  {
    title: "Chi tiết",
    key: "detail",
    render: (_, item) => describeSyncLog(item).detail || EMPTY
  },
  {
    title: "Người thực hiện",
    key: "actorName",
    width: 140,
    render: (_, item) => item.actorName ?? "Hệ thống"
  }
];
