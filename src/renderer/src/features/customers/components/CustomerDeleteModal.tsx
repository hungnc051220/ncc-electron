import { useDeleteCustomer } from "@renderer/hooks/customers/useCustomerMutations";
import { useCustomerDeleteCheck } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { MemberCustomerListItem } from "@shared/types";
import { Alert, Button, Input, Modal, Spin } from "antd";
import { useId, useState } from "react";
import { classifyCustomerError, EMPTY, REASON_MAX_LENGTH, standardPhone } from "../customer.utils";

interface CustomerDeleteModalProps {
  customer: Pick<
    MemberCustomerListItem,
    "id" | "fullName" | "cardCode" | "phone" | "email" | "tierName"
  >;
  onClose: () => void;
  /** Gọi sau khi xóa xong, trước `onClose`: màn chi tiết dùng để quay về danh sách. */
  onDeleted?: () => void;
}

const EFFECTS = [
  "Khách bị đăng xuất khỏi Website, App và không đăng nhập, mua vé bằng tài khoản này được nữa.",
  "Email, số điện thoại và tên đăng nhập được giải phóng để khách có thể đăng ký tài khoản mới.",
  "Mã thẻ, lịch sử đơn hàng và giao dịch vẫn được giữ. Hồ sơ trên CRM được xóa theo."
];

/**
 * Xóa mềm một khách hàng. Mở ra là kiểm tra ngay: còn đơn đang xử lý, hoàn tiền, vé chưa chiếu, điểm, voucher hay quyền
 * lợi thì hiện thành cảnh báo, không chặn (NCC chốt 22/12/2026); cảnh báo lúc xóa được lưu vào lịch sử. Lý do xóa bắt
 * buộc và chỉ lưu nội bộ.
 */
const CustomerDeleteModal = ({ customer, onClose, onDeleted }: CustomerDeleteModalProps) => {
  const { message } = useAntdApp();
  const check = useCustomerDeleteCheck(customer.id);
  const remove = useDeleteCustomer();
  const reasonId = useId();
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const warnings = check.data?.warnings ?? [];

  const submit = async () => {
    if (!check.data) return;
    setError(null);
    try {
      await remove.mutateAsync({
        id: customer.id,
        reason: reason.trim(),
        revision: check.data.revision
      });
      message.success(`Đã xóa khách hàng ${customer.fullName}`);
      onDeleted?.();
      onClose();
    } catch (submitError) {
      const classified = classifyCustomerError(submitError, "Không xóa được khách hàng");
      if (["changed", "notApplicable", "notFound"].includes(classified.kind)) {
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

  const footer = [
    ...(checkError
      ? [
          <Button key="recheck" onClick={() => void check.refetch()} loading={check.isFetching}>
            Kiểm tra lại
          </Button>
        ]
      : []),
    <Button key="cancel" onClick={onClose} disabled={remove.isPending}>
      Hủy
    </Button>,
    <Button
      key="delete"
      type="primary"
      danger
      loading={remove.isPending}
      // Cần kết quả kiểm tra: mang `revision` để chắc đúng hồ sơ đang xem
      disabled={!check.data || !reason.trim()}
      onClick={() => void submit()}
    >
      Xóa khách hàng
    </Button>
  ];

  return (
    <Modal
      open
      title="Xóa khách hàng"
      width={520}
      onCancel={onClose}
      footer={footer}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <div className="flex flex-col gap-3">
        <div>
          <b>{customer.fullName}</b>
          {customer.cardCode && ` · ${customer.cardCode}`}
          {customer.tierName && ` · ${customer.tierName}`}
          <div className="text-slate-500 dark:text-slate-400">
            {[standardPhone(customer.phone), customer.email].filter(Boolean).join(" · ") || EMPTY}
          </div>
        </div>

        {check.isFetching && !check.data && (
          <div className="flex items-center gap-2 py-2 text-slate-500">
            <Spin size="small" /> Đang kiểm tra đơn hàng, điểm, voucher và quyền lợi của khách…
          </div>
        )}
        {checkError && <Alert type="error" showIcon title={checkError.message} />}
        {error && <Alert type="error" showIcon title={error} />}

        {warnings.length > 0 && (
          <Alert
            type="warning"
            showIcon
            title="Lưu ý trước khi xóa"
            description={
              <ul className="m-0 list-disc pl-5" data-testid="customer-delete-warnings">
                {warnings.map((warning) => (
                  <li key={warning.code}>{warning.message}</li>
                ))}
              </ul>
            }
          />
        )}

        {check.data && (
          <>
            <Alert
              type="info"
              showIcon
              title="Khi xóa khách hàng"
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
                Lý do xóa <span className="text-red-500">*</span>
              </label>
              <Input.TextArea
                id={reasonId}
                placeholder="Ví dụ: Khách yêu cầu xóa tài khoản"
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

export default CustomerDeleteModal;
