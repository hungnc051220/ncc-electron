import { ordersApi } from "@renderer/api/orders.api";
import OrderDetailDialog from "@renderer/features/orderHistory/components/OrderDetailDialog";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { formatMoney, resolveOrderPaymentStatus } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import { useAuthStore } from "@renderer/store/auth.store";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import { PaymentStatus, type VnpaySposOrderPaymentStatus } from "@shared/types";
import { Button } from "antd";
import { Printer } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  addSmartPosPrintPending,
  getDefaultSmartPosStorage,
  readSmartPosPrintPending,
  removeSmartPosPrintPending
} from "./smartPosPaymentStorage";
import { SMART_POS_PAYMENT_TYPE_LABEL } from "./smartPosUi";
import { useSmartPosPaymentNotifications } from "./useSmartPosPaymentNotifications";
import { useSmartPosPosConfig } from "./useSmartPosPosConfig";
import { useSmartPosTicketPrint } from "./useSmartPosTicketPrint";

const paidKey = (orderId: number) => `vnpay-spos-paid-${orderId}`;
const reconcileKey = (orderId: number) => `vnpay-spos-reconcile-${orderId}`;
const printPendingKey = (orderId: number) => `vnpay-spos-print-pending-${orderId}`;

/**
 * Thông báo SmartPOS toàn ứng dụng (gắn một lần ở layout), dùng `notification` của antd qua
 * `useAntdApp()`: đơn của quầy đã thanh toán / cần đối soát khi thu ngân KHÔNG ở màn chờ của đơn đó, và
 * vé đã thanh toán nhưng chưa in xong (máy in lỗi, tắt Electron giữa chừng). Chỉ hiển thị thông báo,
 * không động tới ghế đang chọn ở màn bán vé; "Xem đơn" mở chi tiết đơn ngay tại chỗ.
 */
const SmartPosPaymentNotifications = () => {
  const { notification } = useAntdApp();
  const isAuth = useAuthStore((state) => state.isAuth);
  const posShortName = useSettingPosStore((state) => state.posShortName);
  const { can } = usePermission();
  const canPrint = can("showtimes", "print");
  const config = useSmartPosPosConfig(isAuth ? posShortName : null);
  const printOrder = useSmartPosTicketPrint();
  const [viewOrderId, setViewOrderId] = useState<number | null>(null);
  const recoveredRef = useRef(false);

  const printFromNotice = useCallback(
    async (orderId: number, key: string) => {
      const printed = await printOrder(orderId);
      if (printed) notification.destroy(key);
    },
    [notification, printOrder]
  );

  const onPaid = useCallback(
    (status: VnpaySposOrderPaymentStatus) => {
      const orderId = Number(status.orderId);
      const key = paidKey(orderId);
      // Chưa in: ghi lại để vẫn in được sau khi khởi động lại (chống trùng không chặn việc in).
      addSmartPosPrintPending(getDefaultSmartPosStorage(), orderId);
      const terminal = status.request?.terminalCode ?? status.bill?.terminalCode;
      const type = status.bill?.paymentType;
      notification.success({
        key,
        duration: 0,
        title: "Thanh toán thành công",
        description: (
          <>
            Đơn #{orderId} đã thanh toán qua VNPay SmartPOS
            {terminal
              ? ` (${terminal}${type ? ` · ${SMART_POS_PAYMENT_TYPE_LABEL[type]}` : ""})`
              : ""}
            {status.bill ? ` — ${formatMoney(status.bill.amount)}` : ""}.
          </>
        ),
        actions: (
          <span className="flex gap-2">
            <Button size="small" onClick={() => setViewOrderId(orderId)}>
              Xem đơn
            </Button>
            {canPrint && (
              <Button
                size="small"
                type="primary"
                icon={<Printer size={14} />}
                onClick={() => void printFromNotice(orderId, key)}
              >
                In vé
              </Button>
            )}
          </span>
        )
      });
    },
    [canPrint, notification, printFromNotice]
  );

  const onReconcileRequired = useCallback(
    (status: VnpaySposOrderPaymentStatus) => {
      const orderId = Number(status.orderId);
      const key = reconcileKey(orderId);
      notification.warning({
        key,
        duration: 0,
        title: "Cần đối soát — không in vé",
        description: (
          <>
            Đơn #{orderId}: VNPay báo nhận
            {status.bill ? ` ${formatMoney(status.bill.amount)}` : " tiền"}
            {status.bill?.terminalCode ? ` qua ${status.bill.terminalCode}` : ""} nhưng đơn không
            hoàn tất được. Báo quản lý để đối soát hoặc hoàn tiền.
          </>
        ),
        actions: (
          <Button
            size="small"
            type="primary"
            onClick={() => {
              notification.destroy(key);
              setViewOrderId(orderId);
            }}
          >
            Xem chi tiết
          </Button>
        )
      });
    },
    [notification]
  );

  useSmartPosPaymentNotifications({
    enabled: isAuth && config.isAvailable,
    onPaid,
    onReconcileRequired
  });

  // Vé đã thanh toán nhưng chưa in xong ở lần chạy trước: đối chiếu `printedOnUtc` của đơn, nhắc in.
  useEffect(() => {
    if (!isAuth || recoveredRef.current) return;
    recoveredRef.current = true;
    const storage = getDefaultSmartPosStorage();
    readSmartPosPrintPending(storage).forEach((orderId) => {
      void ordersApi
        .getDetail(orderId)
        .then((detail) => {
          const paid = resolveOrderPaymentStatus(detail.order) === PaymentStatus.PAID;
          if (!paid || detail.order.printedOnUtc) {
            removeSmartPosPrintPending(storage, orderId);
            return;
          }
          const key = printPendingKey(orderId);
          notification.warning({
            key,
            duration: 0,
            title: "Vé SmartPOS chưa được in",
            description: `Đơn #${orderId} đã thanh toán qua VNPay SmartPOS nhưng chưa in xong vé. Kiểm tra máy in rồi in lại.`,
            actions: (
              <span className="flex gap-2">
                <Button size="small" onClick={() => setViewOrderId(orderId)}>
                  Xem đơn
                </Button>
                {canPrint && (
                  <Button
                    size="small"
                    type="primary"
                    icon={<Printer size={14} />}
                    onClick={() => void printFromNotice(orderId, key)}
                  >
                    In vé
                  </Button>
                )}
              </span>
            )
          });
        })
        .catch(() => {
          // Mất mạng: giữ lại, lần mở sau kiểm tra tiếp.
        });
    });
  }, [canPrint, isAuth, notification, printFromNotice]);

  return viewOrderId ? (
    <OrderDetailDialog
      open
      onOpenChange={(open) => {
        if (!open) setViewOrderId(null);
      }}
      selectedOrderId={viewOrderId}
      selectedItem={null}
    />
  ) : null;
};

export default SmartPosPaymentNotifications;
