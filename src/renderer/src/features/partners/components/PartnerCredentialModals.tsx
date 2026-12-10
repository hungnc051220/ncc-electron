import {
  useIssuePartnerCredential,
  useRevokeAllPartnerCredentials,
  useRevokePartnerCredential,
  useRotatePartnerCredential,
  useUpdatePartnerAllowedIps,
  type PartnerSecretSink
} from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner, PartnerCredential, PartnerEnvironment } from "@shared/types";
import { Alert, Form, Input, InputNumber, Modal } from "antd";
import { useState, type ReactNode } from "react";
import {
  classifyPartnerError,
  DEFAULT_CREDENTIAL_GRACE_HOURS,
  isStalePartnerError,
  MAX_ALLOWED_IPS,
  MAX_CREDENTIAL_GRACE_HOURS,
  parseAllowlistInput,
  PARTNER_REASON_MAX_LENGTH,
  validateAllowlistInput,
  type PartnerError
} from "../partner.utils";
import { PartnerEnvironmentTag } from "./PartnerTags";
import TypedCodeField from "./TypedCodeField";

const ALLOWLIST_HINT = `Mỗi dòng một IPv4 (203.0.113.10), dải IPv4 CIDR /8–/32 (203.0.113.0/24) hoặc IPv6; tối đa ${MAX_ALLOWED_IPS} mục.`;

const allowlistRule = {
  validator: (_: unknown, value: string | undefined) => {
    const problem = validateAllowlistInput(value);
    return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
  }
};

const reasonRules = [
  { required: true, whitespace: true, message: "Vui lòng nhập lý do" },
  { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
];

const noteRules = [
  { max: PARTNER_REASON_MAX_LENGTH, message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự` }
];

/** Chú thích danh sách IP theo cấu hình máy chủ (backend chỉ chặn IP khi PARTNER_IP_ALLOWLIST_ENFORCED bật). */
const AllowlistEnforcementNote = ({ enforced }: { enforced: boolean | undefined }) =>
  enforced === false ? (
    <Alert
      className="mb-3"
      type="info"
      showIcon
      title="Máy chủ này hiện chưa bật kiểm tra IP: danh sách được lưu và áp dụng khi bật."
    />
  ) : (
    <Alert
      className="mb-3"
      type="warning"
      showIcon
      title="Khi máy chủ kiểm tra IP, danh sách trống nghĩa là từ chối mọi yêu cầu: nhập IP máy chủ của đại lý."
    />
  );

const ErrorAlert = ({ error }: { error: PartnerError | null }) =>
  error ? (
    <Alert
      className="mb-3"
      type={isStalePartnerError(error) ? "warning" : "error"}
      showIcon
      title={error.message}
    />
  ) : null;

interface CredentialModalShellProps {
  title: ReactNode;
  okText: string;
  danger?: boolean;
  pending: boolean;
  blocked?: boolean;
  width?: number;
  onOk: () => void;
  onClose: () => void;
  children: ReactNode;
}

/** Không đóng được khi đang gửi (tránh mất client secret của yêu cầu đang chạy). */
const CredentialModalShell = ({
  title,
  okText,
  danger,
  pending,
  blocked,
  width = 560,
  onOk,
  onClose,
  children
}: CredentialModalShellProps) => (
  <Modal
    open
    title={title}
    width={width}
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

/* ---------- Cấp thông tin kết nối ---------- */

interface IssueCredentialModalProps {
  partner: Partner;
  serverEnvironment: PartnerEnvironment;
  ipAllowlistEnforced: boolean | undefined;
  onIssued: PartnerSecretSink;
  onClose: () => void;
}

type IssueFields = { allowedIps?: string; note?: string };

export const IssueCredentialModal = ({
  partner,
  serverEnvironment,
  ipAllowlistEnforced,
  onIssued,
  onClose
}: IssueCredentialModalProps) => {
  const [form] = Form.useForm<IssueFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  // Secret đi thẳng vào state của trang (modal hiển thị một lần), modal này đóng ngay sau đó.
  const issue = useIssuePartnerCredential(onIssued);

  const submit = async (values: IssueFields) => {
    setError(null);
    try {
      await issue.mutateAsync({
        partnerId: partner.id,
        dto: {
          allowedIps: parseAllowlistInput(values.allowedIps).entries,
          note: values.note?.trim() || null
        }
      });
      onClose();
    } catch (issueError) {
      setError(classifyPartnerError(issueError, "Không cấp được thông tin kết nối"));
    }
  };

  return (
    <CredentialModalShell
      title={`Cấp thông tin kết nối cho ${partner.name}`}
      okText="Cấp thông tin kết nối"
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
      <p className="mb-3 text-sm">
        Hệ thống tạo Client ID và Client secret mới. Client secret chỉ hiện <b>một lần duy nhất</b>{" "}
        ngay sau khi cấp: chuẩn bị kênh bàn giao bảo mật cho đại lý trước khi bấm cấp.
      </p>
      <AllowlistEnforcementNote enforced={ipAllowlistEnforced} />
      <ErrorAlert error={error} />
      <Form<IssueFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={issue.isPending}
      >
        <Form.Item<IssueFields>
          name="allowedIps"
          label="Danh sách IP được phép"
          extra={ALLOWLIST_HINT}
          rules={[allowlistRule]}
        >
          <Input.TextArea rows={4} placeholder={"203.0.113.10\n198.51.100.0/24"} />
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

/* ---------- Thay (xoay vòng) ---------- */

interface RotateCredentialModalProps {
  partner: Partner;
  credential: PartnerCredential;
  /** Môi trường đã đủ 2 thông tin kết nối hiệu lực: chỉ thay được với 0 giờ chuyển tiếp (BE giới hạn). */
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
      setError(classifyPartnerError(rotateError, "Không thay được thông tin kết nối"));
    }
  };

  return (
    <CredentialModalShell
      title="Thay thông tin kết nối"
      okText="Thay thông tin kết nối"
      pending={rotate.isPending}
      blocked={!!error && isStalePartnerError(error)}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      <p className="mb-2 text-sm">
        Thay <b className="break-all">{credential.clientId}</b> của {partner.name} bằng một Client
        ID và Client secret mới (giữ nguyên danh sách IP). Đại lý phải cập nhật <b>cả hai</b> giá
        trị mới.
      </p>
      <p className="mb-3 text-sm">
        {graceHours > 0
          ? `Bản cũ còn dùng được thêm ${graceHours} giờ để đại lý chuyển sang bản mới, sau đó tự hết hạn.`
          : "Bản cũ bị thu hồi ngay: mọi yêu cầu dùng bản cũ bị từ chối từ lúc này."}
      </p>
      {limitReached && (
        <Alert
          className="mb-3"
          type="warning"
          showIcon
          title="Môi trường này đã có 2 thông tin kết nối hiệu lực: chỉ thay được khi thu hồi bản cũ ngay (0 giờ chuyển tiếp). Muốn có thời gian chuyển tiếp, hãy thu hồi bớt một thông tin kết nối khác trước."
        />
      )}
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
          extra={`0–${MAX_CREDENTIAL_GRACE_HOURS} giờ. Nhập 0 khi nghi lộ secret để thu hồi bản cũ ngay.`}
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

/* ---------- Thu hồi một thông tin kết nối / Dừng khẩn cấp ---------- */

interface RevokeCredentialModalProps {
  partner: Partner;
  /** `null`: dừng khẩn cấp (thu hồi mọi thông tin kết nối còn hiệu lực). */
  credential: PartnerCredential | null;
  /** Số thông tin kết nối còn dùng được của môi trường đó sau khi thu hồi (chỉ khi thu hồi một). */
  remainingUsable?: number;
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
  const revokeAll = useRevokeAllPartnerCredentials();
  const isEmergency = credential === null;
  const pending = revoke.isPending || revokeAll.isPending;

  const submit = async ({ reason }: RevokeFields) => {
    setError(null);
    const dto = { reason: reason.trim() };
    try {
      if (credential) {
        await revoke.mutateAsync({ partnerId: partner.id, credentialId: credential.id, dto });
        message.success("Đã thu hồi thông tin kết nối");
      } else {
        await revokeAll.mutateAsync({ partnerId: partner.id, dto });
        message.success(
          `Đã dừng khẩn cấp: mọi thông tin kết nối của ${partner.name} đã bị thu hồi`
        );
      }
      onClose();
    } catch (revokeError) {
      setError(
        classifyPartnerError(
          revokeError,
          isEmergency ? "Không dừng khẩn cấp được" : "Không thu hồi được thông tin kết nối"
        )
      );
    }
  };

  return (
    <CredentialModalShell
      title={isEmergency ? `Dừng khẩn cấp đại lý ${partner.name}?` : "Thu hồi thông tin kết nối?"}
      okText={isEmergency ? "Dừng khẩn cấp" : "Thu hồi"}
      danger
      pending={pending}
      blocked={!!error && isStalePartnerError(error)}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      {isEmergency ? (
        <Alert
          className="mb-3"
          type="error"
          showIcon
          title="Thu hồi NGAY mọi thông tin kết nối còn hiệu lực của đại lý (mọi môi trường trong cơ sở dữ liệu này)."
          description="Mọi yêu cầu của đại lý bị từ chối từ yêu cầu kế tiếp, kể cả xác nhận hoặc hủy đơn đang chờ. Không hoàn tác được: muốn bán lại phải cấp thông tin kết nối mới. Chỉ muốn ngừng nhận đơn mới mà vẫn xử lý đơn dở dang? Dùng “Tạm dừng” ở tab Thông tin."
        />
      ) : (
        <>
          <p className="mb-2 text-sm">
            Thu hồi <b className="break-all">{credential.clientId}</b>: mọi yêu cầu dùng thông tin
            kết nối này bị từ chối ngay. Không hoàn tác được.
          </p>
          {remainingUsable !== undefined && (
            <Alert
              className="mb-3"
              type={remainingUsable > 0 ? "info" : "warning"}
              showIcon
              title={
                remainingUsable > 0
                  ? `Môi trường này còn ${remainingUsable} thông tin kết nối hiệu lực khác.`
                  : "Sau khi thu hồi, đại lý không còn thông tin kết nối hiệu lực nào ở môi trường này."
              }
            />
          )}
        </>
      )}
      <ErrorAlert error={error} />
      <Form<RevokeFields>
        form={form}
        layout="vertical"
        onFinish={(values) => void submit(values)}
        disabled={pending}
      >
        <Form.Item<RevokeFields> name="reason" label="Lý do" rules={reasonRules}>
          <Input.TextArea
            rows={2}
            maxLength={PARTNER_REASON_MAX_LENGTH}
            showCount
            placeholder={isEmergency ? "VD: Nghi lộ client secret" : "VD: Đại lý đổi máy chủ"}
          />
        </Form.Item>
        <TypedCodeField code={partner.code} />
      </Form>
    </CredentialModalShell>
  );
};

/* ---------- Danh sách IP ---------- */

interface AllowedIpsModalProps {
  partner: Partner;
  credential: PartnerCredential;
  ipAllowlistEnforced: boolean | undefined;
  onClose: () => void;
}

type AllowedIpsFields = { allowedIps?: string };

export const AllowedIpsModal = ({
  partner,
  credential,
  ipAllowlistEnforced,
  onClose
}: AllowedIpsModalProps) => {
  const { message } = useAntdApp();
  const [form] = Form.useForm<AllowedIpsFields>();
  const [error, setError] = useState<PartnerError | null>(null);
  const updateIps = useUpdatePartnerAllowedIps();

  const submit = async (values: AllowedIpsFields) => {
    setError(null);
    try {
      await updateIps.mutateAsync({
        partnerId: partner.id,
        credentialId: credential.id,
        dto: { allowedIps: parseAllowlistInput(values.allowedIps).entries }
      });
      message.success("Đã lưu danh sách IP");
      onClose();
    } catch (saveError) {
      const classified = classifyPartnerError(saveError, "Không lưu được danh sách IP");
      if (classified.kind === "allowedIpsInvalid") {
        form.setFields([{ name: "allowedIps", errors: [classified.message] }]);
        return;
      }
      setError(classified);
    }
  };

  return (
    <CredentialModalShell
      title="Sửa danh sách IP được phép"
      okText="Lưu danh sách IP"
      pending={updateIps.isPending}
      blocked={!!error && isStalePartnerError(error)}
      onOk={() => form.submit()}
      onClose={onClose}
    >
      <p className="mb-3 text-sm">
        Áp dụng cho <b className="break-all">{credential.clientId}</b> từ yêu cầu kế tiếp của đại
        lý.
      </p>
      <AllowlistEnforcementNote enforced={ipAllowlistEnforced} />
      <ErrorAlert error={error} />
      <Form<AllowedIpsFields>
        form={form}
        layout="vertical"
        initialValues={{ allowedIps: credential.allowedIps.join("\n") }}
        onFinish={(values) => void submit(values)}
        disabled={updateIps.isPending}
      >
        <Form.Item<AllowedIpsFields>
          name="allowedIps"
          label="Danh sách IP được phép"
          extra={ALLOWLIST_HINT}
          className="mb-0"
          rules={[allowlistRule]}
        >
          <Input.TextArea rows={6} placeholder={"203.0.113.10\n198.51.100.0/24"} />
        </Form.Item>
      </Form>
    </CredentialModalShell>
  );
};
