import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { useIssueInvoice } from "@renderer/hooks/invoices/useIssueInvoice";
import { usePendingInvoices } from "@renderer/hooks/invoices/usePendingInvoices";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { formatMoney } from "@renderer/lib/utils";
import { InvoiceProps } from "@shared/types";
import type { TableProps } from "antd";
import { Button, Space, Tag, Tooltip, Typography } from "antd";
import dayjs from "dayjs";
import { Eye, FileCheck, SquarePen } from "lucide-react";
import { useCallback } from "react";
import { findBuyerProblems, getIssueModeLabel } from "../invoiceRequest.utils";
import { InvoiceStatusBadge } from "./InvoiceStatusBadge";

interface PendingInvoicesTableProps {
  canView: boolean;
  canUpdate: boolean;
  onViewOrder: (item: InvoiceProps) => void;
  onEdit: (item: InvoiceProps) => void;
}

const formatDateTime = (value?: string | null) =>
  value ? dayjs(value).format("HH:mm DD/MM/YYYY") : "";

/** Yêu cầu "Lấy hóa đơn" chờ kế toán: sửa thông tin người mua rồi bấm Xuất (hoặc Xuất lại khi lỗi). */
const PendingInvoicesTable = ({
  canView,
  canUpdate,
  onViewOrder,
  onEdit
}: PendingInvoicesTableProps) => {
  const { message, modal } = useAntdApp();
  const { data, isFetching } = usePendingInvoices();
  const issueInvoice = useIssueInvoice();

  const handleIssue = useCallback(
    (item: InvoiceProps) => {
      const retry = item.status === "failed";
      modal.confirm({
        title: retry ? "Xuất lại hóa đơn" : "Xuất hóa đơn",
        content: `Xuất hóa đơn điện tử cho đơn ${item.orderId} với người mua "${item.partyA}"? Sau khi xuất, muốn đổi thông tin phải lập hóa đơn thay thế.`,
        okText: retry ? "Xuất lại" : "Xuất",
        cancelText: "Hủy",
        onOk: () =>
          issueInvoice.mutateAsync(item.id).then(
            () => {
              message.success("Đã gửi xuất hóa đơn. Kết quả có sau khoảng 1 phút.");
            },
            (error: unknown) => {
              message.error(getApiErrorMessage(error, "Xuất hóa đơn thất bại"));
            }
          )
      });
    },
    [issueInvoice, message, modal]
  );

  const columns: TableProps<InvoiceProps>["columns"] = [
    {
      title: "STT",
      key: "no",
      align: "center",
      render: (_, __, index) => index + 1,
      width: 50,
      fixed: "left"
    },
    {
      title: "Mã đơn",
      key: "orderId",
      dataIndex: "orderId",
      width: 100
    },
    {
      // Không dùng paidDateUtc: backend ghi lệch +7 giờ với đơn tiền mặt tại quầy.
      title: "Thời gian bán",
      key: "createdOnUtc",
      render: (_, record) => formatDateTime(record.order?.createdOnUtc),
      width: 140
    },
    {
      title: "Tổng tiền",
      key: "orderTotal",
      align: "right",
      render: (_, record) => formatMoney(record.order?.orderTotal),
      width: 110
    },
    {
      title: "Chế độ",
      key: "issueMode",
      dataIndex: "issueMode",
      render: (value: InvoiceProps["issueMode"]) => (
        <Tag color={value === "now" ? "blue" : "default"}>{getIssueModeLabel(value)}</Tag>
      ),
      width: 100
    },
    {
      title: "Loại",
      key: "invoiceType",
      dataIndex: "invoiceType",
      render: (value: string) => (value === "personal" ? "Cá nhân" : "Đơn vị"),
      width: 80
    },
    {
      title: "Tên người mua/đơn vị",
      key: "partyA",
      dataIndex: "partyA",
      width: 220
    },
    {
      title: "Mã số thuế",
      key: "taxCode",
      dataIndex: "taxCode",
      width: 130
    },
    {
      title: "Email",
      key: "email",
      dataIndex: "email",
      width: 200
    },
    {
      title: "Địa chỉ",
      key: "address",
      dataIndex: "address",
      width: 260
    },
    {
      title: "Cần xử lý",
      key: "problems",
      width: 280,
      render: (_, record) => {
        const problems = findBuyerProblems(record);
        return (
          <Space direction="vertical" size={2}>
            {record.status === "failed" && record.errorMessage && (
              <Typography.Text type="danger">{record.errorMessage}</Typography.Text>
            )}
            {problems.map((problem) => (
              <Typography.Text key={problem} type="warning">
                {problem}
              </Typography.Text>
            ))}
          </Space>
        );
      }
    },
    {
      title: "Trạng thái",
      key: "status",
      dataIndex: "status",
      render: (status: InvoiceProps["status"]) => <InvoiceStatusBadge status={status} />,
      width: 100,
      fixed: "right"
    },
    {
      title: "",
      key: "operation",
      width: 200,
      fixed: "right",
      render: (_, record) => {
        const problems = findBuyerProblems(record);
        const issuing = issueInvoice.isPending && issueInvoice.variables === record.id;
        return (
          <Space size={4}>
            {canView && (
              <Tooltip title="Xem chi tiết đơn">
                <Button
                  size="small"
                  icon={<Eye size={14} />}
                  aria-label={`Xem đơn ${record.orderId}`}
                  onClick={() => onViewOrder(record)}
                />
              </Tooltip>
            )}
            {canUpdate && (
              <Tooltip title="Sửa thông tin người mua">
                <Button
                  size="small"
                  icon={<SquarePen size={14} />}
                  aria-label={`Sửa hóa đơn đơn ${record.orderId}`}
                  onClick={() => onEdit(record)}
                />
              </Tooltip>
            )}
            {canUpdate && (
              <Tooltip title={problems.length ? problems.join("; ") : undefined}>
                <Button
                  size="small"
                  type="primary"
                  icon={<FileCheck size={14} />}
                  disabled={problems.length > 0}
                  loading={issuing}
                  onClick={() => handleIssue(record)}
                >
                  {record.status === "failed" ? "Xuất lại" : "Xuất"}
                </Button>
              </Tooltip>
            )}
          </Space>
        );
      }
    }
  ];

  return (
    <AutoHeightTable
      rowKey={(record) => record.id}
      dataSource={data?.items || []}
      columns={columns}
      bordered
      size="small"
      loading={isFetching}
      pagination={false}
      locale={{ emptyText: "Không có yêu cầu hóa đơn nào đang chờ" }}
    />
  );
};

export default PendingInvoicesTable;
