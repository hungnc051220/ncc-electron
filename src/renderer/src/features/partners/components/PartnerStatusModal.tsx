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
    "Đại lý gọi được Partner API (xem suất chiếu, giữ ghế, tạo và xác nhận đơn) bằng API Key còn hiệu lực của môi trường máy chủ này.",
    "Khi còn “Chờ tích hợp”, máy chủ từ chối mọi request của đại lý."
  ],
  suspend: [
    "Tạm dừng bán vé mới là dừng có kiểm soát: đại lý KHÔNG tạo được đơn mới.",
    "Đơn đang giữ ghế vẫn xác nhận / huỷ được, tra cứu vẫn hoạt động (tránh treo tiền của khách). API Key giữ nguyên; có thể tiếp tục bán vé mới bất cứ lúc nào."
  ],
  resume: [
    "Đại lý tạo được đơn mới trở lại bằng API Key còn hiệu lực.",
    "Nếu kết nối đang bị khoá, đại lý vẫn bị từ chối cho tới khi mở khoá kết nối."
  ]
};

const CHANGE_TITLE: Record<PartnerStatusChange["kind"], (name: string) => string> = {
  activate: (name) => `Kích hoạt đại lý ${name}?`,
  suspend: (name) => `Tạm dừng bán vé mới của đại lý ${name}?`,
  resume: (name) => `Tiếp tục bán vé mới cho đại lý ${name}?`
};

/**
 * Đổi trạng thái (quyền "Duyệt"): Kích hoạt, Tạm dừng / Tiếp tục bán vé mới. Tạm dừng bắt buộc nhập lý do (lưu cùng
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
      const classified = classifyPartnerError(saveError, "Không đổi được trạng thái đại lý");
      if (classified.field === "reason") {
        form.setFields([{ name: "reason", errors: [classified.message] }]);
        return;
      }
      setError(classified);
    }
  };

  return (
    <Modal
      open
      title={CHANGE_TITLE[change.kind](partner.name)}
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
          title="Cần chặn ngay mọi request (nghi lộ Secret Key)?"
          description="Dùng “Khoá kết nối”: mọi server từ chối request Partner API của đại lý chậm nhất sau 60 giây (thường ngay lập tức)."
        />
      )}
      {change.kind === "activate" && partner.activeCredentialCount === 0 && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          title="Đại lý chưa có API Key còn hiệu lực: sau khi kích hoạt vẫn cần cấp API Key ở tab Bảo mật kết nối."
        />
      )}
      {change.target === "ACTIVE" && partner.ipWhitelistEnabled && !partner.allowedIps.length && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          title="IP Whitelist đang trống: mọi request của đại lý bị từ chối cho tới khi nhập IP ở tab Bảo mật kết nối."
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
