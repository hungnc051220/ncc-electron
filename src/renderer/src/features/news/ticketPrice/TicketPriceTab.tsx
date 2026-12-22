import { useTicketPriceContent } from "@renderer/hooks/news/useNews";
import type { TicketPriceContent } from "@shared/types";
import { Alert, Button, Table, Tooltip, type TableProps } from "antd";
import { Eye, SquarePen } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router";
import NewsPreviewModal from "../components/NewsPreviewModal";
import { classifyNewsError, type NewsPermissions } from "../news.utils";
import {
  formatTicketPriceDate,
  TICKET_PRICE_NOTICE,
  toTicketPricePreviewDocument
} from "./ticketPriceContent";

export const TICKET_PRICE_TAB_KEY = "ticket-price";
export const TICKET_PRICE_TAB_LABEL = "Giá vé";
export const TICKET_PRICE_EDIT_PATH = "/news/ticket-price/edit";

interface TicketPriceTabProps {
  permissions: NewsPermissions;
  returnTo: string;
}

/**
 * Tab "Giá vé" của Danh sách bài viết: một nội dung cố định (trang Giá vé của website), không phải bài viết — không
 * thêm, xóa, công khai/ẩn, lọc nhóm hay phân trang.
 */
const TicketPriceTab = ({ permissions, returnTo }: TicketPriceTabProps) => {
  const navigate = useNavigate();
  const content = useTicketPriceContent(permissions.canRead);
  const [previewOpen, setPreviewOpen] = useState(false);
  const data = content.data;
  const openEdit = () => navigate(TICKET_PRICE_EDIT_PATH, { state: { returnTo } });

  const columns: TableProps<TicketPriceContent>["columns"] = [
    {
      title: "Tiêu đề",
      key: "title",
      render: (_, record) =>
        permissions.canUpdate ? (
          <button
            type="button"
            className="inline cursor-pointer border-0 bg-transparent p-0 text-left font-medium text-inherit hover:text-blue-600 dark:hover:text-blue-400"
            onClick={openEdit}
          >
            {record.title || <i className="text-slate-400">(không có tiêu đề)</i>}
          </button>
        ) : (
          <span className="font-medium">{record.title}</span>
        )
    },
    {
      title: "Ngày áp dụng",
      key: "effectiveDate",
      width: 150,
      render: (_, record) => (
        <Tooltip
          title={
            record.effectiveDateSource === "legacyDefault"
              ? "Ngày mặc định của hệ thống cũ, chưa cập nhật lần nào"
              : undefined
          }
        >
          <span className="whitespace-nowrap">{formatTicketPriceDate(record.effectiveDate)}</span>
        </Tooltip>
      )
    },
    {
      title: "Trang trên website",
      key: "websitePath",
      width: 170,
      render: (_, record) => <span className="whitespace-nowrap">{record.websitePath}</span>
    },
    {
      title: "",
      key: "operation",
      width: 220,
      align: "right",
      render: () => (
        <div className="flex justify-end gap-2">
          <Button size="small" icon={<Eye size={15} />} onClick={() => setPreviewOpen(true)}>
            Xem trước
          </Button>
          {permissions.canUpdate && (
            <Button size="small" type="primary" icon={<SquarePen size={15} />} onClick={openEdit}>
              Chỉnh sửa
            </Button>
          )}
        </div>
      )
    }
  ];

  return (
    <div className="flex min-h-0 flex-col gap-3">
      <Alert type="info" showIcon title={TICKET_PRICE_NOTICE} />
      <Table<TicketPriceContent>
        rowKey="websitePath"
        bordered
        size="small"
        pagination={false}
        loading={content.isFetching}
        dataSource={data ? [data] : []}
        columns={columns}
        scroll={{ x: 760 }}
        locale={{
          emptyText: content.isError ? (
            <div className="py-6">
              <Alert
                type="error"
                showIcon
                title={classifyNewsError(content.error, "Không tải được nội dung Giá vé").message}
                action={
                  <Button size="small" onClick={() => void content.refetch()}>
                    Thử lại
                  </Button>
                }
              />
            </div>
          ) : (
            <div className="py-6 text-slate-500 dark:text-slate-400">Chưa có nội dung Giá vé.</div>
          )
        }}
      />
      <NewsPreviewModal
        open={previewOpen && !!data}
        title={data?.title ?? ""}
        html={data?.body ?? ""}
        previewDocument={
          data ? toTicketPricePreviewDocument(data.title, data.effectiveDate, data.body) : undefined
        }
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
};

export default TicketPriceTab;
