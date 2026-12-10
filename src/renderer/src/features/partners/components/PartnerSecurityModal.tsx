import { partnersApi } from "@renderer/api/partners.api";
import { partnerKeys } from "@renderer/hooks/partners/keys";
import { useUpdatePartnerSecurity } from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, InputNumber, Modal, Switch } from "antd";
import { useState } from "react";
import {
  classifyPartnerError,
  isStalePartnerError,
  MAX_ALLOWED_IPS,
  parseWhitelistInput,
  PARTNER_REASON_MAX_LENGTH,
  RATE_LIMIT_MAX,
  RATE_LIMIT_MIN,
  toUpdateSecurityDto,
  validateWhitelistInput,
  WHITELIST_RULE_TEXT,
  type PartnerError,
  type PartnerSecurityFormValues
} from "../partner.utils";

interface PartnerSecurityModalProps {
  partner: Partner;
  /** Giới hạn mặc định của máy chủ (`connection-info`), hiện làm placeholder. */
  defaultRateLimitPerMinute: number | null;
  onClose: () => void;
}

const toFormValues = (partner: Partner): PartnerSecurityFormValues => ({
  ipWhitelistEnabled: partner.ipWhitelistEnabled,
  allowedIps: partner.allowedIps.join("\n"),
  ipWhitelistNote: partner.ipWhitelistNote ?? "",
  rateLimitPerMinute: partner.rateLimitPerMinute
});

/**
 * Sửa IP Whitelist + giới hạn request/phút (`PUT /:id/security`, quyền `partner_credentials.update`). Backend thay toàn
 * bộ cài đặt và áp dụng cho mọi máy chủ từ request kế tiếp; gửi `version` lúc mở để không ghi đè thay đổi của người khác.
 */
const PartnerSecurityModal = ({
  partner,
  defaultRateLimitPerMinute,
  onClose
}: PartnerSecurityModalProps) => {
  const { message } = useAntdApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<PartnerSecurityFormValues>();
  const [version, setVersion] = useState(partner.version);
  const [error, setError] = useState<PartnerError | null>(null);
  const [reloading, setReloading] = useState(false);
  const updateSecurity = useUpdatePartnerSecurity();
  const enabled = Form.useWatch("ipWhitelistEnabled", form) ?? partner.ipWhitelistEnabled;
  const allowedIps = Form.useWatch("allowedIps", form);
  const emptyWhitelist = enabled && parseWhitelistInput(allowedIps).entries.length === 0;

  const reloadLatest = async () => {
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey: partnerKeys.detail(partner.id),
        queryFn: () => partnersApi.getById(partner.id),
        staleTime: 0
      });
      setVersion(fresh.version);
      form.setFieldsValue(toFormValues(fresh));
      setError(null);
      message.info("Đã tải bản mới nhất. Vui lòng kiểm tra lại rồi lưu.");
    } catch (reloadError) {
      setError(classifyPartnerError(reloadError, "Không tải lại được đại lý"));
    } finally {
      setReloading(false);
    }
  };

  const submit = async (values: PartnerSecurityFormValues) => {
    setError(null);
    try {
      await updateSecurity.mutateAsync({
        id: partner.id,
        dto: toUpdateSecurityDto(values, version)
      });
      message.success("Đã lưu bảo mật kết nối: áp dụng cho mọi máy chủ từ request kế tiếp");
      onClose();
    } catch (saveError) {
      const classified = classifyPartnerError(saveError, "Không lưu được bảo mật kết nối");
      if (classified.field === "allowedIps" || classified.field === "ipWhitelistNote") {
        form.setFields([{ name: classified.field, errors: [classified.message] }]);
        return;
      }
      setError(classified);
    }
  };

  return (
    <Modal
      open
      title={`IP Whitelist và giới hạn request: ${partner.name}`}
      width={600}
      onCancel={updateSecurity.isPending ? undefined : onClose}
      closable={!updateSecurity.isPending}
      mask={{ closable: false }}
      destroyOnHidden
      okText="Lưu"
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{
        loading: updateSecurity.isPending,
        disabled: !!error && isStalePartnerError(error)
      }}
      cancelButtonProps={{ disabled: updateSecurity.isPending }}
    >
      {error && (
        <Alert
          className="mb-3"
          type={isStalePartnerError(error) ? "warning" : "error"}
          showIcon
          title={error.message}
          action={
            error.kind === "versionConflict" ? (
              <Button size="small" loading={reloading} onClick={() => void reloadLatest()}>
                Tải lại bản mới nhất
              </Button>
            ) : undefined
          }
        />
      )}
      <Form<PartnerSecurityFormValues>
        form={form}
        layout="vertical"
        initialValues={toFormValues(partner)}
        onFinish={(values) => void submit(values)}
        disabled={updateSecurity.isPending}
      >
        <Form.Item<PartnerSecurityFormValues>
          name="ipWhitelistEnabled"
          label="Bật IP Whitelist"
          valuePropName="checked"
          extra="Bật: chỉ nhận request từ IP trong danh sách. Tắt chỉ khi NCC đã phê duyệt ngoại lệ."
        >
          <Switch checkedChildren="Bật" unCheckedChildren="Tắt" />
        </Form.Item>
        <Form.Item<PartnerSecurityFormValues>
          name="allowedIps"
          label="Danh sách IP được phép"
          extra={`Mỗi dòng một ${WHITELIST_RULE_TEXT}; tối đa ${MAX_ALLOWED_IPS} mục. Không nhận 0.0.0.0 và ::. Danh sách được giữ khi tắt.`}
          rules={[
            {
              validator: (_, value: string | undefined) => {
                const problem = validateWhitelistInput(value);
                return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
              }
            }
          ]}
        >
          <Input.TextArea rows={5} placeholder={"203.0.113.10\n198.51.100.0/24"} />
        </Form.Item>
        {emptyWhitelist && (
          <Alert
            className="mb-4"
            type="error"
            showIcon
            title="IP Whitelist đang bật nhưng danh sách trống. Mọi request của đại lý sẽ bị từ chối."
          />
        )}
        {!enabled && (
          <>
            <Alert
              className="mb-4"
              type="warning"
              showIcon
              title="Tắt IP Whitelist: nhận request từ mọi IP, chỉ còn API Key + chữ ký bảo vệ."
            />
            <Form.Item<PartnerSecurityFormValues>
              name="ipWhitelistNote"
              label="Lý do ngoại lệ IP Whitelist (NCC phê duyệt)"
              rules={[
                { required: true, whitespace: true, message: "Vui lòng nhập lý do ngoại lệ" },
                {
                  max: PARTNER_REASON_MAX_LENGTH,
                  message: `Tối đa ${PARTNER_REASON_MAX_LENGTH} ký tự`
                }
              ]}
            >
              <Input.TextArea
                rows={2}
                maxLength={PARTNER_REASON_MAX_LENGTH}
                showCount
                placeholder="VD: Đại lý dùng IP động, NCC phê duyệt theo biên bản 05/2026"
              />
            </Form.Item>
          </>
        )}
        <Form.Item<PartnerSecurityFormValues>
          name="rateLimitPerMinute"
          label="Giới hạn request/phút"
          className="mb-0"
          rules={[
            {
              type: "number",
              min: RATE_LIMIT_MIN,
              max: RATE_LIMIT_MAX,
              message: `Từ ${RATE_LIMIT_MIN} đến ${RATE_LIMIT_MAX} request/phút`
            }
          ]}
          extra={`Để trống = mặc định máy chủ${
            defaultRateLimitPerMinute ? ` (${defaultRateLimitPerMinute} request/phút)` : ""
          }. Từ ${RATE_LIMIT_MIN} đến ${RATE_LIMIT_MAX}.`}
        >
          <InputNumber
            className="w-56!"
            min={RATE_LIMIT_MIN}
            max={RATE_LIMIT_MAX}
            precision={0}
            suffix="request/phút"
            placeholder={defaultRateLimitPerMinute ? String(defaultRateLimitPerMinute) : "Mặc định"}
            aria-label="Giới hạn request/phút"
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default PartnerSecurityModal;
