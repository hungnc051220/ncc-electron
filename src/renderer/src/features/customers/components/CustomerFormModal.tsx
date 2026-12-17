import { customersApi } from "@renderer/api/customers.api";
import { customerKeys } from "@renderer/hooks/customers/keys";
import {
  useCreateCustomer,
  useUpdateCustomer
} from "@renderer/hooks/customers/useCustomerMutations";
import { useCustomerDuplicates } from "@renderer/hooks/customers/useCustomers";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useDebounce } from "@renderer/hooks/useDebounce";
import type { CustomerDuplicate, MemberCustomer } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import { Alert, Button, DatePicker, Form, Input, Modal, Radio } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import {
  classifyCustomerError,
  hasCustomerChanges,
  isValidEmail,
  isValidIdCard,
  isValidPhone,
  normalizePhone,
  toCreateCustomerDto,
  toCustomerFormValues,
  toUpdateCustomerDto,
  type CustomerError,
  type CustomerFormValues
} from "../customer.utils";

interface CustomerFormModalProps {
  /** `null`: thêm khách hàng mới. */
  customer: MemberCustomer | null;
  onClose: () => void;
  onSaved?: (customer: MemberCustomer) => void;
  /** Mở hồ sơ đang dùng cùng SĐT, email hoặc CCCD; không có quyền xem chi tiết thì không truyền. */
  onOpenCustomer?: (id: number) => void;
}

const DUPLICATE_FIELD_LABEL: Record<CustomerDuplicate["field"], string> = {
  phone: "Số điện thoại",
  email: "Email",
  idCard: "Số CCCD"
};

const SEX_OPTIONS = [
  { value: true, label: "Nam" },
  { value: false, label: "Nữ" },
  { value: null, label: "Chưa rõ" }
];

const checkWhenFilled =
  (isValid: (value: string) => boolean, message: string) =>
  (_: unknown, value?: string): Promise<void> =>
    !value?.trim() || isValid(value) ? Promise.resolve() : Promise.reject(new Error(message));

/**
 * Thêm hoặc sửa hồ sơ khách hàng. SĐT đứng đầu để thấy ngay khách đã có hồ sơ. Khách mới luôn là MEMBER, mã thẻ do
 * hệ thống cấp. Khi sửa chỉ gửi ô đã đổi kèm `revision`; hồ sơ vừa được người khác lưu thì phải tải lại, không ghi đè.
 */
const CustomerFormModal = ({
  customer,
  onClose,
  onSaved,
  onOpenCustomer
}: CustomerFormModalProps) => {
  const { message, modal } = useAntdApp();
  const queryClient = useQueryClient();
  const [form] = Form.useForm<CustomerFormValues>();
  const [baseline, setBaseline] = useState(customer);
  const [error, setError] = useState<CustomerError | null>(null);
  const [reloading, setReloading] = useState(false);
  const createCustomer = useCreateCustomer();
  const updateCustomer = useUpdateCustomer();
  const saving = createCustomer.isPending || updateCustomer.isPending;

  /** Dữ liệu cũ có ô trống hoặc sai định dạng: ô nhân viên không đụng tới thì không chặn việc sửa ô khác. */
  const original = baseline && toCustomerFormValues(baseline);
  const isUnchanged = (field: "phone" | "email" | "idCard", value: string | undefined) =>
    original !== null && (value ?? "").trim() === original[field].trim();
  const checkChanged =
    (field: "phone" | "email" | "idCard", isValid: (value: string) => boolean, text: string) =>
    (_: unknown, value: string | undefined) =>
      isUnchanged(field, value)
        ? Promise.resolve()
        : checkWhenFilled(isValid, text)(_, value ?? "");

  const typed = useDebounce(
    {
      phone: Form.useWatch("phone", form) ?? "",
      email: Form.useWatch("email", form) ?? "",
      idCard: Form.useWatch("idCard", form) ?? ""
    },
    500
  );
  const duplicates = useCustomerDuplicates({
    phone: isValidPhone(typed.phone) ? normalizePhone(typed.phone) : undefined,
    email: isValidEmail(typed.email) ? typed.email.trim() : undefined,
    idCard: isValidIdCard(typed.idCard) ? typed.idCard.trim() : undefined,
    exceptId: baseline?.id
  });

  const close = () => {
    if (!form.isFieldsTouched()) return onClose();
    modal.confirm({
      title: "Đóng mà không lưu?",
      content: "Thông tin vừa nhập sẽ mất.",
      okText: "Đóng",
      cancelText: "Tiếp tục nhập",
      onOk: onClose
    });
    return undefined;
  };

  const reloadLatest = async () => {
    if (!baseline) return;
    setReloading(true);
    try {
      const fresh = await queryClient.fetchQuery({
        queryKey: customerKeys.detail(baseline.id),
        queryFn: () => customersApi.getById(baseline.id),
        staleTime: 0
      });
      setBaseline(fresh);
      form.setFieldsValue(toCustomerFormValues(fresh));
      setError(null);
      message.info("Đã tải bản mới nhất. Vui lòng kiểm tra lại rồi lưu.");
    } catch (reloadError) {
      setError(classifyCustomerError(reloadError, "Không tải lại được khách hàng"));
    } finally {
      setReloading(false);
    }
  };

  const save = (values: CustomerFormValues) => {
    if (!baseline) return createCustomer.mutateAsync(toCreateCustomerDto(values));
    const dto = toUpdateCustomerDto(values, baseline);
    return hasCustomerChanges(dto)
      ? updateCustomer.mutateAsync({ id: baseline.id, dto })
      : Promise.resolve(baseline);
  };

  const submit = async (values: CustomerFormValues) => {
    setError(null);
    try {
      const saved = await save(values);
      message.success(
        baseline ? "Đã lưu hồ sơ khách hàng" : `Đã thêm khách hàng ${saved.fullName}`
      );
      onClose();
      onSaved?.(saved);
    } catch (saveError) {
      const classified = classifyCustomerError(
        saveError,
        baseline ? "Không lưu được hồ sơ" : "Không thêm được khách hàng"
      );
      if (classified.field) {
        form.setFields([{ name: classified.field, errors: [classified.message] }]);
        form.scrollToField(classified.field);
      } else setError(classified);
    }
  };

  return (
    <Modal
      open
      title={baseline ? `Sửa hồ sơ ${baseline.fullName}` : "Thêm khách hàng"}
      width={640}
      onCancel={close}
      mask={{ closable: false }}
      destroyOnHidden
      okText={baseline ? "Lưu" : "Thêm khách hàng"}
      cancelText="Hủy"
      onOk={() => form.submit()}
      okButtonProps={{ loading: saving, disabled: error?.kind === "changed" }}
      cancelButtonProps={{ disabled: saving }}
    >
      {error && (
        <Alert
          className="mb-3!"
          type={error.kind === "changed" ? "warning" : "error"}
          showIcon
          title={error.message}
          action={
            error.kind === "changed" ? (
              <Button size="small" loading={reloading} onClick={() => void reloadLatest()}>
                Tải lại bản mới nhất
              </Button>
            ) : undefined
          }
        />
      )}
      {duplicates.data?.map((duplicate) => (
        <Alert
          key={`${duplicate.field}-${duplicate.id}`}
          className="mb-3!"
          type="warning"
          showIcon
          title={`${DUPLICATE_FIELD_LABEL[duplicate.field]} này đang là của ${duplicate.fullName}${duplicate.tier ? ` (${duplicate.tier})` : ""}`}
          action={
            onOpenCustomer && (
              <Button size="small" onClick={() => onOpenCustomer(duplicate.id)}>
                Mở hồ sơ
              </Button>
            )
          }
        />
      ))}
      <Form<CustomerFormValues>
        form={form}
        layout="vertical"
        initialValues={toCustomerFormValues(customer)}
        onFinish={(values) => void submit(values)}
        disabled={saving}
        scrollToFirstError
      >
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          <Form.Item<CustomerFormValues>
            name="phone"
            label="Số điện thoại"
            required={!original || !!original.phone}
            rules={[
              {
                validator: (_, value: string | undefined) =>
                  value?.trim() || isUnchanged("phone", value)
                    ? Promise.resolve()
                    : Promise.reject(new Error("Vui lòng nhập số điện thoại"))
              },
              { validator: checkChanged("phone", isValidPhone, "Số điện thoại không hợp lệ") }
            ]}
          >
            <Input
              autoFocus={!customer}
              placeholder="Nhập số điện thoại"
              inputMode="tel"
              maxLength={20}
              autoComplete="off"
            />
          </Form.Item>
          <Form.Item<CustomerFormValues>
            name="fullName"
            label="Họ và tên"
            rules={[{ required: true, whitespace: true, message: "Vui lòng nhập họ và tên" }]}
          >
            <Input placeholder="Nhập họ và tên" maxLength={200} autoComplete="off" />
          </Form.Item>
          <Form.Item<CustomerFormValues>
            name="email"
            label="Email"
            rules={[{ validator: checkChanged("email", isValidEmail, "Email không hợp lệ") }]}
            extra={baseline ? undefined : "Cần có để khách đăng nhập Website/App"}
          >
            <Input placeholder="Nhập email" inputMode="email" maxLength={254} autoComplete="off" />
          </Form.Item>
          <Form.Item<CustomerFormValues> name="birthDay" label="Ngày sinh">
            <DatePicker
              className="w-full"
              format={["DD/MM/YYYY", "DDMMYYYY"]}
              placeholder="DD/MM/YYYY"
              maxDate={dayjs()}
            />
          </Form.Item>
          <Form.Item<CustomerFormValues>
            name="idCard"
            label="Số CCCD"
            rules={[{ validator: checkChanged("idCard", isValidIdCard, "Số CCCD không hợp lệ") }]}
          >
            <Input placeholder="Nhập số CCCD" maxLength={20} autoComplete="off" />
          </Form.Item>
          <Form.Item<CustomerFormValues> name="studentIdCard" label="Mã HSSV">
            <Input placeholder="Nhập mã HSSV" maxLength={100} autoComplete="off" />
          </Form.Item>
        </div>
        <Form.Item<CustomerFormValues> name="address" label="Địa chỉ">
          <Input placeholder="Nhập địa chỉ" maxLength={500} autoComplete="off" />
        </Form.Item>
        <Form.Item<CustomerFormValues> name="sex" label="Giới tính" className="mb-0!">
          <Radio.Group options={SEX_OPTIONS} />
        </Form.Item>
      </Form>
    </Modal>
  );
};

export default CustomerFormModal;
