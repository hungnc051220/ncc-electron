import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { formatMoney } from "@renderer/lib/utils";
import type { VnpaySposOrderPaymentStatus } from "@shared/types";
import { Button, Modal, Tag, theme } from "antd";
import dayjs from "dayjs";
import { Copy, Scale, Send, TriangleAlert } from "lucide-react";
import type { ReactNode } from "react";
import type { SmartPosSendErrorContent } from "../smartPosUi";

/** Khung hộp cảnh báo kiểu `Modal.confirm` (icon trái, tiêu đề, nội dung, nút phải). */
const NoticeLayout = ({
  icon,
  title,
  children
}: {
  icon: ReactNode;
  title: ReactNode;
  children: ReactNode;
}) => (
  <div className="flex gap-3.5 pt-1">
    <span className="mt-px shrink-0">{icon}</span>
    <div className="min-w-0 flex-1">
      <div className="mb-2 text-base font-semibold">{title}</div>
      <div className="text-sm">{children}</div>
    </div>
  </div>
);

const RECONCILE_REASON_LABEL: Record<string, string> = {
  AMOUNT_MISMATCH: "Số tiền không khớp",
  PAID_AFTER_BILL_CLOSED: "Tiền về sau khi yêu cầu đã đóng",
  PAID_AFTER_ORDER_CLOSED: "Tiền về sau khi đơn đã đóng/hủy",
  DUPLICATE_PAYMENT: "Thanh toán trùng",
  TERMINAL_MISMATCH: "Sai máy SmartPOS"
};

/** RECONCILE_REQUIRED: VNPay báo đã nhận tiền nhưng đơn không hoàn tất được. Không in vé. */
export const SmartPosReconcileDialog = ({
  status,
  onClose
}: {
  status: VnpaySposOrderPaymentStatus | null;
  onClose: () => void;
}) => {
  const { token } = theme.useToken();
  const { message } = useAntdApp();
  const bill = status?.bill;
  const rows: [string, string][] = status
    ? [
        ["Số tiền VNPay báo nhận", bill ? formatMoney(bill.amount) : "--"],
        ["Mã GD VNPay", bill?.transactionId ?? "--"],
        [
          "Máy SmartPOS",
          status.request
            ? `${status.request.terminalCode} · ${status.request.terminalName}`
            : (bill?.terminalCode ?? "--")
        ],
        ["Thời điểm ghi nhận", bill ? dayjs(bill.updatedAt).format("HH:mm:ss · DD/MM/YYYY") : "--"],
        [
          "Lý do",
          bill?.reconcileReason
            ? (RECONCILE_REASON_LABEL[bill.reconcileReason] ?? bill.reconcileReason)
            : "--"
        ],
        ["Mã bill", bill?.billNumber ?? "--"]
      ]
    : [];

  const copy = async () => {
    const lines = rows.map(([label, value]) => `${label}: ${value}`);
    const text = [`Đơn #${status?.orderId}`, ...lines].join("\n");
    try {
      await navigator.clipboard.writeText(text);
      message.success("Đã sao chép thông tin đối soát");
    } catch {
      message.error("Không sao chép được, vui lòng ghi lại thông tin");
    }
  };

  return (
    <Modal
      open={!!status}
      width={600}
      centered
      closable={false}
      keyboard={false}
      mask={{ closable: false }}
      footer={
        <div className="flex justify-end gap-2">
          <Button icon={<Copy size={16} />} onClick={() => void copy()}>
            Sao chép thông tin
          </Button>
          <Button type="primary" onClick={onClose}>
            Đã báo quản lý
          </Button>
        </div>
      }
    >
      <NoticeLayout
        icon={<Scale size={24} style={{ color: token.colorWarning }} />}
        title={
          <span className="flex flex-wrap items-center gap-2">
            Cần đối soát — không in vé
            <Tag variant="filled" color="purple" className="m-0! font-semibold!">
              Đơn #{status?.orderId}
            </Tag>
          </span>
        }
      >
        VNPay báo đã nhận tiền nhưng đơn không hoàn tất được trên hệ thống. <b>Không in vé</b> cho
        đơn này và báo quản lý để đối soát hoặc hoàn tiền.
        <dl className="mt-3 grid grid-cols-[200px_1fr] overflow-hidden rounded-lg border border-gray-200 dark:border-white/10">
          {rows.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="border-b border-gray-200 bg-gray-50 px-3 py-1.5 text-trunks last:border-b-0 dark:border-white/10 dark:bg-white/4 dark:text-white/60">
                {label}
              </dt>
              <dd
                className={`m-0 border-b border-gray-200 px-3 py-1.5 font-semibold dark:border-white/10 ${label.startsWith("Mã") ? "font-mono" : ""}`}
              >
                {value}
              </dd>
            </div>
          ))}
        </dl>
      </NoticeLayout>
    </Modal>
  );
};

/**
 * Gửi yêu cầu sang SmartPOS bị backend từ chối (trước khi có giao dịch trên máy): cảnh báo, nhấn mạnh
 * khách chưa bị trừ tiền. "Gửi lại" chỉ khi có ý nghĩa (vd. máy bận); "Đóng" kết thúc đơn, trả ghế.
 */
export const SmartPosSendErrorDialog = ({
  error,
  orderId,
  terminalLabel,
  isResending,
  isClosing,
  onResend,
  onClose
}: {
  error: SmartPosSendErrorContent | null;
  orderId: number | null;
  terminalLabel: string;
  isResending: boolean;
  isClosing: boolean;
  onResend: () => void;
  onClose: () => void;
}) => {
  const { token } = theme.useToken();
  const busy = isResending || isClosing;
  return (
    <Modal
      open={!!error}
      width={500}
      centered
      closable={false}
      keyboard={false}
      mask={{ closable: false }}
      footer={
        <div className="flex justify-end gap-2">
          <Button loading={isClosing} disabled={busy && !isClosing} onClick={onClose}>
            Đóng
          </Button>
          {error?.canResend && (
            <Button
              type="primary"
              icon={<Send size={16} />}
              loading={isResending}
              disabled={busy && !isResending}
              onClick={onResend}
            >
              Gửi lại
            </Button>
          )}
        </div>
      }
    >
      {error && (
        <NoticeLayout
          icon={<TriangleAlert size={24} style={{ color: token.colorWarning }} />}
          title={error.title}
        >
          <p className="m-0">{error.description}</p>
          <ul className="mt-1.5 mb-0 list-disc pl-4.5 text-trunks dark:text-white/65">
            <li className="my-0.5">
              Khách <b>chưa bị trừ tiền</b> cho đơn #{orderId}.
            </li>
            {error.canResend ? <li className="my-0.5">Máy: {terminalLabel}.</li> : null}
            <li className="my-0.5">
              Đóng: kết thúc đơn, trả ghế để chọn phương thức thanh toán khác.
            </li>
          </ul>
        </NoticeLayout>
      )}
    </Modal>
  );
};
