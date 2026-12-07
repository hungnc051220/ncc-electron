import { getVnpaySposErrorInfo } from "@renderer/api/vnpaySpos.api";
import { isSmartPosExistingTransactionCode } from "./smartPosPaymentTracker";
import { ordersApi } from "@renderer/api/orders.api";
import { ordersKeys } from "@renderer/hooks/orders/keys";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type {
  OrderDetailProps,
  OrderResponseProps,
  SmartPosCustomerDisplayData,
  VnpaySposOrderPaymentStatus,
  VnpaySposPaymentType
} from "@shared/types";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import SmartPosMethodDialog from "./components/SmartPosMethodDialog";
import {
  SmartPosReconcileDialog,
  SmartPosSendErrorDialog
} from "./components/SmartPosNoticeDialogs";
import SmartPosPaymentDialog, {
  type SmartPosOrderSummary,
  type SmartPosPrintState
} from "./components/SmartPosPaymentDialog";
import {
  addSmartPosPrintPending,
  getDefaultSmartPosStorage,
  removeSmartPosPrintPending
} from "./smartPosPaymentStorage";
import {
  getSmartPosCancelErrorMessage,
  getSmartPosPaymentType,
  getSmartPosSendErrorContent,
  getSmartPosUnavailableMessage,
  type SmartPosSendErrorContent
} from "./smartPosUi";
import { useSmartPosPayment } from "./useSmartPosPayment";
import { useSmartPosPosConfig } from "./useSmartPosPosConfig";

export interface SmartPosCreatedOrder {
  order: OrderResponseProps;
  summary: SmartPosOrderSummary;
}

/** Thông tin hiện trên hộp chọn QR/thẻ (trước khi tạo đơn). */
export interface SmartPosCheckoutDisplay {
  /** `null`: số tiền do server tính khi tạo đơn (thẻ thành viên, đổi điểm…). */
  amount: number | null;
  seatCount: number;
  seats: string;
  roomName?: string;
}

export interface UseSmartPosCheckoutOptions<TParams> {
  planScreenId: number;
  canPrint: boolean;
  /**
   * Tạo đơn SmartPOS (`paymentMethodSystemName = Payments.VNPay.SmartPOS`) theo nghiệp vụ bán vé hiện
   * có. `null` khi không tạo được (đã báo lỗi cho thu ngân).
   */
  createOrder: (
    params: TParams | undefined,
    paymentType: VnpaySposPaymentType
  ) => Promise<SmartPosCreatedOrder | null>;
  /** Luồng in vé hiện có; `true` khi in và ghi nhận đã in thành công. */
  printOrder: (orderId: number) => Promise<boolean>;
  /** Kết thúc đơn chưa thu tiền (trả ghế). `false` khi backend từ chối (đã báo lỗi). */
  endOrder: (orderId: number) => Promise<boolean>;
  /** Backend đã xác nhận PAID (một lần mỗi đơn): cập nhật "Tiền vừa bán", bỏ chọn ghế, hóa đơn. */
  onPaid: (status: VnpaySposOrderPaymentStatus, summary: SmartPosOrderSummary | null) => void;
  /** Màn chờ đóng không thu tiền / chạy nền: bỏ chọn ghế của đơn. */
  onReleased: () => void;
}

const SEND_REASON = "Thu ngân hủy yêu cầu trên Electron";

/** Ghế của đơn đọc lại (khôi phục giao dịch sau khi tắt/mở lại). */
const getOrderSeats = (order: OrderResponseProps) => {
  const sources: Array<string | undefined> = order.items?.length
    ? order.items.flatMap((item) => [
        item.listChairValueF1,
        item.listChairValueF2,
        item.listChairValueF3
      ])
    : [order.listChairValueF1];
  return sources
    .flatMap((value) => (value || "").split(","))
    .map((seat) => seat.trim())
    .filter(Boolean)
    .join(", ");
};

export const toSmartPosOrderSummary = (detail: OrderDetailProps): SmartPosOrderSummary => ({
  orderId: detail.order.id,
  orderTotal: detail.order.orderTotal,
  orderDiscount: detail.order.orderDiscount,
  voucherCode: (detail.order as unknown as { voucherCode?: string }).voucherCode ?? null,
  seats: getOrderSeats(detail.order),
  filmName: detail.film?.filmName ?? detail.planScreening?.filmInfo?.filmName ?? "",
  roomName: detail.room?.name ?? detail.planScreening?.roomInfo?.name ?? "",
  projectDate: detail.planScreening?.projectDate ?? "",
  projectTime: detail.planScreening?.projectTime ?? ""
});

interface ActiveOrder {
  orderId: number;
  summary: SmartPosOrderSummary | null;
  paymentType: VnpaySposPaymentType | null;
  startedAt: number | null;
}

interface SendError {
  orderId: number;
  paymentType: VnpaySposPaymentType | null;
  content: SmartPosSendErrorContent;
}

/**
 * Luồng SmartPOS (Server-to-Server) trên màn bán vé: In vé → chọn QR/thẻ → tạo đơn → backend gọi VNPay
 * `merchantorder`, VNPay đẩy yêu cầu xuống máy của quầy → màn chờ theo dõi (socket + polling qua
 * `useSmartPosPayment`) → chỉ khi backend xác nhận PAID (IPN VNPay) mới báo thành công và in vé (một lần).
 * Không đi qua `create-qr` của VietQR/VNPayQR. Hết giờ chờ không bao giờ tự trả ghế.
 */
export function useSmartPosCheckout<TParams>(options: UseSmartPosCheckoutOptions<TParams>) {
  const { message, modal } = useAntdApp();
  const posShortName = useSettingPosStore((state) => state.posShortName);
  const config = useSmartPosPosConfig(posShortName);
  const terminalSummary = config.data?.terminal ?? null;
  const terminal = useMemo(
    () =>
      terminalSummary
        ? { code: terminalSummary.terminalCode, name: terminalSummary.terminalName }
        : null,
    [terminalSummary]
  );
  const optionsRef = useRef(options);
  optionsRef.current = options;

  const [methodState, setMethodState] = useState<{
    params: TParams | undefined;
    display: SmartPosCheckoutDisplay;
  } | null>(null);
  const [sending, setSending] = useState(false);
  const sendingRef = useRef(false);
  const [active, setActive] = useState<ActiveOrder | null>(null);
  const activeRef = useRef<ActiveOrder | null>(null);
  activeRef.current = active;
  const [dialogOpen, setDialogOpen] = useState(false);
  const [checking, setChecking] = useState(false);
  const [closing, setClosing] = useState(false);
  const [printState, setPrintState] = useState<SmartPosPrintState>("idle");
  const [sendError, setSendError] = useState<SendError | null>(null);
  const [resending, setResending] = useState(false);
  const [reconcileStatus, setReconcileStatus] = useState<VnpaySposOrderPaymentStatus | null>(null);
  const [lastUpdatedAt, setLastUpdatedAt] = useState<number | null>(null);
  const customerDisplayRef = useRef(false);
  const finishRef = useRef<() => void>(() => undefined);

  const closeCustomerDisplay = useCallback(() => {
    if (!customerDisplayRef.current) return;
    customerDisplayRef.current = false;
    window.api?.sendQrClose();
  }, []);

  const handlePaid = useCallback(
    async (status: VnpaySposOrderPaymentStatus) => {
      const orderId = Number(status.orderId);
      const current = activeRef.current;
      closeCustomerDisplay();
      optionsRef.current.onPaid(status, current?.orderId === orderId ? current.summary : null);
      message.success("Thanh toán thành công! Đang cập nhật dữ liệu...");
      // Đơn đang chạy nền (đã đóng màn chờ UNKNOWN): mở lại để thu ngân thấy kết quả và trạng thái in.
      if (current?.orderId === orderId) setDialogOpen(true);
      if (!optionsRef.current.canPrint) {
        setPrintState("skipped");
        return;
      }
      const storage = getDefaultSmartPosStorage();
      setPrintState("printing");
      addSmartPosPrintPending(storage, orderId);
      const printed = await optionsRef.current.printOrder(orderId);
      if (!printed) {
        setPrintState("failed");
        return;
      }
      removeSmartPosPrintPending(storage, orderId);
      setPrintState("printed");
      // In xong: màn chờ tự đóng và giao dịch được dọn (không còn "đang chờ" trên radio SmartPOS).
      if (activeRef.current?.orderId === orderId) finishRef.current();
    },
    [closeCustomerDisplay, message]
  );

  const tracker = useSmartPosPayment({
    planScreenId: options.planScreenId,
    pollIntervalSeconds: config.pollIntervalSeconds,
    posShortName,
    autoResume: true,
    onStatus: useCallback(() => setLastUpdatedAt(Date.now()), []),
    onPaid: useCallback(
      (status: VnpaySposOrderPaymentStatus) => void handlePaid(status),
      [handlePaid]
    ),
    onReconcileRequired: useCallback(
      (status: VnpaySposOrderPaymentStatus) => {
        closeCustomerDisplay();
        setDialogOpen(false);
        setReconcileStatus(status);
      },
      [closeCustomerDisplay]
    ),
    onClosed: useCallback(
      (status: VnpaySposOrderPaymentStatus) => {
        closeCustomerDisplay();
        message.warning(`Đơn #${status.orderId} đã bị hủy hoặc kết thúc. Không in vé cho đơn này.`);
      },
      [closeCustomerDisplay, message]
    )
  });

  // Khôi phục giao dịch đang chờ (mở lại màn bán vé, khởi động lại Electron): mở lại màn chờ.
  useEffect(() => {
    if (!tracker.isTracking || tracker.mode !== "payment" || tracker.orderId === null) return;
    if (activeRef.current?.orderId === tracker.orderId) return;
    setActive({ orderId: tracker.orderId, summary: null, paymentType: null, startedAt: null });
    setPrintState("idle");
    setDialogOpen(true);
  }, [tracker.isTracking, tracker.mode, tracker.orderId]);

  const needsSummary = !!active && !active.summary;
  const restoredDetail = useQuery({
    queryKey: ordersKeys.getDetail(active?.orderId ?? 0),
    queryFn: () => ordersApi.getDetail(active!.orderId),
    enabled: needsSummary
  });
  const summary = useMemo(
    () =>
      active?.summary ?? (restoredDetail.data ? toSmartPosOrderSummary(restoredDetail.data) : null),
    [active?.summary, restoredDetail.data]
  );

  const status = tracker.orderId === active?.orderId ? tracker.status : null;
  const paymentType = getSmartPosPaymentType(status, active?.paymentType ?? null);

  // Màn hình phụ cho khách: chỉ khi đang chờ thanh toán (không có nút, không có QR).
  useEffect(() => {
    const waiting =
      dialogOpen && !!summary && !!status && !tracker.isFinal && !tracker.connectionLost;
    if (!waiting || !summary) {
      if (!dialogOpen) closeCustomerDisplay();
      return;
    }
    const data: SmartPosCustomerDisplayData = {
      kind: "smartpos",
      orderId: summary.orderId,
      amount: status?.bill?.amount ?? summary.orderTotal,
      paymentType,
      filmName: summary.filmName,
      seats: summary.seats,
      projectDate: summary.projectDate,
      projectTime: summary.projectTime
    };
    customerDisplayRef.current = true;
    window.api?.sendQrOpen(data);
  }, [
    closeCustomerDisplay,
    dialogOpen,
    paymentType,
    status,
    summary,
    tracker.connectionLost,
    tracker.isFinal
  ]);

  useEffect(() => () => closeCustomerDisplay(), [closeCustomerDisplay]);

  // "Kiểm tra lại": quay loading tới khi lần lấy trạng thái kết thúc (tối đa 15 giây).
  useEffect(() => {
    if (!checking || tracker.isFetching) return;
    const timer = window.setTimeout(() => setChecking(false), 300);
    return () => window.clearTimeout(timer);
  }, [checking, tracker.isFetching]);
  useEffect(() => {
    if (!checking) return;
    const timer = window.setTimeout(() => setChecking(false), 15000);
    return () => window.clearTimeout(timer);
  }, [checking]);

  const finish = useCallback(() => {
    closeCustomerDisplay();
    setDialogOpen(false);
    tracker.dismiss();
    setActive(null);
    setPrintState("idle");
    setChecking(false);
  }, [closeCustomerDisplay, tracker]);
  finishRef.current = finish;

  /**
   * Gửi (lại) yêu cầu cho đơn; lỗi nghiệp vụ → hộp "Chưa gửi được", lỗi mạng → vẫn theo dõi. Đơn còn giao
   * dịch trước có thể thu tiền / đã thu (`BILL_IN_PROGRESS`…): mở lại màn chờ của giao dịch đó, không tạo mới.
   */
  const sendRequest = useCallback(
    async (orderId: number, type: VnpaySposPaymentType | null) => {
      if (!posShortName) return false;
      if (!type) {
        message.error("Chưa xác định hình thức QR/thẻ của đơn. Đóng màn chờ và chọn lại.");
        return false;
      }
      const result = await tracker.start(orderId, posShortName, type);
      if (result.ok || result.retryable || isSmartPosExistingTransactionCode(result.code)) {
        setSendError(null);
        setDialogOpen(true);
        if (!result.ok && result.code === "BILL_IN_PROGRESS") {
          message.warning("Giao dịch SmartPOS trước chưa có kết quả: không tạo giao dịch mới.");
        }
        return true;
      }
      closeCustomerDisplay();
      setDialogOpen(false);
      const info = getVnpaySposErrorInfo(result.error);
      setSendError({
        orderId,
        paymentType: type,
        content: getSmartPosSendErrorContent(result.code, {
          terminal: terminal ? `${terminal.code} · ${terminal.name}` : "máy SmartPOS",
          details: info.details,
          posShortName
        })
      });
      return false;
    },
    [closeCustomerDisplay, message, posShortName, terminal, tracker]
  );

  const onSend = async (type: VnpaySposPaymentType) => {
    if (sendingRef.current || !methodState) return;
    sendingRef.current = true;
    setSending(true);
    try {
      const created = await optionsRef.current.createOrder(methodState.params, type);
      if (!created) return;
      const orderId = created.order.id;
      setActive({ orderId, summary: created.summary, paymentType: type, startedAt: Date.now() });
      setPrintState("idle");
      setMethodState(null);
      setDialogOpen(true);
      await sendRequest(orderId, type);
    } finally {
      sendingRef.current = false;
      setSending(false);
    }
  };

  const hasOpenTransaction =
    !!active && tracker.orderId === active.orderId && tracker.isTracking && !tracker.isFinal;

  /** In vé khi đã chọn SmartPOS. Đơn trước còn chờ: mở lại màn chờ thay vì tạo đơn mới. */
  const requestCheckout = (params: TParams | undefined, display: SmartPosCheckoutDisplay) => {
    if (active) {
      setDialogOpen(true);
      return;
    }
    if (sendingRef.current) return;
    setMethodState({ params, display });
  };

  const onCheck = () => {
    setChecking(true);
    tracker.refresh();
  };

  const onCancelRequest = () => {
    modal.confirm({
      title: "Hủy yêu cầu thanh toán trên SmartPOS?",
      content: (
        <>
          Hỏi khách hoặc xem màn hình SmartPOS trước khi hủy.
          <ul className="mt-1.5 mb-0 list-disc pl-4.5 text-trunks dark:text-white/65">
            <li className="my-0.5">
              Nếu khách <b>đã thanh toán xong</b> trên máy, tiền vẫn có thể về và đơn sẽ được xác
              nhận.
            </li>
            <li className="my-0.5">Hệ thống chờ VNPay xác nhận hủy giao dịch trước khi trả ghế.</li>
          </ul>
        </>
      ),
      okText: "Hủy yêu cầu",
      okButtonProps: { danger: true },
      cancelText: "Quay lại",
      autoFocusButton: "cancel",
      onOk: async () => {
        const result = await tracker.cancel(SEND_REASON);
        if (!result.ok) message.error(getSmartPosCancelErrorMessage(result.code));
      }
    });
  };

  const onRetry = () => {
    if (!active) return;
    void sendRequest(active.orderId, paymentType);
  };

  const endOrderAndRelease = async (orderId: number) => {
    setClosing(true);
    try {
      const ended = await optionsRef.current.endOrder(orderId);
      if (!ended) return false;
      finish();
      optionsRef.current.onReleased();
      return true;
    } finally {
      setClosing(false);
    }
  };

  const onClose = async () => {
    const state = status?.paymentState;
    if (!active) return;
    if (state === "PAID") {
      finish();
      return;
    }
    if (state === "ORDER_CLOSED" || state === "RECONCILE_REQUIRED") {
      finish();
      optionsRef.current.onReleased();
      return;
    }
    // Yêu cầu đã kết thúc không thu tiền (hủy / hết hạn / thất bại): kết thúc đơn để trả ghế.
    const ended = await endOrderAndRelease(active.orderId);
    if (!ended) tracker.refresh();
  };

  const onCloseInBackground = () => {
    closeCustomerDisplay();
    setDialogOpen(false);
    optionsRef.current.onReleased();
    message.info("Giao dịch SmartPOS vẫn được theo dõi. Hệ thống sẽ báo khi có kết quả.");
  };

  const onReprint = async () => {
    if (!active) return;
    setPrintState("printing");
    const storage = getDefaultSmartPosStorage();
    addSmartPosPrintPending(storage, active.orderId);
    const printed = await optionsRef.current.printOrder(active.orderId);
    if (!printed) {
      setPrintState("failed");
      return;
    }
    removeSmartPosPrintPending(storage, active.orderId);
    setPrintState("printed");
    finish();
  };

  const onSendErrorClose = async () => {
    if (!sendError) return;
    const ended = await endOrderAndRelease(sendError.orderId);
    if (ended) setSendError(null);
  };

  const onResend = async () => {
    if (!sendError) return;
    setResending(true);
    try {
      await sendRequest(sendError.orderId, sendError.paymentType);
    } finally {
      setResending(false);
    }
  };

  const onReconcileClose = () => {
    setReconcileStatus(null);
    finish();
    optionsRef.current.onReleased();
  };

  const supportedPaymentTypes = terminalSummary?.supportedPaymentTypes ?? [];
  const isAvailable = config.isAvailable && !!terminalSummary && supportedPaymentTypes.length > 0;
  const unavailableMessage = isAvailable
    ? null
    : !posShortName
      ? "Chưa cấu hình máy POS."
      : config.isLoading
        ? "Đang kiểm tra SmartPOS của quầy…"
        : config.isError
          ? "Không kiểm tra được SmartPOS của quầy. Thử lại sau."
          : getSmartPosUnavailableMessage(
              config.data?.unavailableReason,
              terminal?.code,
              posShortName
            );

  /** Đơn SmartPOS còn theo dõi nền (đã đóng màn chờ UNKNOWN): bấm SmartPOS / In vé để mở lại. */
  const backgroundOrderId = active && !dialogOpen && !sendError ? active.orderId : null;

  const dialogs: ReactNode = (
    <>
      <SmartPosMethodDialog
        open={!!methodState}
        amount={methodState?.display.amount ?? null}
        seatCount={methodState?.display.seatCount ?? 0}
        seats={methodState?.display.seats ?? ""}
        roomName={methodState?.display.roomName}
        terminal={terminal}
        supportedPaymentTypes={supportedPaymentTypes}
        sending={sending}
        onCancel={() => setMethodState(null)}
        onSend={(type) => void onSend(type)}
      />
      <SmartPosPaymentDialog
        open={dialogOpen && !!active}
        order={summary}
        status={status}
        terminal={terminal}
        paymentType={paymentType}
        startedAt={active?.startedAt ?? null}
        isStarting={tracker.isStarting}
        isChecking={checking}
        isCancelling={tracker.isCancelling}
        isClosing={closing}
        connectionLost={tracker.connectionLost}
        lastUpdatedAt={lastUpdatedAt}
        printState={printState}
        onCheck={onCheck}
        onCancelRequest={onCancelRequest}
        onRetry={onRetry}
        onClose={() => void onClose()}
        onCloseInBackground={onCloseInBackground}
        onReprint={() => void onReprint()}
      />
      <SmartPosSendErrorDialog
        error={sendError?.content ?? null}
        orderId={sendError?.orderId ?? null}
        terminalLabel={terminal ? `${terminal.code} · ${terminal.name}` : "máy SmartPOS"}
        isResending={resending}
        isClosing={closing}
        onResend={() => void onResend()}
        onClose={() => void onSendErrorClose()}
      />
      <SmartPosReconcileDialog status={reconcileStatus} onClose={onReconcileClose} />
    </>
  );

  return {
    isAvailable,
    unavailableMessage,
    isSending: sending,
    /** Đang có giao dịch SmartPOS (màn chờ hoặc chạy nền): không bán đơn SmartPOS khác. */
    hasActiveOrder: !!active,
    hasOpenTransaction,
    backgroundOrderId,
    requestCheckout,
    reopen: () => active && setDialogOpen(true),
    dialogs
  };
}
