import { useLockCustomer, useUnlockCustomer } from "@renderer/hooks/customers/useCustomerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { MemberCustomer } from "@shared/types";
import { Alert, Input, Modal } from "antd";
import { useId, useState } from "react";
import { classifyCustomerError, REASON_MAX_LENGTH } from "../customer.utils";

interface AccountLockModalProps {
  customer: MemberCustomer;
  onClose: () => void;
}

const LOCK = {
  title: "Khóa tài khoản",
  effect:
    "Khách bị đăng xuất khỏi Website, App và không mua vé, dùng voucher, điểm hay thẻ thành viên được cho tới khi mở khóa. Đơn đã mua vẫn in, đổi, hoàn được tại quầy. Mã thẻ, hạng, điểm và lịch sử giữ nguyên.",
  done: "Đã khóa tài khoản",
  failed: "Không khóa được tài khoản"
};
const UNLOCK = {
  title: "Mở khóa tài khoản",
  effect: "Khách đăng nhập và dùng tài khoản lại như trước. Mã thẻ, hạng, điểm không đổi.",
  done: "Đã mở khóa tài khoản",
  failed: "Không mở khóa được tài khoản"
};

/** Khóa hoặc mở khóa, tùy tình trạng hiện tại. Lý do bắt buộc và chỉ lưu nội bộ. */
const AccountLockModal = ({ customer, onClose }: AccountLockModalProps) => {
  const { message } = useAntdApp();
  const lock = useLockCustomer();
  const unlock = useUnlockCustomer();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  // Giữ nguyên thao tác đang làm: danh sách tự làm mới không được đổi nút "Khóa" thành "Mở khóa" dưới tay nhân viên
  const [isLocking] = useState(!customer.locked);
  const text = isLocking ? LOCK : UNLOCK;
  const isPending = lock.isPending || unlock.isPending;

  const submit = async () => {
    setError(null);
    try {
      await (isLocking ? lock : unlock).mutateAsync({ id: customer.id, reason: reason.trim() });
      message.success(`${text.done} ${customer.fullName}`);
      onClose();
    } catch (submitError) {
      const classified = classifyCustomerError(submitError, text.failed);
      if (classified.kind === "lockChanged" || classified.kind === "notFound") {
        message.warning(classified.message);
        onClose();
        return;
      }
      setError(classified.message);
    }
  };

  return (
    <Modal
      open
      title={text.title}
      width={480}
      onCancel={onClose}
      onOk={() => void submit()}
      okText={text.title}
      cancelText="Hủy"
      okButtonProps={{ danger: isLocking, disabled: !reason.trim() }}
      cancelButtonProps={{ disabled: isPending }}
      confirmLoading={isPending}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <div className="flex flex-col gap-3">
        {error && <Alert type="error" showIcon title={error} />}
        <div>
          <b>{customer.fullName}</b>
          {customer.cardCode && ` · ${customer.cardCode}`}
        </div>
        <div className="text-slate-600 dark:text-slate-300">{text.effect}</div>
        <div className="flex flex-col gap-1">
          <label htmlFor={reasonId}>
            Lý do <span className="text-red-500">*</span>
          </label>
          <Input.TextArea
            id={reasonId}
            autoFocus
            rows={3}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
};

export default AccountLockModal;
