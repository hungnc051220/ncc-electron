import {
  useLockPartnerConnection,
  useUnlockPartnerConnection
} from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner } from "@shared/types";
import { Alert, Form, Input, Modal } from "antd";
import { useState } from "react";
import {
  classifyPartnerError,
  isStalePartnerError,
  PARTNER_REASON_MAX_LENGTH,
  partnerLockImpactText,
  type PartnerError
} from "../partner.utils";
import TypedCodeField from "./TypedCodeField";

interface LockModalProps {
  /** Bản đang xem: `pendingOrderCount` được làm mới khi mở hộp thoại. */
  partner: Partner;
  onClose: () => void;
}

type LockFields = { reason?: string; confirmCode?: string };

const StaleAwareError = ({ error }: { error: PartnerError | null }) =>
  error ? (
    <Alert
      className="mb-3"
      type={isStalePartnerError(error) ? "warning" : "error"}
      showIcon
      title={error.message}
      description={
        isStalePartnerError(error)
          ? "Thông tin đại lý đã được tải lại. Đóng hộp thoại và kiểm tra trạng thái mới trước khi thao tác lại."
          : undefined
      }
    />
  ) : null;

/**
 * Khoá kết nối (quyền `partner_credentials.update`): mọi request Partner API của đại lý bị từ chối trên mọi máy chủ.
 * Không huỷ đơn / vé / thanh toán; đơn đang giữ ghế hết hạn theo thời gian giữ ghế. Bắt buộc lý do + gõ mã đại lý.
 */
export const LockConnectionModal = ({ partner, onClose }: LockModalProps) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<LockFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  const lock = useLockPartnerConnection();
  // Phiên bản lúc mở hộp thoại: dữ liệu làm mới ngầm không được "nuốt" thay đổi của người khác.
  const [version] = useState(partner.version);

  const submit = async ({ reason }: LockFields) => {
    setError(null);
    try {
      await lock.mutateAsync({ id: partner.id, dto: { version, reason: reason?.trim() ?? "" } });
      message.success(`Đã khoá kết nối của đại lý ${partner.name}`);
      onClose();
    } catch (lockError) {
      setError(classifyPartnerError(lockError, "Không khoá được kết nối"));
    }
  };

  return (
    <Modal
      open
      title={`Khoá kết nối đại lý ${partner.name}?`}
      width={600}
      onCancel={lock.isPending ? undefined : onClose}
      closable={!lock.isPending}
      mask={{ closable: false }}
      destroyOnHidden
      okText="Khoá kết nối"
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{
        danger: true,
        loading: lock.isPending,
        disabled: !!error && isStalePartnerError(error)
      }}
      cancelButtonProps={{ disabled: lock.isPending }}
    >
      <Alert
        className="mb-3"
        type="error"
        showIcon
        title="Khoá kết nối"
        description={partnerLockImpactText(partner.pendingOrderCount)}
      />
      <StaleAwareError error={error} />
      <Form<LockFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={lock.isPending}
      >
        <Form.Item<LockFields>
          name="reason"
          label="Lý do khoá"
          rules={[
            { required: true, whitespace: true, message: "Vui lòng nhập lý do khoá" },
            { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
          ]}
        >
          <Input.TextArea
            rows={2}
            maxLength={PARTNER_REASON_MAX_LENGTH}
            showCount
            placeholder="VD: Nghi lộ Secret Key"
          />
        </Form.Item>
        <TypedCodeField code={partner.code} />
      </Form>
    </Modal>
  );
};

/** Mở khoá kết nối: đại lý gọi lại được Partner API (trạng thái bán vé, IP Whitelist, API Key vẫn áp dụng). */
export const UnlockConnectionModal = ({ partner, onClose }: LockModalProps) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<LockFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  const unlock = useUnlockPartnerConnection();
  const [version] = useState(partner.version);

  const submit = async ({ reason }: LockFields) => {
    setError(null);
    try {
      await unlock.mutateAsync({
        id: partner.id,
        dto: { version, reason: reason?.trim() || null }
      });
      message.success(`Đã mở khoá kết nối của đại lý ${partner.name}`);
      onClose();
    } catch (unlockError) {
      setError(classifyPartnerError(unlockError, "Không mở khoá được kết nối"));
    }
  };

  return (
    <Modal
      open
      title={`Mở khoá kết nối đại lý ${partner.name}?`}
      width={560}
      onCancel={unlock.isPending ? undefined : onClose}
      closable={!unlock.isPending}
      mask={{ closable: false }}
      destroyOnHidden
      okText="Mở khoá kết nối"
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{
        loading: unlock.isPending,
        disabled: !!error && isStalePartnerError(error)
      }}
      cancelButtonProps={{ disabled: unlock.isPending }}
    >
      <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
        <li>
          Đại lý gọi lại được Partner API bằng API Key còn hiệu lực; trạng thái bán vé, IP Whitelist
          và giới hạn request vẫn áp dụng.
        </li>
        <li>
          Nếu khoá vì nghi lộ Secret Key: thu hồi API Key cũ và cấp API Key mới (tab Bảo mật kết
          nối) trước khi mở khoá.
        </li>
      </ul>
      {partner.connectionLockReason && (
        <p className="mb-3 text-sm">
          Lý do khoá: <span className="whitespace-pre-wrap">{partner.connectionLockReason}</span>
        </p>
      )}
      <StaleAwareError error={error} />
      <Form<LockFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={unlock.isPending}
      >
        <Form.Item<LockFields>
          name="reason"
          label="Lý do mở khoá (không bắt buộc)"
          className="mb-0"
          rules={[
            { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
          ]}
        >
          <Input.TextArea
            rows={2}
            maxLength={PARTNER_REASON_MAX_LENGTH}
            showCount
            placeholder="VD: Đã cấp API Key mới"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};
