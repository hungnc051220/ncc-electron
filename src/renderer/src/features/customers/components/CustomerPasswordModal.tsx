import { getApiErrorDetails } from "@renderer/lib/apiError";
import { useResetCustomerPassword } from "@renderer/hooks/customers/useCustomerMutations";
import { useCustomerDetail } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { MemberCustomerListItem } from "@shared/types";
import { Alert, Input, Modal, Spin } from "antd";
import { useId, useState } from "react";
import {
  classifyCustomerError,
  CUSTOMER_PASSWORD_MAX_LENGTH,
  customerPasswordProblem,
  EMPTY,
  PASSWORD_STRENGTH_LABEL,
  passwordStrength,
  REASON_MAX_LENGTH,
  standardPhone,
  type PasswordStrength
} from "../customer.utils";

interface CustomerPasswordModalProps {
  customer: Pick<MemberCustomerListItem, "id" | "fullName" | "cardCode" | "phone" | "email">;
  onClose: () => void;
}

type Field = "password" | "confirmPassword";

const STRENGTH_STEPS: Record<PasswordStrength, number> = { weak: 1, medium: 2, strong: 3 };
const STRENGTH_COLOR: Record<PasswordStrength, string> = {
  weak: "bg-red-500",
  medium: "bg-amber-500",
  strong: "bg-green-600"
};

const StrengthMeter = ({ password }: { password: string }) => {
  const strength = passwordStrength(password);
  return (
    <div className="flex items-center gap-2" data-testid="password-strength">
      <div className="flex flex-1 gap-1">
        {[1, 2, 3].map((step) => (
          <span
            key={step}
            className={`h-1.5 flex-1 rounded ${step <= STRENGTH_STEPS[strength] ? STRENGTH_COLOR[strength] : "bg-slate-200 dark:bg-slate-700"}`}
          />
        ))}
      </div>
      <span className="w-20 text-right text-xs text-slate-500">
        {PASSWORD_STRENGTH_LABEL[strength]}
      </span>
    </div>
  );
};

/**
 * Đặt mật khẩu mới cho khách mà không cần mật khẩu cũ. Mọi phiên đăng nhập cũ trên Website, App bị đăng xuất. Mật khẩu
 * không được lưu, ghi lịch sử hay gửi email: nhân viên đưa trực tiếp cho khách.
 */
const CustomerPasswordModal = ({ customer, onClose }: CustomerPasswordModalProps) => {
  const { message } = useAntdApp();
  // Bản chi tiết mới nhất: mang `revision` để máy chủ chắc chắn đúng tài khoản đang xem
  const detail = useCustomerDetail(customer.id);
  const reset = useResetCustomerPassword();
  const ids = { password: useId(), confirmPassword: useId(), reason: useId() };
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [reason, setReason] = useState("");
  const [touched, setTouched] = useState<Record<Field, boolean>>({
    password: false,
    confirmPassword: false
  });
  const [serverField, setServerField] = useState<{ field: Field; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);

  const passwordProblem = customerPasswordProblem(password);
  const confirmProblem = confirmPassword !== password ? "Mật khẩu xác nhận không khớp." : null;
  const fieldError = (field: Field, problem: string | null) =>
    (touched[field] && problem) || (serverField?.field === field ? serverField.message : null);
  const isValid = !passwordProblem && !confirmProblem && !!reason.trim() && !!detail.data;

  const submit = async () => {
    setTouched({ password: true, confirmPassword: true });
    if (!isValid || !detail.data) return;
    setError(null);
    setServerField(null);
    try {
      await reset.mutateAsync({
        id: customer.id,
        password,
        confirmPassword,
        reason: reason.trim(),
        revision: detail.data.revision
      });
      message.success(`Đã đặt lại mật khẩu cho ${customer.fullName}`);
      onClose();
    } catch (submitError) {
      const classified = classifyCustomerError(submitError, "Không đặt lại được mật khẩu");
      const field = (getApiErrorDetails(submitError) as { field?: unknown } | undefined)?.field;
      if (classified.kind === "invalid" && (field === "password" || field === "confirmPassword")) {
        setServerField({ field, message: classified.message });
        return;
      }
      if (["changed", "notApplicable", "notFound"].includes(classified.kind)) {
        message.warning(classified.message);
        onClose();
        return;
      }
      setError(classified.message);
    }
  };

  const passwordError = fieldError("password", passwordProblem);
  const confirmError = fieldError("confirmPassword", confirmProblem);

  return (
    <Modal
      open
      title="Đặt lại mật khẩu"
      width={480}
      onCancel={onClose}
      onOk={() => void submit()}
      okText="Đặt lại mật khẩu"
      cancelText="Hủy"
      okButtonProps={{ disabled: !isValid }}
      cancelButtonProps={{ disabled: reset.isPending }}
      confirmLoading={reset.isPending}
      mask={{ closable: false }}
      destroyOnHidden
    >
      <div className="flex flex-col gap-3">
        <div>
          <b>{customer.fullName}</b>
          {customer.cardCode && ` · ${customer.cardCode}`}
          <div className="text-slate-500 dark:text-slate-400">
            {[standardPhone(customer.phone), customer.email].filter(Boolean).join(" · ") || EMPTY}
          </div>
        </div>
        {detail.isLoading && (
          <div className="flex items-center gap-2 text-slate-500">
            <Spin size="small" /> Đang tải hồ sơ…
          </div>
        )}
        {detail.isError && (
          <Alert
            type="error"
            showIcon
            title={classifyCustomerError(detail.error, "Không tải được hồ sơ").message}
          />
        )}
        {error && <Alert type="error" showIcon title={error} />}
        <div className="text-slate-600 dark:text-slate-300">
          Khách đăng nhập Website, App bằng mật khẩu mới; mọi phiên đăng nhập cũ bị đăng xuất. Hệ
          thống không lưu và không gửi mật khẩu qua email: hãy đưa trực tiếp cho khách.
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.password}>
            Mật khẩu mới <span className="text-red-500">*</span>
          </label>
          <Input.Password
            id={ids.password}
            autoFocus
            placeholder="Nhập mật khẩu mới"
            autoComplete="new-password"
            maxLength={CUSTOMER_PASSWORD_MAX_LENGTH}
            status={passwordError ? "error" : undefined}
            value={password}
            onChange={(event) => {
              setPassword(event.target.value);
              setServerField(null);
            }}
            onBlur={() => setTouched((current) => ({ ...current, password: true }))}
          />
          {password && <StrengthMeter password={password} />}
          {passwordError ? (
            <span className="text-xs text-red-500">{passwordError}</span>
          ) : (
            <span className="text-xs text-slate-500">
              Từ 6 đến 128 ký tự. Nên dùng chữ hoa, chữ thường, số và ký tự đặc biệt.
            </span>
          )}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.confirmPassword}>
            Xác nhận mật khẩu <span className="text-red-500">*</span>
          </label>
          <Input.Password
            id={ids.confirmPassword}
            placeholder="Nhập lại mật khẩu mới"
            autoComplete="new-password"
            maxLength={CUSTOMER_PASSWORD_MAX_LENGTH}
            status={confirmError ? "error" : undefined}
            value={confirmPassword}
            onChange={(event) => {
              setConfirmPassword(event.target.value);
              setServerField(null);
            }}
            onBlur={() => setTouched((current) => ({ ...current, confirmPassword: true }))}
          />
          {confirmError && <span className="text-xs text-red-500">{confirmError}</span>}
        </div>

        <div className="flex flex-col gap-1">
          <label htmlFor={ids.reason}>
            Lý do <span className="text-red-500">*</span>
          </label>
          <Input.TextArea
            id={ids.reason}
            placeholder="Ví dụ: Khách quên mật khẩu, đã xác minh qua CCCD"
            rows={2}
            maxLength={REASON_MAX_LENGTH}
            value={reason}
            onChange={(event) => setReason(event.target.value)}
          />
        </div>
      </div>
    </Modal>
  );
};

export default CustomerPasswordModal;
