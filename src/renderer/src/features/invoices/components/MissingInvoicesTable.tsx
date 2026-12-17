import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { useReissueWalkInInvoice } from "@renderer/hooks/invoices/useReissueWalkInInvoice";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { formatMoney, formatPaymentMethod } from "@renderer/lib/utils";
import type { MissingInvoice } from "@shared/types";
import type { TableProps } from "antd";
import { Button, Space, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import { Eye, FileCheck } from "lucide-react";
import { useCallback } from "react";
import { getMissingReason, getSalesChannelLabel } from "../missingInvoice.utils";
import InvoiceErrorText from "./InvoiceErrorText";

interface MissingInvoicesTableProps {
  items: MissingInvoice[];
  loading: boolean;
  emptyText: string;
  canView: boolean;
  canExport: boolean;
  onViewOrder: (orderId: number) => void;
}

/** Đơn đã thanh toán nhưng chưa có hóa đơn khách lẻ: kế toán xem lý do rồi bấm Xuất lại. */
const MissingInvoicesTable = ({
  items,
  loading,
  emptyText,
  canView,
  canExport,
  onViewOrder
}: MissingInvoicesTableProps) => {
  const { message, modal } = useAntdApp();
  const reissue = useReissueWalkInInvoice();

  const handleReissue = useCallback(
    (item: MissingInvoice) => {
      const soldOn = dayjs(item.createdOnUtc).format("DD/MM/YYYY");
      modal.confirm({
        title: "Xuất lại hóa đơn",
        content: `Xuất hóa đơn khách lẻ cho đơn ${item.orderId}, bán ngày ${soldOn}? Hóa đơn sẽ mang ngày hôm nay, không phải ngày bán.`,
        okText: "Xuất lại",
        cancelText: "Hủy",
        onOk: () =>
          reissue.mutateAsync(item.orderId).then(
            () => {
              message.success("Đã gửi xuất hóa đơn. Kết quả có sau khoảng 1 phút.");
            },
            (error: unknown) => {
              message.error(getApiErrorMessage(error, "Xuất lại hóa đơn thất bại"));
            }
          )
      });
    },
    [message, modal, reissue]
  );

  const columns: TableProps<MissingInvoice>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      render: (_, __, index) => index + 1,
      width: 50,
      fixed: "left"
    },
    { title: "Mã đơn", key: "orderId", dataIndex: "orderId", width: 100 },
    { title: "Mã vé", key: "barCode", dataIndex: "barCode", width: 120 },
    {
      title: "Thời gian bán",
      key: "createdOnUtc",
      dataIndex: "createdOnUtc",
      render: (value: string) => dayjs(value).format("HH:mm DD/MM/YYYY"),
      width: 140
    },
    {
      title: "Tổng tiền",
      key: "orderTotal",
      dataIndex: "orderTotal",
      align: "right",
      render: (value: number) => formatMoney(value),
      width: 110
    },
    {
      title: "Nguồn bán",
      key: "channel",
      render: (_, record) => getSalesChannelLabel(record),
      width: 100
    },
    {
      title: "Thanh toán",
      key: "paymentMethod",
      dataIndex: "paymentMethodSystemName",
      render: (value: MissingInvoice["paymentMethodSystemName"]) => formatPaymentMethod(value),
      width: 130
    },
    {
      title: "Nguyên nhân",
      key: "reason",
      render: (_, record) =>
        record.errorMessage && !record.hasManualInvoice ? (
          <InvoiceErrorText error={record.errorMessage} />
        ) : (
          <Typography.Text type="secondary">{getMissingReason(record)}</Typography.Text>
        ),
      width: 320
    },
    {
      title: "",
      key: "operation",
      width: 150,
      fixed: "right",
      render: (_, record) => (
        <Space size={4}>
          {canView && (
            <Tooltip title="Xem chi tiết đơn">
              <Button
                size="small"
                icon={<Eye size={14} />}
                aria-label={`Xem đơn ${record.orderId}`}
                onClick={() => onViewOrder(record.orderId)}
              />
            </Tooltip>
          )}
          {canExport && !record.hasManualInvoice && (
            <Button
              size="small"
              type="primary"
              icon={<FileCheck size={14} />}
              disabled={record.isQueued}
              loading={reissue.isPending && reissue.variables === record.orderId}
              onClick={() => handleReissue(record)}
            >
              {record.isQueued ? "Đang xuất" : "Xuất lại"}
            </Button>
          )}
        </Space>
      )
    }
  ];

  return (
    <AutoHeightTable
      rowKey={(record) => record.orderId}
      dataSource={items}
      columns={columns}
      bordered
      size="small"
      loading={loading}
      pagination={false}
      locale={{ emptyText }}
    />
  );
};

export default MissingInvoicesTable;
