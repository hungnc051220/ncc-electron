// Màn "Thanh toán VNPay SmartPOS": cùng khung hai cột với QrCodeDialog (thu ngân quen mắt), vừa 1024×768.
// Trái: Thông tin vé, Chi tiết thanh toán, hộp trạng thái giao dịch. Phải: máy SmartPOS (minh họa), máy/hình
// thức/mã GD và các nút. Không có mã QR trên Electron: khách thanh toán trên máy SmartPOS.
import { formatMoney } from "@renderer/lib/utils";
import type { VnpaySposOrderPaymentStatus, VnpaySposPaymentType } from "@shared/types";
import { Alert, Button, Modal, Tag } from "antd";
import dayjs from "dayjs";
import {
  CreditCard,
  LoaderCircle,
  PhoneCall,
  Printer,
  ReceiptText,
  RefreshCw,
  SearchCheck,
  Smartphone,
  Ticket,
  WifiOff,
  X
} from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import {
  getSmartPosPaymentType,
  getSmartPosStatusContent,
  SMART_POS_PAYMENT_TYPE_LABEL
} from "../smartPosUi";
import SmartPosBrand from "./SmartPosBrand";
import SmartPosDevice from "./SmartPosDevice";
import SmartPosStatusCard, { SMART_POS_TAG_COLOR } from "./SmartPosStatusCard";

/** Thông tin đơn hiển thị trên màn chờ (đơn vừa tạo, hoặc đọc lại khi khôi phục giao dịch). */
export interface SmartPosOrderSummary {
  orderId: number;
  orderTotal: number;
  orderDiscount: number;
  voucherCode?: string | null;
  seats: string;
  filmName: string;
  roomName: string;
  projectDate: string;
  projectTime: string;
}

/** Sau khi backend xác nhận PAID: đang in / đã in / in lỗi (cho in lại) / không có quyền in. */
export type SmartPosPrintState = "idle" | "printing" | "printed" | "failed" | "skipped";

export interface SmartPosPaymentDialogProps {
  open: boolean;
  order: SmartPosOrderSummary | null;
  status: VnpaySposOrderPaymentStatus | null;
  /** Máy của quầy (`pos-config`) khi backend chưa trả `request`. */
  terminal: { code: string; name: string } | null;
  paymentType: VnpaySposPaymentType | null;
  /** Mốc bắt đầu chờ (ms, đồng hồ máy) khi chưa có `request.createdAt`. */
  startedAt: number | null;
  isStarting: boolean;
  isChecking: boolean;
  isCancelling: boolean;
  isClosing: boolean;
  connectionLost: boolean;
  /** Lúc nhận trạng thái gần nhất (ms), hiện khi mất kết nối. */
  lastUpdatedAt: number | null;
  printState: SmartPosPrintState;
  onCheck: () => void;
  onCancelRequest: () => void;
  onRetry: () => void;
  onClose: () => void;
  onCloseInBackground: () => void;
  onReprint: () => void;
}

const SectionTitle = ({ icon, children }: { icon: ReactNode; children: ReactNode }) => (
  <p className="mb-3 flex items-center gap-2 font-semibold text-black dark:text-white">
    <span className="text-primary dark:text-indigo-300">{icon}</span>
    {children}
  </p>
);

const InfoRow = ({
  label,
  value,
  valueClassName = ""
}: {
  label: string;
  value: string;
  valueClassName?: string;
}) => (
  <div className="grid grid-cols-[110px_minmax(0,1fr)] gap-3 text-sm">
    <span className="text-trunks dark:text-white/60">{label}</span>
    <span
      title={value}
      className={`line-clamp-2 font-semibold text-black dark:text-white ${valueClassName}`}
    >
      {value}
    </span>
  </div>
);

const KvRow = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="my-1 flex items-center justify-between gap-2">
    <span className="shrink-0 whitespace-nowrap text-trunks dark:text-white/60">{label}</span>
    <span className="flex min-w-0 justify-end text-right font-semibold">{children}</span>
  </div>
);

const formatElapsed = (ms: number) => {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
};

/** Mốc bắt đầu chờ theo giờ máy: `request.createdAt` quy đổi qua `serverTime` (lệch đồng hồ). */
const resolveStartedAt = (
  status: VnpaySposOrderPaymentStatus | null,
  fallback: number | null,
  receivedAt: number
) => {
  const createdAt = Date.parse(status?.request?.createdAt ?? "");
  const serverTime = Date.parse(status?.serverTime ?? "");
  if (Number.isFinite(createdAt) && Number.isFinite(serverTime)) {
    return createdAt + (receivedAt - serverTime);
  }
  return fallback;
};

const useNow = (active: boolean) => {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (!active) return;
    setNow(Date.now());
    const timer = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(timer);
  }, [active]);
  return now;
};

const PaymentTypeTag = ({ paymentType }: { paymentType: VnpaySposPaymentType | null }) =>
  paymentType ? (
    <Tag
      color="processing"
      className="m-0! inline-flex! items-center gap-1 font-semibold!"
      data-testid="spos-payment-type"
    >
      {paymentType === "VNPAY_QRCODE" ? (
        <Smartphone size={12} className="mb-0! shrink-0" aria-hidden />
      ) : (
        <CreditCard size={12} className="mb-0! shrink-0" aria-hidden />
      )}
      <span className="leading-5">{SMART_POS_PAYMENT_TYPE_LABEL[paymentType]}</span>
    </Tag>
  ) : (
    <span>—</span>
  );

const SmartPosPaymentDialog = ({
  open,
  order,
  status,
  terminal,
  paymentType: selectedPaymentType,
  startedAt,
  isStarting,
  isChecking,
  isCancelling,
  isClosing,
  connectionLost,
  lastUpdatedAt,
  printState,
  onCheck,
  onCancelRequest,
  onRetry,
  onClose,
  onCloseInBackground,
  onReprint
}: SmartPosPaymentDialogProps) => {
  const terminalCode = status?.request?.terminalCode ?? terminal?.code ?? null;
  const terminalName = status?.request?.terminalName ?? terminal?.name ?? null;
  const paymentType = getSmartPosPaymentType(status, selectedPaymentType);
  const content = getSmartPosStatusContent({
    status,
    paymentType,
    terminalCode,
    isStarting,
    isChecking
  });
  const [receivedAt, setReceivedAt] = useState(() => Date.now());
  useEffect(() => setReceivedAt(Date.now()), [status]);
  const now = useNow(open && content.showTimer);
  const waitStart = resolveStartedAt(status, startedAt, receivedAt);
  const busy = isStarting || isChecking || isCancelling || isClosing;
  const amount = status?.bill?.amount ?? order?.orderTotal ?? 0;
  const isU22 = order?.voucherCode === "U22Ticket";
  const discount = isU22 ? 0 : (order?.orderDiscount ?? 0);
  const seatCount = order?.seats ? order.seats.split(",").filter((seat) => seat.trim()).length : 0;

  let description: ReactNode = content.description;
  if (status?.paymentState === "PAID") {
    description =
      printState === "printing"
        ? "Đang in vé… Màn này tự đóng khi in xong."
        : printState === "failed"
          ? "In vé chưa thành công. Kiểm tra máy in rồi bấm In lại vé."
          : printState === "printed"
            ? "Đã in vé."
            : "VNPay đã xác nhận giao dịch.";
  }

  const statusCard = (
    <SmartPosStatusCard
      tone={content.tone}
      icon={content.icon}
      spin={content.spin}
      title={content.title}
      description={description}
      stale={connectionLost && status?.paymentState !== "PAID"}
      timer={
        content.showTimer && waitStart !== null
          ? { label: content.timerLabel, value: formatElapsed(now - waitStart) }
          : null
      }
    >
      {content.failureCode && (
        <div className="mt-1.5 flex flex-wrap gap-1.5">
          <Tag color="error" className="m-0!">
            Mã lỗi: {content.failureCode}
          </Tag>
          <Tag className="m-0!">Khách chưa bị trừ tiền</Tag>
        </div>
      )}
      {content.steps && (
        <ol className="mt-1.5 mb-0 list-decimal pl-4.5 text-[13px] text-black dark:text-white/85">
          {content.steps.map((step) => (
            <li key={step} className="my-0.5">
              {step}
            </li>
          ))}
        </ol>
      )}
    </SmartPosStatusCard>
  );

  const block = { block: true, size: "large" as const };
  let actions: ReactNode = null;
  let hint: string | null = null;
  switch (content.actions) {
    case "waiting":
      actions = (
        <>
          <Button
            {...block}
            type="primary"
            icon={<SearchCheck size={18} />}
            loading={isChecking}
            disabled={busy && !isChecking}
            onClick={onCheck}
          >
            Kiểm tra lại
          </Button>
          <Button
            {...block}
            icon={<X size={18} />}
            loading={isCancelling}
            disabled={(busy && !isCancelling) || connectionLost || !status}
            onClick={onCancelRequest}
          >
            Hủy yêu cầu
          </Button>
        </>
      );
      hint = connectionLost
        ? "Không hủy được khi đang mất kết nối."
        : "Không có mã QR trên máy tính: khách thanh toán trên SmartPOS.";
      break;
    case "cancelRequested":
      actions = (
        <>
          <Button
            {...block}
            type="primary"
            icon={<SearchCheck size={18} />}
            loading={isChecking}
            disabled={busy && !isChecking}
            onClick={onCheck}
          >
            Kiểm tra lại
          </Button>
          <Button {...block} icon={<X size={18} />} disabled>
            Đã gửi yêu cầu hủy
          </Button>
        </>
      );
      break;
    case "unknown":
      actions = (
        <>
          <Button
            {...block}
            type="primary"
            icon={<SearchCheck size={18} />}
            loading={isChecking}
            disabled={busy && !isChecking}
            onClick={onCheck}
          >
            Kiểm tra lại
          </Button>
          <Button
            {...block}
            icon={<PhoneCall size={18} />}
            disabled={busy}
            onClick={onCloseInBackground}
          >
            Đóng, chờ quản lý xử lý
          </Button>
        </>
      );
      hint = "Không đổi phương thức thanh toán cho đơn này.";
      break;
    case "failedActive":
      actions = (
        <>
          <Button
            {...block}
            type="primary"
            icon={<RefreshCw size={18} />}
            loading={isStarting}
            disabled={busy && !isStarting}
            onClick={onRetry}
          >
            Thử lại trên SmartPOS
          </Button>
          <Button
            {...block}
            danger
            icon={<X size={18} />}
            loading={isCancelling}
            disabled={(busy && !isCancelling) || connectionLost}
            onClick={onCancelRequest}
          >
            Hủy yêu cầu
          </Button>
        </>
      );
      hint = `Thử lại dùng cùng hình thức ${paymentType ? SMART_POS_PAYMENT_TYPE_LABEL[paymentType] : ""}. Muốn đổi hình thức: Hủy yêu cầu rồi chọn lại.`;
      break;
    case "failedFinal":
      actions = (
        <>
          <Button
            {...block}
            type="primary"
            icon={<RefreshCw size={18} />}
            loading={isStarting}
            disabled={busy && !isStarting}
            onClick={onRetry}
          >
            Thử lại trên SmartPOS
          </Button>
          <Button {...block} loading={isClosing} disabled={busy && !isClosing} onClick={onClose}>
            Đóng
          </Button>
        </>
      );
      hint = "Đóng: kết thúc đơn và trả ghế.";
      break;
    case "closed":
      actions = (
        <Button
          {...block}
          type="primary"
          loading={isClosing}
          disabled={busy && !isClosing}
          onClick={onClose}
        >
          Đóng
        </Button>
      );
      break;
    case "paid":
      actions =
        printState === "failed" ? (
          <>
            <Button {...block} type="primary" icon={<Printer size={18} />} onClick={onReprint}>
              In lại vé
            </Button>
            <Button {...block} onClick={onClose}>
              Đóng
            </Button>
          </>
        ) : printState === "printing" ? (
          <>
            <Button
              {...block}
              type="primary"
              icon={<LoaderCircle size={18} className="animate-spin" />}
              disabled
            >
              Đang in vé…
            </Button>
            <Button {...block} disabled>
              Đóng
            </Button>
          </>
        ) : (
          <Button {...block} type="primary" onClick={onClose}>
            Đóng
          </Button>
        );
      break;
  }

  // Không có nút X khi giao dịch còn có thể thu tiền: đóng màn chỉ qua các nút trên.
  const isSettled = ["paid", "closed"].includes(content.actions) && printState !== "printing";

  return (
    <Modal
      open={open}
      centered
      width="min(880px, calc(100vw - 32px))"
      footer={null}
      closable={isSettled}
      onCancel={isSettled ? onClose : undefined}
      keyboard={false}
      mask={{ closable: false }}
      destroyOnHidden
      title={
        <div className="flex flex-wrap items-center gap-2.5 pr-8">
          <span>Thanh toán VNPay SmartPOS</span>
          {order && (
            <Tag variant="filled" color="purple" className="m-0! font-semibold!">
              Đơn #{order.orderId}
            </Tag>
          )}
          <Tag
            color={SMART_POS_TAG_COLOR[content.tone]}
            className="m-0! font-semibold!"
            data-testid="spos-title-tag"
          >
            {content.tag}
          </Tag>
        </div>
      }
    >
      {connectionLost && status?.paymentState !== "PAID" && (
        <Alert
          type="warning"
          showIcon
          icon={<WifiOff size={18} />}
          className="mt-1.5 mb-1"
          title="Mất kết nối máy chủ — đang thử kết nối lại"
          description={
            <>
              Đây <b>không phải</b> lỗi thanh toán. Khách có thể vẫn đang thanh toán; kết quả cập
              nhật khi có kết nối.
              {lastUpdatedAt && (
                <> Cập nhật gần nhất lúc {dayjs(lastUpdatedAt).format("HH:mm:ss")}.</>
              )}
            </>
          }
        />
      )}
      <div className="grid grid-cols-[minmax(0,1fr)_300px] items-stretch gap-5 pt-2">
        <div className="flex min-w-0 flex-col gap-4">
          <section className="rounded-xl bg-goku p-4 dark:bg-app-bg-container">
            <SectionTitle icon={<Ticket size={18} />}>Thông tin vé</SectionTitle>
            <div className="space-y-2">
              <InfoRow label="Phim" value={order?.filmName || "--"} />
              <InfoRow label="Ghế" value={order?.seats || "--"} valueClassName="text-whis!" />
              <InfoRow label="Phòng chiếu" value={order?.roomName || "--"} />
              <InfoRow
                label="Suất chiếu"
                value={
                  order
                    ? `${dayjs(order.projectTime).format("HH:mm")} · ${dayjs(order.projectDate).format("DD/MM/YYYY")}`
                    : "--"
                }
              />
            </div>
          </section>
          <section className="flex flex-col overflow-hidden rounded-xl border border-gray-200 dark:border-white/10">
            <div className="space-y-2.5 p-4">
              <SectionTitle icon={<ReceiptText size={18} />}>Chi tiết thanh toán</SectionTitle>
              <div className="flex items-start justify-between gap-3 text-sm">
                <span className="text-trunks dark:text-white/65">
                  Tiền vé
                  {seatCount > 0 && (
                    <span className="text-xs text-gray-400"> · {seatCount} ghế</span>
                  )}
                </span>
                <span className="font-semibold tabular-nums">
                  {formatMoney((order?.orderTotal ?? 0) + discount)}
                </span>
              </div>
              {discount > 0 && (
                <div className="flex items-start justify-between gap-3 text-sm">
                  <span className="text-trunks dark:text-white/65">Giảm giá</span>
                  <span className="font-semibold text-emerald-600 tabular-nums dark:text-emerald-400">
                    −{formatMoney(discount)}
                  </span>
                </div>
              )}
            </div>
            <div className="mt-auto flex items-center justify-between gap-4 border-t border-primary/15 bg-primary/5 px-4 py-3 dark:border-white/10 dark:bg-primary/15">
              <span className="font-semibold text-black dark:text-white">Tổng thanh toán</span>
              <span
                data-testid="spos-amount"
                className="text-[30px] leading-tight font-bold text-primary tabular-nums dark:text-indigo-300"
              >
                {formatMoney(amount)}
              </span>
            </div>
          </section>
          {statusCard}
        </div>
        <aside className="flex flex-col items-center rounded-xl border border-gray-200 p-4 dark:border-white/10">
          <SmartPosBrand />
          <SmartPosDevice screen={content.device} amount={amount} />
          <div className="mt-3.5 w-full border-t border-dashed border-gray-200 pt-2.5 text-[13px] dark:border-white/10">
            <KvRow label="Trạng thái GD">
              <Tag color={SMART_POS_TAG_COLOR[content.tone]} className="m-0! font-semibold!">
                {content.tag}
              </Tag>
            </KvRow>
            <KvRow label="Máy">
              <span
                className="block min-w-0 truncate"
                title={
                  terminalCode
                    ? `${terminalCode}${terminalName ? ` · ${terminalName}` : ""}`
                    : undefined
                }
                data-testid="spos-terminal"
              >
                {terminalCode ? `${terminalCode}${terminalName ? ` · ${terminalName}` : ""}` : "—"}
              </span>
            </KvRow>
            <KvRow label="Hình thức">
              <PaymentTypeTag paymentType={paymentType} />
            </KvRow>
            {status?.bill?.transactionId && (
              <KvRow label="Mã GD VNPay">
                <span className="font-mono">{status.bill.transactionId}</span>
              </KvRow>
            )}
          </div>
          <div className="mt-auto flex w-full flex-col gap-2 pt-3.5">
            {actions}
            {hint && <p className="text-center text-xs text-gray-500 dark:text-white/45">{hint}</p>}
          </div>
        </aside>
      </div>
    </Modal>
  );
};

export default SmartPosPaymentDialog;
