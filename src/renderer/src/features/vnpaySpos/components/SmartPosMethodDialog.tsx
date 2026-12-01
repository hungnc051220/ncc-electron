import { formatMoney } from "@renderer/lib/utils";
import type { VnpaySposPaymentType } from "@shared/types";
import { Button, Modal } from "antd";
import { CreditCard, Send, Smartphone } from "lucide-react";
import { useEffect, useState } from "react";
import SmartPosBrand from "./SmartPosBrand";

export interface SmartPosMethodDialogProps {
  open: boolean;
  /** `null`: số tiền do server tính khi tạo đơn (thẻ thành viên, đổi điểm…). */
  amount: number | null;
  seatCount: number;
  seats: string;
  roomName?: string;
  terminal: { code: string; name: string } | null;
  /** Hình thức máy hỗ trợ (`pos-config.terminal.supportedPaymentTypes`); chỉ hiện các hình thức này. */
  supportedPaymentTypes: VnpaySposPaymentType[];
  sending: boolean;
  onCancel: () => void;
  onSend: (paymentType: VnpaySposPaymentType) => void;
}

const METHODS: {
  value: VnpaySposPaymentType;
  icon: typeof Smartphone;
  title: string;
  description: string;
}[] = [
  {
    value: "VNPAY_QRCODE",
    icon: Smartphone,
    title: "Quét mã QR",
    description: "QR hiện trên màn hình máy SmartPOS"
  },
  {
    value: "VNPAY_SPOS_CARD",
    icon: CreditCard,
    title: "Thanh toán thẻ",
    description: "Quẹt / chạm / cắm thẻ trên máy"
  }
];

/**
 * Bấm "In vé" khi chọn SmartPOS: bắt buộc chọn QR hoặc thẻ (mặc định chưa chọn) nên Bottom Action Bar
 * không cao thêm. Hủy: chưa tạo đơn.
 */
const SmartPosMethodDialog = ({
  open,
  amount,
  seatCount,
  seats,
  roomName,
  terminal,
  supportedPaymentTypes,
  sending,
  onCancel,
  onSend
}: SmartPosMethodDialogProps) => {
  const [method, setMethod] = useState<VnpaySposPaymentType | null>(null);
  const methods = METHODS.filter((item) => supportedPaymentTypes.includes(item.value));

  useEffect(() => {
    if (!open) setMethod(null);
  }, [open]);

  return (
    <Modal
      open={open}
      width={520}
      centered
      onCancel={sending ? undefined : onCancel}
      closable={!sending}
      keyboard={!sending}
      mask={{ closable: false }}
      destroyOnHidden
      title={
        <span className="flex items-center gap-2.5 pr-8">
          <SmartPosBrand />
          <span>Thanh toán qua máy SmartPOS</span>
        </span>
      }
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onCancel} disabled={sending}>
            Hủy
          </Button>
          <Button
            type="primary"
            icon={<Send size={16} />}
            disabled={!method || sending}
            loading={sending}
            onClick={() => method && onSend(method)}
          >
            {sending ? "Đang gửi…" : "Gửi sang SmartPOS"}
          </Button>
        </div>
      }
    >
      <div className="mt-1 mb-3 flex items-end justify-between gap-3 rounded-lg bg-goku px-3 py-2.5 dark:bg-app-bg-container">
        <div className="min-w-0">
          <p className="truncate text-xs text-gray-500 dark:text-white/45">
            {seatCount} vé · {seats}
            {roomName ? ` · ${roomName}` : ""}
          </p>
          {terminal && (
            <p className="mt-0.5 text-[13px]">
              Máy: <b className="font-mono">{terminal.code}</b> · {terminal.name}
            </p>
          )}
        </div>
        <span
          data-testid="spos-method-amount"
          className="shrink-0 text-[22px] font-extrabold text-whis tabular-nums dark:text-indigo-300"
        >
          {amount === null ? (
            <span className="text-sm font-semibold text-trunks dark:text-white/65">
              Tính theo thẻ thành viên
            </span>
          ) : (
            formatMoney(amount)
          )}
        </span>
      </div>
      <p className="mb-2 text-[13px] font-semibold">
        <span className="mr-1 text-red-500">*</span>Khách thanh toán trên máy bằng:
      </p>
      <div
        role="radiogroup"
        aria-label="Hình thức thanh toán SmartPOS"
        className={`grid gap-2.5 ${methods.length === 1 ? "grid-cols-1" : "grid-cols-2"}`}
      >
        {methods.map((item) => {
          const selected = method === item.value;
          const Icon = item.icon;
          return (
            <button
              key={item.value}
              type="button"
              role="radio"
              aria-checked={selected}
              disabled={sending}
              onClick={() => setMethod(item.value)}
              // Giao diện như preview đã duyệt; chỉ tăng padding (không cố định chiều cao) để chữ không sát viền.
              className={`flex cursor-pointer items-center gap-3 rounded-[10px] border-[1.5px] bg-white px-4 py-3.5 text-left transition-colors disabled:cursor-not-allowed dark:bg-[#141414] ${
                selected
                  ? "border-primary bg-[#eef0fa]! shadow-[0_0_0_2px_rgba(70,79,180,0.18)] dark:bg-primary/20!"
                  : method
                    ? "border-gray-300 dark:border-white/20"
                    : "border-[#faad14] dark:border-[#d89614]"
              }`}
            >
              <Icon size={26} className="shrink-0 text-indigo-600 dark:text-indigo-300" />
              <span className="min-w-0">
                <b className="block text-[15px] leading-5">{item.title}</b>
                <small className="mt-0.5 block text-xs leading-4 text-gray-500 dark:text-white/45">
                  {item.description}
                </small>
              </span>
            </button>
          );
        })}
      </div>
      {methods.length === 1 && terminal && (
        <p className="mt-2 text-xs text-gray-500 dark:text-white/45">
          {terminal.code} chỉ hỗ trợ {methods[0].value === "VNPAY_QRCODE" ? "QR" : "thẻ"}.
        </p>
      )}
    </Modal>
  );
};

export default SmartPosMethodDialog;
