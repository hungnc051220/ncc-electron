import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { formatMoney } from "@renderer/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { Tag } from "antd";
import dayjs from "dayjs";
import type { ReactNode } from "react";
import { getSmartPosStatusContent, SMART_POS_PAYMENT_TYPE_LABEL } from "../smartPosUi";
import { vnpaySposKeys } from "../useSmartPosPosConfig";
import { SMART_POS_TAG_COLOR } from "./SmartPosStatusCard";

const Item = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="bg-white px-3 py-2 dark:bg-app-bg-container">
    <p className="text-xs text-slate-500 dark:text-slate-400">{label}</p>
    <div className="mt-0.5 text-sm font-semibold break-all text-slate-900 dark:text-slate-100">
      {children}
    </div>
  </div>
);

/**
 * Chi tiết đơn có kênh thanh toán VNPay SmartPOS: trạng thái giao dịch theo backend (E3), máy, hình thức,
 * mã bill / mã GD VNPay, đối soát. Chỉ đọc; backend cũ / lỗi thì ẩn.
 */
const SmartPosOrderInfo = ({ orderId }: { orderId: number }) => {
  const { data: status, isError } = useQuery({
    queryKey: vnpaySposKeys.orderStatus(orderId),
    queryFn: () => vnpaySposApi.getOrderStatus(orderId),
    enabled: orderId > 0,
    retry: false,
    staleTime: 5_000
  });
  if (isError || !status || (!status.request && !status.bill)) return null;

  const content = getSmartPosStatusContent({ status });
  const bill = status.bill;
  const paymentType = bill?.paymentType ?? status.request?.paymentType ?? null;

  return (
    <section
      data-testid="spos-order-info"
      className="h-fit self-start rounded-xl border border-slate-200 p-3 dark:border-app-border"
    >
      <div className="mb-2 flex items-center gap-2">
        <h4 className="m-0 text-sm font-semibold text-slate-900 dark:text-white">
          Giao dịch VNPay SmartPOS
        </h4>
        <Tag color={SMART_POS_TAG_COLOR[content.tone]} className="m-0! font-semibold!">
          {content.tag}
        </Tag>
        {status.reconcileRequired && (
          <Tag color="warning" className="m-0! font-semibold!">
            Cần đối soát
          </Tag>
        )}
      </div>
      <div className="grid gap-px overflow-hidden rounded-lg border border-slate-200 bg-slate-200 sm:grid-cols-2 lg:grid-cols-4 dark:border-app-border dark:bg-app-border">
        <Item label="Máy SmartPOS">
          {status.request
            ? `${status.request.terminalCode} · ${status.request.terminalName}`
            : (bill?.terminalCode ?? "-")}
        </Item>
        <Item label="Hình thức">
          {paymentType ? SMART_POS_PAYMENT_TYPE_LABEL[paymentType] : "-"}
        </Item>
        <Item label="Số tiền">{bill ? formatMoney(bill.amount) : "-"}</Item>
        <Item label="Cập nhật">
          {bill ? dayjs(bill.updatedAt).format("HH:mm:ss DD/MM/YYYY") : "-"}
        </Item>
        <Item label="Mã bill">
          <span className="font-mono">{bill?.billNumber ?? "-"}</span>
        </Item>
        <Item label="Mã GD VNPay">
          <span className="font-mono">{bill?.transactionId ?? "-"}</span>
        </Item>
        <Item label="Lỗi">
          {bill?.failureCode
            ? `${bill.failureCode}${bill.failureReason ? ` · ${bill.failureReason}` : ""}`
            : "-"}
        </Item>
        <Item label="Xác nhận VNPay">{bill ? (bill.providerConfirmed ? "Có" : "Chưa") : "-"}</Item>
      </div>
    </section>
  );
};

export default SmartPosOrderInfo;
