import {
  useIssuePartnerCredential,
  useRevokePartnerCredential,
  useRotatePartnerCredential,
  type PartnerSecretSink
} from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner, PartnerCredential, PartnerEnvironment } from "@shared/types";
import { Alert, DatePicker, Form, Input, InputNumber, Modal } from "antd";
import type { Dayjs } from "dayjs";
import { useState, type ReactNode } from "react";
import {
  classifyPartnerError,
  DEFAULT_CREDENTIAL_GRACE_HOURS,
  formatPartnerDateTime,
  isCredentialExpiryAllowed,
  isStalePartnerError,
  MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT,
  MAX_CREDENTIAL_GRACE_HOURS,
  MAX_CREDENTIAL_LIFETIME_DAYS,
  PARTNER_REASON_MAX_LENGTH,
  toCredentialExpiry,
  type PartnerError
} from "../partner.utils";
import { PartnerEnvironmentTag } from "./PartnerTags";
import TypedCodeField from "./TypedCodeField";

const reasonRules = [
  { required: true, whitespace: true, message: "Vui lòng nhập lý do" },
  { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
];

const noteRules = [
  { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
];

const ErrorAlert = ({ error }: { error: PartnerError | null }) =>
  error ? (
    <Alert
      className="mb-3"
      type={isStalePartnerError(error) ? "warning" : "error"}
      showIcon
      title={error.message}
    />
  ) : null;

/** Cảnh báo chung khi cấp / thay: API Key mới vẫn bị từ chối nếu đại lý đang bị khoá hoặc IP Whitelist trống. */
const ConnectionWarnings = ({ partner }: { partner: Partner }) => (
  <>
    {partner.connectionLocked && (
      <Alert
        className="mb-3"
        type="warning"
        showIcon
        title="Kết nối của đại lý đang bị khoá: API Key mới cũng bị từ chối cho tới khi mở khoá."
      />
    )}
    {partner.ipWhitelistEnabled && partner.allowedIps.length === 0 && (
      <Alert
        className="mb-3"
        type="warning"
        showIcon
        title="IP Whitelist đang bật nhưng chưa có IP: mọi request của đại lý sẽ bị từ chối cho tới khi nhập IP máy chủ của đại lý."
      />
    )}
  </>
);

interface CredentialModalShellProps {
  title: ReactNode;
  okText: string;
  danger?: boolean;
  pending: boolean;
  blocked?: boolean;
  onOk: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Không đóng được khi đang gửi (tránh mất Secret Key của yêu cầu đang chạy). */
const CredentialModalShell = ({
  title,
  okText,
  danger,
  pending,
  blocked,
  onOk,
  onClose,
  children
}: CredentialModalShellProps) => (
  <Modal
    open
    title={title}
    width={560}
    onCancel={pending ? undefined : onClose}
    closable={!pending}
    keyboard={!pending}
    mask={{ closable: false }}
    destroyOnHidden
    okText={okText}
    cancelText="Hủy"
    onOk={onOk}
    okButtonProps={{ danger, loading: pending, disabled: blocked }}
    cancelButtonProps={{ disabled: pending }}
  >
    {children}
  </Modal>
);

/* ---------- Cấp API Key ---------- */

interface IssueCredentialModalProps {
  partner: Partner;
  serverEnvironment: PartnerEnvironment;
  /** Số API Key còn dùng được ở môi trường này trước khi cấp. */
  usableCount: number;
  onIssued: PartnerSecretSink;
  onClose: () => void;
}

type IssueFields = { expiresAt?: Dayjs | null; note?: string };

export const IssueCredentialModal = ({
  partner,
  serverEnvironment,
  usableCount,
  onIssued,
  onClose
}: IssueCredentialModalProps) => {
  const [form] = Form.useForm<IssueFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  // Secret đi thẳng vào state của tab (modal hiển thị một lần), modal này đóng ngay sau đó.
  const issue = useIssuePartnerCredential(onIssued);

  const submit = async (values: IssueFields) => {
    setError(null);
    try {
      await issue.mutateAsync({
        partnerId: partner.id,
        dto: {
          expiresAt: values.expiresAt ? toCredentialExpiry(values.expiresAt) : null,
          note: values.note?.trim() || null
        }
      });
      onClose();
    } catch (issueError) {
      const classified = classifyPartnerError(issueError, "Không cấp được API Key");
      if (classified.field === "expiresAt") {
        form.setFields([{ name: "expiresAt", errors: [classified.message] }]);
        return;
      }
      setError(classified);
    }
  };

  return (
    <CredentialModalShell
      title={`Cấp API Key cho ${partner.name}`}
      okText="Cấp API Key"
      pending={issue.isPending}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <span>Môi trường:</span>
        <PartnerEnvironmentTag environment={serverEnvironment} />
        <span className="text-slate-500 dark:text-slate-400">
          (môi trường của máy chủ đang kết nối)
        </span>
      </div>
      <ul className="mb-3 list-disc space-y-1 pl-5 text-sm">
        <li>
          Hệ thống tạo một <b>API Key</b> và <b>Secret Key</b> mới. Secret Key chỉ hiện{" "}
          <b>một lần duy nhất</b> ngay sau khi cấp: chuẩn bị kênh bàn giao bảo mật trước khi bấm.
        </li>
        <li>
          API Key đang có vẫn dùng được (môi trường này đang có {usableCount}/
          {MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} API Key hiệu lực).
        </li>
      </ul>
      <ConnectionWarnings partner={partner} />
      <ErrorAlert error={error} />
      <Form<IssueFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={issue.isPending}
      >
        <Form.Item<IssueFields>
          name="expiresAt"
          label="Ngày hết hạn (không bắt buộc)"
          extra={`Hết hiệu lực cuối ngày đã chọn (giờ Việt Nam), tối đa ${MAX_CREDENTIAL_LIFETIME_DAYS} ngày. Để trống = không thời hạn.`}
          rules={[
            {
              validator: (_, value: Dayjs | null | undefined) =>
                !value || isCredentialExpiryAllowed(value)
                  ? Promise.resolve()
                  : Promise.reject(
                      new Error(
                        `Chọn ngày từ hôm nay tới tối đa ${MAX_CREDENTIAL_LIFETIME_DAYS} ngày nữa`
                      )
                    )
            }
          ]}
        >
          <DatePicker
            className="w-48!"
            format="DD/MM/YYYY"
            placeholder="Không thời hạn"
            disabledDate={(current) => !isCredentialExpiryAllowed(current)}
          />
        </Form.Item>
        <Form.Item<IssueFields> name="note" label="Ghi chú" className="mb-0" rules={noteRules}>
          <Input
            maxLength={PARTNER_REASON_MAX_LENGTH}
            placeholder="VD: Bàn giao cho đội kỹ thuật đại lý"
          />
        </Form.Item>
      </Form>
    </CredentialModalShell>
  );
};

/* ---------- Thay API Key ---------- */

interface RotateCredentialModalProps {
  partner: Partner;
  credential: PartnerCredential;
  /** Môi trường đã đủ 2 API Key hiệu lực: chỉ thay được với 0 giờ chuyển tiếp (backend giới hạn). */
  limitReached?: boolean;
  onIssued: PartnerSecretSink;
  onClose: () => void;
}

type RotateFields = { graceHours: number; note?: string; confirmCode?: string };

export const RotateCredentialModal = ({
  partner,
  credential,
  limitReached = false,
  onIssued,
  onClose
}: RotateCredentialModalProps) => {
  const [form] = Form.useForm<RotateFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  const rotate = useRotatePartnerCredential(onIssued);
  const initialGraceHours = limitReached ? 0 : DEFAULT_CREDENTIAL_GRACE_HOURS;
  const graceHours = Form.useWatch("graceHours", form) ?? initialGraceHours;

  const submit = async (values: RotateFields) => {
    setError(null);
    try {
      await rotate.mutateAsync({
        partnerId: partner.id,
        credentialId: credential.id,
        dto: { graceHours: values.graceHours, note: values.note?.trim() || null }
      });
      onClose();
    } catch (rotateError) {
      setError(classifyPartnerError(rotateError, "Không thay được API Key"));
    }
  };

  return (
    <CredentialModalShell
      title="Thay API Key"
      okText="Thay API Key"
      pending={rotate.isPending}
      blocked={!!error && isStalePartnerError(error)}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      <p className="mb-2 text-sm">
        Thay <b className="break-all">{credential.apiKey}</b> (Credential #{credential.id}) của{" "}
        {partner.name} bằng một API Key và Secret Key mới. Đại lý phải cập nhật <b>cả hai</b> giá
        trị mới.
      </p>
      <p className="mb-3 text-sm">
        {graceHours > 0
          ? `API Key cũ còn dùng được thêm ${graceHours} giờ để đại lý chuyển sang bản mới, sau đó tự hết hạn.`
          : "API Key cũ bị thu hồi ngay: mọi server từ chối request dùng bản cũ chậm nhất sau 60 giây (thường ngay lập tức)."}
        {credential.expiresAt
          ? ` API Key mới không có ngày hết hạn (bản hiện tại hết hạn ${formatPartnerDateTime(credential.expiresAt)}).`
          : ""}
      </p>
      {limitReached && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          title={`Môi trường này đã có ${MAX_ACTIVE_CREDENTIALS_PER_ENVIRONMENT} API Key hiệu lực: chỉ thay được khi thu hồi bản cũ ngay (0 giờ chuyển tiếp). Muốn có thời gian chuyển tiếp, hãy thu hồi bớt một API Key khác trước.`}
        />
      )}
      <ConnectionWarnings partner={partner} />
      <ErrorAlert error={error} />
      <Form<RotateFields>
        form={form}
        layout="vertical"
        initialValues={{ graceHours: initialGraceHours }}
        onFinish={(values) => void submit(values)}
        disabled={rotate.isPending}
      >
        <Form.Item<RotateFields>
          name="graceHours"
          label="Thời gian chuyển tiếp (giờ)"
          extra={`0–${MAX_CREDENTIAL_GRACE_HOURS} giờ. Nhập 0 khi nghi lộ Secret Key để thu hồi bản cũ ngay.`}
          rules={[{ required: true, message: "Vui lòng nhập số giờ" }]}
        >
          <InputNumber
            className="w-40!"
            min={0}
            max={limitReached ? 0 : MAX_CREDENTIAL_GRACE_HOURS}
            precision={0}
            suffix="giờ"
            aria-label="Thời gian chuyển tiếp (giờ)"
          />
        </Form.Item>
        <Form.Item<RotateFields>
          name="note"
          label="Ghi chú"
          className={graceHours > 0 ? "mb-0" : undefined}
          rules={noteRules}
        >
          <Input maxLength={PARTNER_REASON_MAX_LENGTH} placeholder="VD: Thay định kỳ" />
        </Form.Item>
        {/* Thu hồi bản cũ ngay là thao tác không hoàn tác: xác nhận hai bước. */}
        {graceHours === 0 && <TypedCodeField code={partner.code} />}
      </Form>
    </CredentialModalShell>
  );
};

/* ---------- Thu hồi API Key ---------- */

interface RevokeCredentialModalProps {
  partner: Partner;
  credential: PartnerCredential;
  /** Số API Key còn dùng được của môi trường đó sau khi thu hồi. */
  remainingUsable: number;
  onClose: () => void;
}

type RevokeFields = { reason: string; confirmCode?: string };

export const RevokeCredentialModal = ({
  partner,
  credential,
  remainingUsable,
  onClose
}: RevokeCredentialModalProps) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<RevokeFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  const revoke = useRevokePartnerCredential();

  const submit = async ({ reason }: RevokeFields) => {
    setError(null);
    try {
      await revoke.mutateAsync({
        partnerId: partner.id,
        credentialId: credential.id,
        dto: { reason: reason.trim() }
      });
      message.success("Đã thu hồi API Key");
      onClose();
    } catch (revokeError) {
      setError(classifyPartnerError(revokeError, "Không thu hồi được API Key"));
    }
  };

  return (
    <CredentialModalShell
      title="Thu hồi API Key?"
      okText="Thu hồi"
      danger
      pending={revoke.isPending}
      blocked={!!error && isStalePartnerError(error)}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      <p className="mb-2 text-sm">
        Thu hồi <b className="break-all">{credential.apiKey}</b> (Credential #{credential.id}) của{" "}
        {partner.name}. Mọi server từ chối credential bị thu hồi chậm nhất sau 60 giây (thường ngay
        lập tức). Không hoàn tác được.
      </p>
      <Alert
        className="mb-3"
        type={remainingUsable > 0 ? "info" : "warning"}
        showIcon
        title={
          remainingUsable > 0
            ? `Môi trường này còn ${remainingUsable} API Key hiệu lực khác.`
            : "Sau khi thu hồi, đại lý không còn API Key hiệu lực nào ở môi trường này: mọi request đều bị từ chối."
        }
      />
      <ErrorAlert error={error} />
      <Form<RevokeFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={revoke.isPending}
      >
        <Form.Item<RevokeFields> name="reason" label="Lý do" rules={reasonRules}>
          <Input.TextArea
            rows={2}
            maxLength={PARTNER_REASON_MAX_LENGTH}
            showCount
            placeholder="VD: Nghi lộ Secret Key"
          />
        </Form.Item>
        <TypedCodeField code={partner.code} />
      </Form>
    </CredentialModalShell>
  );
};
