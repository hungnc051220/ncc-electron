import { partnersApi } from "@renderer/api/partners.api";
import { partnerKeys } from "@renderer/hooks/partners/keys";
import { useCreatePartner, useUpdatePartner } from "@renderer/hooks/partners/usePartnerMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { Partner } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, Form, Input, Modal, Select, Switch } from "antd";
import { useState } from "react";
import {
  classifyPartnerError,
  MAX_LICENSED_DOMAINS,
  LICENSED_DOMAIN_MAX_LENGTH,
  normalizeLicensedDomains,
  normalizePartnerCode,
  PARTNER_CONTACT_EMAIL_MAX_LENGTH,
  PARTNER_CONTACT_NAME_MAX_LENGTH,
  PARTNER_NAME_MAX_LENGTH,
  PARTNER_NOTE_MAX_LENGTH,
  PARTNER_PHONE_PATTERN,
  PARTNER_REASON_MAX_LENGTH,
  partnerReportLabel,
  toCreatePartnerDto,
  toUpdatePartnerDto,
  validateLicensedDomains,
  validatePartnerCode,
  type PartnerError,
  type PartnerFormField,
  type PartnerFormValues
} from "../partner.utils";

interface PartnerFormModalProps {
  /** `null`: thêm đại lý mới; có giá trị: sửa thông tin chung (mã không đổi được). */
  partner: Partner | null;
  onClose: () => void;
  onCreated?: (partner: Partner) => void;
}

/** Ô có trong form này: lỗi backend của các ô này hiện ngay dưới ô. */
const FORM_FIELDS = ["code", "name", "licensedDomains", "redistributionNote"] as const;
type FormField = (typeof FORM_FIELDS)[number];

const isFormField = (field: PartnerFormField | undefined): field is FormField =>
  !!field && (FORM_FIELDS as readonly string[]).includes(field);

const toFormValues = (partner: Partner | null): PartnerFormValues => ({
  code: partner?.code ?? "",
  name: partner?.name ?? "",
  contactName: partner?.contactName ?? "",
  contactEmail: partner?.contactEmail ?? "",
  contactPhone: partner?.contactPhone ?? "",
  note: partner?.note ?? "",
  licensedDomains: partner?.licensedDomains ?? [],
  redistributionAllowed: partner?.redistributionAllowed ?? false,
  redistributionNote: partner?.redistributionNote ?? ""
});

/**
 * Thêm / sửa "Thông tin chung" của đại lý. Sửa gửi đủ mọi trường kèm `version` của bản đang mở (khóa lạc quan): nếu
 * người khác vừa lưu, backend trả PARTNER_VERSION_CONFLICT và form yêu cầu tải lại bản mới nhất thay vì ghi đè.
 */
const PartnerFormModal = ({ partner, onClose, onCreated }: PartnerFormModalProps) => {
  const { message } = useAntdApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<PartnerFormValues>();
  const [baseline, setBaseline] = useState<Partner | null>(partner);
  const [error, setError] = useState<PartnerError | null>(null);
  const [reloading, setReloading] = useState(false);
  const createPartner = useCreatePartner();
  const updatePartner = useUpdatePartner();
  const isEdit = !!partner;
  const saving = createPartner.isPending || updatePartner.isPending;
  const name = Form.useWatch("name", form);
  const redistributionAllowed = Form.useWatch("redistributionAllowed", form);

  const reloadLatest = async () => {
    if (!baseline) return;
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey: partnerKeys.detail(baseline.id),
        queryFn: () => partnersApi.getById(baseline.id),
        staleTime: 0
      });
      setBaseline(fresh);
      form.setFieldsValue(toFormValues(fresh));
      setError(null);
      message.info("Đã tải bản mới nhất. Vui lòng kiểm tra lại rồi lưu.");
    } catch (reloadError) {
      setError(classifyPartnerError(reloadError, "Không tải lại được đại lý"));
    } finally {
      setReloading(false);
    }
  };

  const handleError = (saveError: unknown) => {
    const classified = classifyPartnerError(
      saveError,
      isEdit ? "Không lưu được thông tin đại lý" : "Không thêm được đại lý"
    );
    if (isFormField(classified.field)) {
      form.setFields([{ name: classified.field, errors: [classified.message] }]);
      return;
    }
    setError(classified);
  };

  const submit = async (values: PartnerFormValues) => {
    setError(null);
    try {
      if (!baseline) {
        const created = await createPartner.mutateAsync(toCreatePartnerDto(values));
        message.success(`Đã thêm đại lý ${created.name}`);
        onClose();
        onCreated?.(created);
        return;
      }
      await updatePartner.mutateAsync({
        id: baseline.id,
        dto: toUpdatePartnerDto(values, baseline.version)
      });
      message.success("Đã lưu thông tin đại lý");
      onClose();
    } catch (saveError) {
      handleError(saveError);
    }
  };

  return (
    <Modal
      open
      title={isEdit ? `Sửa thông tin đại lý ${partner.code}` : "Thêm đại lý"}
      width={640}
      onCancel={onClose}
      mask={{ closable: false }}
      destroyOnHidden
      okText={isEdit ? "Lưu" : "Thêm đại lý"}
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{ loading: saving, disabled: error?.kind === "versionConflict" }}
      cancelButtonProps={{ disabled: saving }}
    >
      {error && (
        <Alert
          className="mb-3"
          type={error.kind === "versionConflict" ? "warning" : "error"}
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
      <Form<PartnerFormValues>
        form={form}
        layout="vertical"
        requiredMark
        initialValues={toFormValues(partner)}
        onFinish={(values) => void submit(values)}
        disabled={saving}
      >
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item<PartnerFormValues>
            name="code"
            label="Mã đại lý"
            required={!isEdit}
            normalize={(value: string) => normalizePartnerCode(value)}
            rules={
              isEdit
                ? []
                : [
                    {
                      validator: (_, value: string) => {
                        const problem = validatePartnerCode(value);
                        return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
                      }
                    }
                  ]
            }
            extra={
              isEdit
                ? "Mã cố định, không đổi được sau khi tạo."
                : "Chữ in hoa A–Z, số, dấu _ ; bắt đầu bằng chữ; 2–30 ký tự. Không đổi được sau khi tạo."
            }
          >
            <Input placeholder="VD: ZALOPAY" maxLength={30} disabled={isEdit} autoComplete="off" />
          </Form.Item>
          <Form.Item<PartnerFormValues>
            name="name"
            label="Tên đại lý"
            rules={[
              { required: true, whitespace: true, message: "Vui lòng nhập tên đại lý" },
              { max: PARTNER_NAME_MAX_LENGTH, message: `Tối đa ${PARTNER_NAME_MAX_LENGTH} ký tự` }
            ]}
            extra={name?.trim() ? `Báo cáo hiển thị: ${partnerReportLabel(name)}` : undefined}
          >
            <Input placeholder="VD: ZaloPay" maxLength={PARTNER_NAME_MAX_LENGTH} />
          </Form.Item>
          <Form.Item<PartnerFormValues>
            name="contactName"
            label="Người liên hệ"
            rules={[
              {
                max: PARTNER_CONTACT_NAME_MAX_LENGTH,
                message: `Tối đa ${PARTNER_CONTACT_NAME_MAX_LENGTH} ký tự`
              }
            ]}
          >
            <Input placeholder="Họ tên đầu mối kỹ thuật/kinh doanh" />
          </Form.Item>
          <Form.Item<PartnerFormValues>
            name="contactPhone"
            label="Số điện thoại liên hệ"
            rules={[
              {
                pattern: PARTNER_PHONE_PATTERN,
                message: "Số điện thoại 6–30 ký tự: số, khoảng trắng, + ( ) . -"
              }
            ]}
          >
            <Input placeholder="VD: 0901 234 567" maxLength={30} />
          </Form.Item>
          <Form.Item<PartnerFormValues>
            className="sm:col-span-2"
            name="contactEmail"
            label="Email liên hệ"
            rules={[
              { type: "email", message: "Email không hợp lệ" },
              {
                max: PARTNER_CONTACT_EMAIL_MAX_LENGTH,
                message: `Tối đa ${PARTNER_CONTACT_EMAIL_MAX_LENGTH} ký tự`
              }
            ]}
          >
            <Input placeholder="VD: tech@daily.example.vn" />
          </Form.Item>
        </div>

        <section className="mb-4 rounded-lg border border-slate-200 px-3 pt-2 dark:border-app-border">
          <div className="mb-2 flex flex-wrap items-baseline justify-between gap-x-3">
            <h3 className="m-0 text-sm font-semibold">Phạm vi được cấp phép</h3>
            <span className="text-xs text-slate-500 dark:text-slate-400">
              Thông tin quản lý, không phải cơ chế xác thực
            </span>
          </div>
          <Form.Item<PartnerFormValues>
            name="licensedDomains"
            label="Tên miền / ứng dụng được cấp phép"
            normalize={(value: string[] | undefined) => normalizeLicensedDomains(value)}
            rules={[
              {
                validator: (_, value: string[] | undefined) => {
                  const problem = validateLicensedDomains(value);
                  return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
                }
              }
            ]}
            extra={`Gõ rồi nhấn Enter (hoặc dấu phẩy) để thêm; tối đa ${MAX_LICENSED_DOMAINS} mục, mỗi mục ${LICENSED_DOMAIN_MAX_LENGTH} ký tự; trùng lặp tự gộp.`}
          >
            <Select
              mode="tags"
              open={false}
              suffix={null}
              tokenSeparators={[",", ";", "\n"]}
              placeholder="VD: daily.example.vn, Ứng dụng Đại lý (iOS/Android)"
            />
          </Form.Item>
          <Form.Item<PartnerFormValues>
            name="redistributionAllowed"
            label="Cho phép phân phối lại"
            valuePropName="checked"
            extra="Đại lý bán lại dịch vụ cho bên thứ ba: chỉ bật khi NCC đã phê duyệt."
          >
            <Switch checkedChildren="Có" unCheckedChildren="Không" />
          </Form.Item>
          {redistributionAllowed && (
            <Form.Item<PartnerFormValues>
              name="redistributionNote"
              label="Căn cứ phê duyệt phân phối lại"
              rules={[
                { required: true, whitespace: true, message: "Vui lòng nhập căn cứ phê duyệt" },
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
                placeholder="VD: Phụ lục hợp đồng số 02/2026"
              />
            </Form.Item>
          )}
        </section>

        <Form.Item<PartnerFormValues>
          name="note"
          label="Ghi chú"
          className="mb-0"
          rules={[
            { max: PARTNER_NOTE_MAX_LENGTH, message: `Tối đa ${PARTNER_NOTE_MAX_LENGTH} ký tự` }
          ]}
        >
          <Input.TextArea
            rows={3}
            maxLength={PARTNER_NOTE_MAX_LENGTH}
            showCount
            placeholder="Hợp đồng, phạm vi bán, đầu mối đối soát..."
          />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default PartnerFormModal;
