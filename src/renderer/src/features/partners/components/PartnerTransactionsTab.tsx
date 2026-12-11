import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { usePartnerTransactions } from "@renderer/hooks/partners/usePartners";
import { formatMoney, formatNumber } from "@renderer/lib/utils";
import type {
  PartnerOrderStatus,
  PartnerTransaction,
  PartnerTransactionQuery
} from "@shared/types";
import { Alert, Button, DatePicker, Select, Tag, Typography, type TableProps } from "antd";
import dayjs, { type Dayjs } from "dayjs";
import { useMemo, useState } from "react";
import {
  classifyPartnerError,
  formatPartnerDateTime,
  isTransactionRangeValid,
  PARTNER_ORDER_STATUS_COLOR,
  PARTNER_ORDER_STATUS_LABEL,
  toTransactionWindow,
  TRANSACTIONS_MAX_RANGE_DAYS
} from "../partner.utils";
import CopyButton from "./CopyButton";

const { RangePicker } = DatePicker;
const { Text } = Typography;

type StatusFilter = PartnerOrderStatus | "ALL";

const STATUS_OPTIONS = [
  { value: "ALL", label: "Mọi trạng thái" },
  ...(Object.keys(PARTNER_ORDER_STATUS_LABEL) as PartnerOrderStatus[]).map((value) => ({
    value,
    label: PARTNER_ORDER_STATUS_LABEL[value]
  }))
];

const DEFAULT_RANGE_DAYS = 7;
const DEFAULT_PAGE_SIZE = 50;

/** 7 ngày gần nhất theo giờ Việt Nam (gồm hôm nay). */
export const defaultTransactionRange = (now: Dayjs = dayjs()): [Dayjs, Dayjs] => {
  const today = now.tz("Asia/Ho_Chi_Minh").startOf("day");
  return [today.subtract(DEFAULT_RANGE_DAYS - 1, "day"), today];
};

const TimeCell = ({ transaction }: { transaction: PartnerTransaction }) => (
  <div className="flex flex-col text-xs">
    <span>Tạo {formatPartnerDateTime(transaction.createdAt)}</span>
    {transaction.confirmedAt && (
      <span className="text-emerald-700 dark:text-emerald-400">
        Xác nhận {formatPartnerDateTime(transaction.confirmedAt)}
      </span>
    )}
    {transaction.cancelledAt && (
      <span className="text-slate-500 dark:text-slate-400">
        Hủy {formatPartnerDateTime(transaction.cancelledAt)}
      </span>
    )}
  </div>
);

const columns: TableProps<PartnerTransaction>["columns"] = [
  {
    title: "Mã đơn NCC",
    key: "orderId",
    width: 95,
    render: (_, transaction) => <Text strong>{transaction.orderId}</Text>
  },
  {
    title: "Mã đơn đại lý",
    key: "partnerOrderRef",
    width: 180,
    render: (_, transaction) => (
      <span className="flex min-w-0 items-center gap-1">
        <span className="min-w-0 break-all">{transaction.partnerOrderRef}</span>
        <CopyButton
          value={transaction.partnerOrderRef}
          label={`Sao chép mã đơn đại lý ${transaction.partnerOrderRef}`}
          successMessage="Đã sao chép mã đơn đại lý"
        />
      </span>
    )
  },
  {
    title: "Trạng thái",
    key: "status",
    width: 120,
    render: (_, transaction) => (
      <Tag className="m-0!" color={PARTNER_ORDER_STATUS_COLOR[transaction.status] ?? "default"}>
        {PARTNER_ORDER_STATUS_LABEL[transaction.status] ?? transaction.status}
      </Tag>
    )
  },
  {
    title: "Số tiền",
    key: "amount",
    width: 115,
    align: "right",
    render: (_, transaction) => (
      <div className="flex flex-col items-end">
        <span>{formatMoney(transaction.amount)}</span>
        {transaction.paidAmount !== null && transaction.paidAmount !== transaction.amount && (
          <Text type="warning" className="text-xs">
            Đã trả {formatMoney(transaction.paidAmount)}
          </Text>
        )}
      </div>
    )
  },
  {
    title: "Số ghế",
    key: "seatCount",
    width: 65,
    align: "center",
    render: (_, transaction) => transaction.seatCount
  },
  {
    title: "Suất chiếu",
    key: "showtimeId",
    width: 90,
    render: (_, transaction) => `#${transaction.showtimeId}`
  },
  {
    title: "Mã thanh toán",
    key: "paymentRef",
    width: 140,
    render: (_, transaction) =>
      transaction.paymentRef ? (
        <span className="break-all">{transaction.paymentRef}</span>
      ) : (
        <Text type="secondary">—</Text>
      )
  },
  {
    title: "Thời gian",
    key: "time",
    width: 155,
    render: (_, transaction) => <TimeCell transaction={transaction} />
  }
];

interface PartnerTransactionsTabProps {
  partnerId: number;
  /** Backend chỉ trả giao dịch khi có quyền "Chi tiết" (`partners.view`). */
  canView: boolean;
}

/**
 * Tab "Giao dịch": đơn đại lý tạo qua Partner API theo ngày tạo (giờ Việt Nam, tối đa 31 ngày một lần xem), lọc
 * trạng thái, phân trang phía server.
 */
const PartnerTransactionsTab = ({ partnerId, canView }: PartnerTransactionsTabProps) => {
  const [range, setRange] = useState<[Dayjs, Dayjs]>(() => defaultTransactionRange());
  const [status, setStatus] = useState<StatusFilter>("ALL");
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(DEFAULT_PAGE_SIZE);

  const query = useMemo<PartnerTransactionQuery>(
    () => ({
      ...toTransactionWindow(range[0], range[1]),
      status: status === "ALL" ? undefined : status,
      page,
      pageSize
    }),
    [page, pageSize, range, status]
  );
  const transactions = usePartnerTransactions(partnerId, query, canView);

  if (!canView)
    return (
      <Alert
        type="warning"
        showIcon
        title="Bạn chưa được cấp quyền xem giao dịch của đại lý"
        description="Liên hệ quản trị viên cấp quyền “Chi tiết” của mục Quản lý đại lý."
      />
    );

  return (
    <div className="flex h-full min-h-0 flex-col gap-3">
      <div className="flex flex-wrap items-center gap-2">
        <RangePicker
          aria-label="Khoảng ngày tạo đơn"
          allowClear={false}
          format="DD/MM/YYYY"
          value={range}
          disabledDate={(current, info) => {
            if (current.isAfter(dayjs().endOf("day"))) return true;
            if (!info.from) return false;
            return Math.abs(current.diff(info.from, "day")) >= TRANSACTIONS_MAX_RANGE_DAYS;
          }}
          onChange={(value) => {
            const [start, end] = value ?? [];
            if (!start || !end || !isTransactionRangeValid(start, end)) return;
            setRange([start, end]);
            setPage(1);
          }}
        />
        <Select<StatusFilter>
          aria-label="Lọc theo trạng thái giao dịch"
          className="w-48"
          value={status}
          options={STATUS_OPTIONS}
          onChange={(value) => {
            setStatus(value);
            setPage(1);
          }}
        />
        <Text type="secondary" className="text-xs">
          Theo ngày tạo đơn, tối đa {TRANSACTIONS_MAX_RANGE_DAYS} ngày mỗi lần xem.
        </Text>
      </div>
      {transactions.isError && (
        <Alert
          type="error"
          showIcon
          title={classifyPartnerError(transactions.error, "Không tải được giao dịch").message}
          action={
            <Button size="small" onClick={() => void transactions.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      <AutoHeightTable<PartnerTransaction>
        rowKey="orderId"
        size="small"
        bordered
        loading={transactions.isFetching}
        dataSource={transactions.isError ? [] : (transactions.data?.items ?? [])}
        columns={columns}
        scroll={{ x: 960 }}
        locale={{ emptyText: "Không có giao dịch trong khoảng thời gian này" }}
        pagination={{
          current: page,
          pageSize,
          total: transactions.data?.total ?? 0,
          size: "middle",
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100],
          showTotal: (total) => `Tổng ${formatNumber(total)} giao dịch`,
          onChange: (nextPage, nextPageSize) => {
            setPage(nextPageSize !== pageSize ? 1 : nextPage);
            setPageSize(nextPageSize);
          }
        }}
      />
    </div>
  );
};

export default PartnerTransactionsTab;
