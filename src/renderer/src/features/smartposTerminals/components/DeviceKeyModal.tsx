import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { VnpaySposTerminal } from "@shared/types";
import { Alert, Button, Input, Modal, Typography } from "antd";
import { Copy, KeyRound } from "lucide-react";
import { useState } from "react";
import {
  getSmartPosAdminErrorMessage,
  isDeviceKeyOutcomeUnknown
} from "../smartPosTerminals.utils";

const { Paragraph, Text } = Typography;

/** Clipboard được xóa sau 60 giây nếu vẫn còn chứa khóa (D-4). */
export const CLIPBOARD_CLEAR_MS = 60_000;

const scheduleClipboardClear = (deviceKey: string) => {
  window.setTimeout(() => {
    void navigator.clipboard
      .readText()
      .then((text) => (text === deviceKey ? navigator.clipboard.writeText("") : undefined))
      .catch(() => undefined);
  }, CLIPBOARD_CLEAR_MS);
};

interface DeviceKeyModalProps {
  terminal: Pick<VnpaySposTerminal, "terminalCode" | "terminalName" | "deviceKeyIssuedAt">;
  onClose: () => void;
  /** Sau mỗi lần gọi cấp khóa (thành công hay không rõ kết quả): tải lại danh sách. */
  onIssued: () => void;
}

/**
 * Cấp / cấp lại khóa thiết bị SmartPOS. Khóa chỉ nằm trong state của cửa sổ này (không store, không log) và mất khi
 * đóng. Cấp lại phải gõ đúng mã máy (D-3). Khi khóa đang hiện, chỉ đóng bằng nút xác nhận.
 */
const DeviceKeyModal = ({ terminal, onClose, onIssued }: DeviceKeyModalProps) => {
  const { message } = useAntdApp();
  const [deviceKey, setDeviceKey] = useState<string | null>(null);
  const [typedCode, setTypedCode] = useState("");
  const [issuing, setIssuing] = useState(false);
  const isReissue = !!terminal.deviceKeyIssuedAt;
  const canIssue = !isReissue || typedCode.trim() === terminal.terminalCode;

  const issue = async () => {
    setIssuing(true);
    try {
      const result = await vnpaySposApi.issueDeviceKey(terminal.terminalCode);
      setDeviceKey(result.deviceKey);
    } catch (error) {
      message.error(
        isDeviceKeyOutcomeUnknown(error)
          ? "Không rõ khóa mới đã được cấp hay chưa. Tải lại danh sách và xem thời điểm cấp khóa trước khi thử lại."
          : getSmartPosAdminErrorMessage(error, "Cấp khóa thiết bị thất bại")
      );
      onClose();
    } finally {
      setIssuing(false);
      onIssued();
    }
  };

  const copy = async () => {
    if (!deviceKey) return;
    try {
      await navigator.clipboard.writeText(deviceKey);
      scheduleClipboardClear(deviceKey);
      message.success("Đã sao chép khóa. Clipboard sẽ tự xóa sau 60 giây.");
    } catch {
      message.error("Không sao chép được, hãy chép tay.");
    }
  };

  const close = () => {
    setDeviceKey(null);
    onClose();
  };

  if (deviceKey) {
    return (
      <Modal
        open
        title={`Khóa thiết bị SmartPOS: ${terminal.terminalCode}`}
        closable={false}
        maskClosable={false}
        keyboard={false}
        footer={
          <Button type="primary" onClick={close}>
            Tôi đã lưu khóa — Đóng
          </Button>
        }
      >
        <Alert
          type="warning"
          showIcon
          title="Khóa chỉ hiển thị MỘT LẦN. Đóng cửa sổ là không xem lại được."
        />
        <div className="my-4 flex items-center gap-2">
          <Input readOnly value={deviceKey} className="font-mono" aria-label="Khóa thiết bị" />
          <Button icon={<Copy size={16} />} onClick={() => void copy()}>
            Sao chép
          </Button>
        </div>
        <Paragraph className="mb-0!">
          Nhập khóa này cùng mã <Text code>{terminal.terminalCode}</Text> vào app trên máy SmartPOS.
          Giao khóa qua kênh riêng, không gửi nhóm chat.
        </Paragraph>
      </Modal>
    );
  }

  return (
    <Modal
      open
      title={isReissue ? "Cấp lại khóa thiết bị" : "Cấp khóa thiết bị"}
      okText={isReissue ? "Cấp lại khóa" : "Cấp khóa"}
      okButtonProps={{
        danger: isReissue,
        disabled: !canIssue,
        loading: issuing,
        icon: <KeyRound size={16} />
      }}
      cancelButtonProps={{ disabled: issuing }}
      closable={!issuing}
      keyboard={!issuing}
      maskClosable={false}
      onOk={() => void issue()}
      onCancel={() => {
        if (!issuing) onClose();
      }}
    >
      <Paragraph>
        Máy <Text code>{terminal.terminalCode}</Text> · {terminal.terminalName}
      </Paragraph>
      {isReissue ? (
        <>
          <Alert
            type="error"
            showIcon
            title="Khóa cũ mất hiệu lực ngay"
            description="Máy đang chạy sẽ bị ngắt kết nối và phải nhập khóa mới mới hoạt động lại."
          />
          <Paragraph className="mt-4 mb-2">Gõ lại mã máy để xác nhận:</Paragraph>
          <Input
            aria-label="Xác nhận mã máy"
            placeholder={terminal.terminalCode}
            value={typedCode}
            onChange={(event) => setTypedCode(event.target.value)}
            autoComplete="off"
          />
        </>
      ) : (
        <Paragraph className="mb-0!">Khóa mới sẽ hiện một lần duy nhất sau khi cấp.</Paragraph>
      )}
    </Modal>
  );
};

export default DeviceKeyModal;
