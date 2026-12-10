import { useChangePartnerStatus } from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner } from "@shared/types";
import { Alert, Form, Input, Modal } from "antd";
import { useState } from "react";
import {
  classifyPartnerError,
  isStalePartnerError,
  PARTNER_REASON_MAX_LENGTH,
  PARTNER_STATUS_LABEL,
  type PartnerError,
  type PartnerStatusChange
} from "../partner.utils";
import { PartnerStatusTag } from "./PartnerTags";
import TypedCodeField from "./TypedCodeField";

interface PartnerStatusModalProps {
  partner: Partner;
  change: PartnerStatusChange;
  onClose: () => void;
}

type FieldType = { reason?: string; confirmCode?: string };

/** Ý nghĩa từng thao tác, đúng hành vi backend (Partner API V2). */
const CHANGE_EXPLANATION: Record<PartnerStatusChange["kind"], string[]> = {
  activate: [
    "Đại lý lấy được access token và gọi Partner API (xem suất chiếu, giữ ghế, tạo và xác nhận đơn) bằng thông tin kết nối còn hiệu lực của môi trường máy chủ này.",
    "Khi còn “Chờ tích hợp”, máy chủ từ chối cấp token cho đại lý."
  ],
  suspend: [
    "Tạm dừng là dừng có kiểm soát: đại lý KHÔNG tạo được đơn mới.",
    "Đơn đã tạo vẫn xác nhận thanh toán, hủy và tra cứu được (tránh treo tiền của khách). Thông tin kết nối giữ nguyên; có thể cho hoạt động lại bất cứ lúc nào."
  ],
  resume: [
    "Đại lý tạo được đơn mới trở lại bằng thông tin kết nối còn hiệu lực.",
    "Thông tin kết nối đã thu hồi không dùng lại được: nếu đã dừng khẩn cấp, cần cấp thông tin kết nối mới."
  ]
};

/**
 * Đổi trạng thái (quyền "Duyệt"): Kích hoạt, Tạm dừng, Cho hoạt động lại. Tạm dừng bắt buộc nhập lý do (lưu cùng
 * trạng thái và trong lịch sử hoạt động). Gửi `version` đang xem để không ghi đè thay đổi của người khác.
 */
const PartnerStatusModal = ({ partner, change, onClose }: PartnerStatusModalProps) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<FieldType>();
  const [error, setError] = useState<PartnerError | null>(null);
  const changeStatus = useChangePartnerStatus();
  // Phiên bản người dùng đang xem lúc mở hộp thoại: dữ liệu làm mới ngầm không được "nuốt" thay đổi của người khác.
  const [version] = useState(partner.version);
  const isSuspend = change.kind === "suspend";

  const submit = async ({ reason }: FieldType) => {
    setError(null);
    try {
      await changeStatus.mutateAsync({
        id: partner.id,
        dto: { version, status: change.target, reason: reason?.trim() || null }
      });
      message.success(
        `Đã chuyển đại lý ${partner.name} sang “${PARTNER_STATUS_LABEL[change.target]}”`
      );
      onClose();
    } catch (saveError) {
      setError(classifyPartnerError(saveError, `Không ${change.label.toLowerCase()} được đại lý`));
    }
  };

  return (
    <Modal
      open
      title={`${change.label} đại lý ${partner.name}?`}
      width={560}
      onCancel={onClose}
      mask={{ closable: false }}
      destroyOnHidden
      okText={change.label}
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{
        danger: isSuspend,
        loading: changeStatus.isPending,
        disabled: !!error && isStalePartnerError(error)
      }}
      cancelButtonProps={{ disabled: changeStatus.isPending }}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span>Trạng thái:</span>
        <PartnerStatusTag status={partner.status} />
        <span aria-hidden>→</span>
        <PartnerStatusTag status={change.target} />
      </div>
      <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
        {CHANGE_EXPLANATION[change.kind].map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ul>
      {isSuspend && (
        <Alert
          className="mb-3"
          type="info"
          showIcon
          title="Cần chặn ngay mọi truy cập (nghi lộ client secret)?"
          description="Dùng “Dừng khẩn cấp” ở tab Kết nối API: thu hồi toàn bộ thông tin kết nối, mọi yêu cầu của đại lý (kể cả xác nhận đơn) bị từ chối ngay."
        />
      )}
      {change.kind === "activate" && partner.activeCredentialCount === 0 && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          title="Đại lý chưa có thông tin kết nối còn hiệu lực: sau khi kích hoạt vẫn cần cấp thông tin kết nối ở tab Kết nối API."
        />
      )}
      {error && (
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
      )}
      <Form<FieldType>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={changeStatus.isPending}
      >
        <Form.Item<FieldType>
          name="reason"
          label={isSuspend ? "Lý do tạm dừng" : "Lý do / ghi chú (không bắt buộc)"}
          className={isSuspend ? undefined : "mb-0"}
          rules={[
            ...(change.reasonRequired
              ? [{ required: true, whitespace: true, message: "Vui lòng nhập lý do" }]
              : []),
            { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={PARTNER_REASON_MAX_LENGTH}
            showCount
            placeholder={
              isSuspend
                ? "VD: Đối soát lệch, tạm dừng bán chờ xử lý"
                : "VD: Đã kiểm thử xong trên Sandbox"
            }
          />
        </Form.Item>
        {/* Tạm dừng ảnh hưởng ngay tới bán vé của đại lý: xác nhận hai bước. */}
        {isSuspend && <TypedCodeField code={partner.code} />}
      </Form>
    </Modal>
  );
};

export default PartnerStatusModal;
