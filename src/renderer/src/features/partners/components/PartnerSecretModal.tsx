import type { IssuedPartnerCredential } from "@shared/types";
import { Alert, Button, Checkbox, Modal, Typography } from "antd";
import { Eye, EyeOff } from "lucide-react";
import { useEffect, useState } from "react";
import { formatPartnerDateTime } from "../partner.utils";
import { PartnerEnvironmentTag } from "./PartnerTags";
import CopyButton from "./CopyButton";

const { Text } = Typography;

/** Ô Secret Key tự che lại sau thời gian này kể từ lần bấm "Hiện". */
export const SECRET_AUTO_MASK_MS = 30_000;

const MASKED_SECRET = "•".repeat(24);

interface PartnerSecretModalProps {
  /** Kết quả cấp/thay: chỉ sống trong state của tab cho tới khi đóng modal. */
  issued: IssuedPartnerCredential;
  partnerName: string;
  baseUrl: string | null;
  /** Tab xóa `issued` khỏi state (Secret Key không còn trong bộ nhớ của component). */
  onClose: () => void;
}

/**
 * Hiển thị API Key + Secret Key MỘT LẦN ngay sau khi cấp/thay. Secret Key không được ghi ra console/log, storage,
 * cache React Query, URL hay history; chỉ nằm trong DOM khi người dùng bấm "Hiện" (mặc định che, tự che sau 30 giây).
 * Modal không đóng bằng X / nền / Esc: chỉ đóng sau khi xác nhận đã lưu, và khi đóng thì tab xóa secret khỏi state.
 */
const PartnerSecretModal = ({ issued, partnerName, baseUrl, onClose }: PartnerSecretModalProps) => {
  const { credential, secretKey } = issued;
  const [revealed, setRevealed] = useState(false);
  const [confirmed, setConfirmed] = useState(false);

  useEffect(() => {
    if (!revealed) return;
    const timer = window.setTimeout(() => setRevealed(false), SECRET_AUTO_MASK_MS);
    return () => window.clearTimeout(timer);
  }, [revealed]);

  return (
    <Modal
      open
      title="API Key mới: Secret Key CHỈ HIỂN THỊ MỘT LẦN"
      width={640}
      closable={false}
      keyboard={false}
      mask={{ closable: false }}
      destroyOnHidden
      footer={
        <Button type="primary" disabled={!confirmed} onClick={onClose}>
          Đóng
        </Button>
      }
    >
      <Alert
        className="mb-4"
        type="warning"
        showIcon
        title="Chỉ hiển thị một lần; NCC chỉ lưu bản mã hoá."
        description="Sao chép và lưu Secret Key ngay: đóng hộp thoại này là không ai xem lại được. Mất Secret Key thì phải “Thay API Key” để tạo cặp mới. Bàn giao cho đại lý qua kênh bảo mật đã thống nhất, không gửi qua nhóm chat, email thường hay ảnh chụp màn hình."
      />
      <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] items-center gap-x-4 gap-y-3 text-sm">
        <dt className="text-slate-500 dark:text-slate-400">Đại lý</dt>
        <dd className="m-0 font-medium">{partnerName}</dd>

        <dt className="text-slate-500 dark:text-slate-400">Môi trường</dt>
        <dd className="m-0">
          <PartnerEnvironmentTag environment={credential.environment} />
        </dd>

        <dt className="text-slate-500 dark:text-slate-400">API Key</dt>
        <dd className="m-0 flex min-w-0 items-center gap-2">
          <Text className="min-w-0 font-medium break-all">{credential.apiKey}</Text>
          <CopyButton
            value={credential.apiKey}
            label="Sao chép API Key"
            successMessage="Đã sao chép API Key"
          />
        </dd>

        <dt className="text-slate-500 dark:text-slate-400">Secret Key</dt>
        <dd className="m-0 min-w-0">
          <div className="flex min-w-0 flex-wrap items-center gap-2">
            <span
              data-testid="partner-secret-value"
              className="min-w-0 flex-1 rounded border border-slate-200 bg-slate-50 px-2 py-1 font-medium break-all select-all dark:border-app-border dark:bg-app-bg"
            >
              {revealed ? secretKey : MASKED_SECRET}
            </span>
            <Button
              size="small"
              icon={revealed ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}
              onClick={() => setRevealed((value) => !value)}
            >
              {revealed ? "Che" : "Hiện"}
            </Button>
            <CopyButton
              value={secretKey}
              label="Sao chép Secret Key"
              successMessage="Đã sao chép Secret Key"
              text="Sao chép"
            />
          </div>
          <Text type="secondary" className="mt-1 block text-xs">
            Tự che lại sau 30 giây. Dùng để ký (HMAC-SHA256) mọi request, không gửi kèm request.
          </Text>
        </dd>

        <dt className="text-slate-500 dark:text-slate-400">Hết hạn</dt>
        <dd className="m-0">
          {credential.expiresAt ? formatPartnerDateTime(credential.expiresAt) : "Không thời hạn"}
        </dd>

        {baseUrl && (
          <>
            <dt className="text-slate-500 dark:text-slate-400">Base URL</dt>
            <dd className="m-0 flex min-w-0 items-center gap-2">
              <Text className="min-w-0 break-all">{baseUrl}</Text>
              <CopyButton
                value={baseUrl}
                label="Sao chép Base URL"
                successMessage="Đã sao chép Base URL"
              />
            </dd>
          </>
        )}
      </dl>
      <Checkbox
        className="mt-4"
        checked={confirmed}
        onChange={(event) => setConfirmed(event.target.checked)}
      >
        Tôi đã lưu Secret Key và sẽ gửi cho đại lý qua kênh bảo mật
      </Checkbox>
    </Modal>
  );
};

export default PartnerSecretModal;
