import { useRestoreCustomer } from "@renderer/hooks/customers/useCustomerMutations";
import { useCustomerRestoreCheck } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { DeletedCustomer } from "@shared/types";
import { Alert, Button, Input, Modal, Spin } from "antd";
import { useId, useState } from "react";
import { classifyCustomerError, EMPTY, REASON_MAX_LENGTH } from "../customer.utils";

interface CustomerRestoreModalProps {
  customer: Pick<DeletedCustomer, "customerId" | "fullName" | "cardCode" | "oldPhone" | "oldEmail">;
  onClose: () => void;
}

const EFFECTS = [
  "Tài khoản dùng lại được như trước khi xóa: cùng mã khách, mã thẻ, điểm và lịch sử.",
  "Email, số điện thoại, tên đăng nhập được trả lại; khách đăng nhập lại bằng mật khẩu cũ.",
  "Hồ sơ trên CRM được khôi phục theo."
];

/** Khôi phục khách đã xóa. Mở ra là kiểm tra trùng thông tin: còn trùng thì chỉ hiện lý do, không cho khôi phục. */
const CustomerRestoreModal = ({ customer, onClose }: CustomerRestoreModalProps) => {
  const { message } = useAntdApp();
  const check = useCustomerRestoreCheck(customer.customerId);
  const restore = useRestoreCustomer();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const canRestore = !!check.data?.canRestore;
  const name = customer.fullName ?? `#${customer.customerId}`;

  const submit = async () => {
    if (!check.data) return;
    setError(null);
    try {
      await restore.mutateAsync({
        id: customer.customerId,
        deletionId: check.data.deletionId,
        reason: reason.trim()
      });
      message.success(`Đã khôi phục khách hàng ${name}`);
      onClose();
    } catch (submitError) {
      const classified = classifyCustomerError(submitError, "Không khôi phục được khách hàng");
      if (classified.kind === "restoreConflict") {
        // Vừa có người đăng ký trùng: đọc lại để hiện đúng thông tin trùng
        void check.refetch();
        return;
      }
      if (["restoreUnavailable", "notFound"].includes(classified.kind)) {
        message.warning(classified.message);
        onClose();
        return;
      }
      setError(classified.message);
    }
  };

  const checkError = check.isError
    ? classifyCustomerError(check.error, "Chưa kiểm tra được khách hàng")
    : null;

  const footer = canRestore
    ? [
        <Button key="cancel" onClick={onClose} disabled={restore.isPending}>
          Hủy
        </Button>,
        <Button
          key="restore"
          type="primary"
          loading={restore.isPending}
          disabled={!reason.trim()}
          onClick={() => void submit()}
        >
          Khôi phục
        </Button>
      ]
    : [
        ...(check.data || checkError
          ? [
              <Button key="recheck" onClick={() => void check.refetch()} loading={check.isFetching}>
                Kiểm tra lại
              </Button>
            ]
          : []),
        <Button key="close" type="primary" onClick={onClose}>
          Đóng
        </Button>
      ];

  return (
    <Modal
      open
      title="Khôi phục khách hàng"
      width={520}
      onCancel={onClose}
      footer={footer}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <div className="flex flex-col gap-3">
        <div>
          <b>{name}</b>
          {customer.cardCode && ` · ${customer.cardCode}`}
          <div className="text-slate-500 dark:text-slate-400">
            {[customer.oldPhone, customer.oldEmail].filter(Boolean).join(" · ") || EMPTY}
          </div>
        </div>

        {check.isFetching && !check.data && (
          <div className="flex items-center gap-2 py-2 text-slate-500">
            <Spin size="small" /> Đang kiểm tra số điện thoại, email, CCCD và mã thẻ…
          </div>
        )}
        {checkError && <Alert type="error" showIcon title={checkError.message} />}
        {error && <Alert type="error" showIcon title={error} />}

        {check.data && !canRestore && (
          <Alert
            type="error"
            showIcon
            title="Chưa khôi phục được khách hàng này"
            description={
              <ul className="m-0 list-disc pl-5" data-testid="customer-restore-conflicts">
                {check.data.conflicts.map((conflict) => (
                  <li key={`${conflict.field}-${conflict.customerId}`}>{conflict.message}</li>
                ))}
              </ul>
            }
          />
        )}

        {canRestore && (
          <>
            <Alert
              type="info"
              showIcon
              title="Khi khôi phục"
              description={
                <ul className="m-0 list-disc pl-5">
                  {EFFECTS.map((effect) => (
                    <li key={effect}>{effect}</li>
                  ))}
                </ul>
              }
            />
            <div className="flex flex-col gap-1">
              <label htmlFor={reasonId}>
                Lý do khôi phục <span className="text-red-500">*</span>
              </label>
              <Input.TextArea
                id={reasonId}
                placeholder="Ví dụ: Khách yêu cầu dùng lại tài khoản cũ"
                autoFocus
                rows={2}
                maxLength={REASON_MAX_LENGTH}
                value={reason}
                onChange={(event) => setReason(event.target.value)}
              />
            </div>
          </>
        )}
      </div>
    </Modal>
  );
};

export default CustomerRestoreModal;
