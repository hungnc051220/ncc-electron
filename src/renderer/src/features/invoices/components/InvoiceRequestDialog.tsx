import type { InvoiceRequestDto } from "@renderer/api/invoice.api";
import { useLatestInvoiceBuyer } from "@renderer/hooks/invoices/useLatestInvoiceBuyer";
import type { InvoiceCustomerDisplayData, InvoiceProps } from "@shared/types";
import type { FormProps } from "antd";
import { Form, Input, Modal, Radio } from "antd";
import { useEffect } from "react";
import { findTaxCodeProblem, normalizeTaxCode } from "../invoiceRequest.utils";

interface InvoiceRequestDialogProps {
  open: boolean;
  /** Khách thẻ đã chọn: điền sẵn từ lần lấy hóa đơn gần nhất. Khách lẻ để trống. */
  customerId?: number;
  /** Thông tin đã nhập của lần bán này (mở lại để sửa). */
  initialRequest?: InvoiceRequestDto | null;
  onCancel: () => void;
  onConfirm: (request: InvoiceRequestDto) => void;
}

type FormValues = Omit<InvoiceRequestDto, "issueMode">;

const INITIAL_VALUES: FormValues = { invoiceType: "business" };

const optional = (value?: string | null) => value?.trim() || undefined;

/** Bỏ trường trống: backend coi chuỗi rỗng là giá trị sai (vd. email), không phải "không nhập". */
const toInvoiceRequest = (values: FormValues): InvoiceRequestDto => ({
  issueMode: "now",
  invoiceType: values.invoiceType,
  partyA: optional(values.partyA),
  taxCode: optional(normalizeTaxCode(values.taxCode)),
  address: optional(values.address),
  email: optional(values.email),
  phoneNumber: optional(values.phoneNumber),
  representative: optional(values.representative),
  citizenId: optional(values.citizenId),
  note: optional(values.note)
});

const toInvoiceType = (value?: string | null): InvoiceProps["invoiceType"] =>
  value === "personal" ? "personal" : "business";

/** Thời gian chờ thu ngân ngừng gõ rồi mới gửi sang màn hình khách. */
export const CUSTOMER_DISPLAY_DELAY_MS = 200;

/** Những gì khách thấy trên màn hình phụ: như sẽ gửi đi (đã bỏ khoảng trắng), trừ ghi chú cho kế toán. */
export const toCustomerDisplay = (values: Partial<FormValues>): InvoiceCustomerDisplayData => {
  const request = toInvoiceRequest({ ...values, invoiceType: toInvoiceType(values.invoiceType) });
  const business = request.invoiceType === "business";
  return {
    kind: "invoice",
    invoiceType: business ? "business" : "personal",
    partyA: request.partyA,
    taxCode: request.taxCode,
    address: business ? request.address : undefined,
    email: request.email,
    phoneNumber: request.phoneNumber,
    representative: business ? request.representative : undefined,
    citizenId: business ? undefined : request.citizenId
  };
};

/**
 * "Lấy hóa đơn" tại quầy, nhập trước khi thu tiền: thông tin đi kèm đơn nên hóa đơn luôn được xuất ngay sau
 * khi thanh toán, không có đơn nào bị bỏ sót hóa đơn vì form chưa lưu.
 */
const InvoiceRequestDialog = ({
  open,
  customerId,
  initialRequest,
  onCancel,
  onConfirm
}: InvoiceRequestDialogProps) => {
  const [form] = Form.useForm<FormValues>();
  const { data: latestBuyer } = useLatestInvoiceBuyer(initialRequest ? undefined : customerId);

  const invoiceType = Form.useWatch("invoiceType", form) ?? INITIAL_VALUES.invoiceType;
  const isBusiness = invoiceType === "business";
  const watchedValues = Form.useWatch([], { form, preserve: true }) as
    | Partial<FormValues>
    | undefined;

  // Màn hình khách hiện thông tin đang nhập để khách tự kiểm tra; đóng form thì trả màn hình khách về sơ đồ ghế.
  useEffect(() => {
    if (!open || !watchedValues) return;
    const timer = setTimeout(
      () => window.api?.sendQrOpen(toCustomerDisplay(watchedValues)),
      CUSTOMER_DISPLAY_DELAY_MS
    );
    return () => clearTimeout(timer);
  }, [open, watchedValues]);

  useEffect(() => {
    if (!open) return;
    return () => window.api?.sendQrClose();
  }, [open]);

  useEffect(() => {
    // Thu ngân đã bắt đầu nhập thì không ghi đè.
    if (!latestBuyer || form.isFieldsTouched()) return;

    form.setFieldsValue({
      invoiceType: toInvoiceType(latestBuyer.invoiceType),
      partyA: optional(latestBuyer.partyA),
      taxCode: optional(latestBuyer.taxCode),
      address: optional(latestBuyer.address),
      email: optional(latestBuyer.email),
      phoneNumber: optional(latestBuyer.phoneNumber),
      representative: optional(latestBuyer.representative),
      citizenId: optional(latestBuyer.citizenId)
    });
  }, [form, latestBuyer]);

  const handleValuesChange = (changed: Partial<FormValues>) => {
    if (!changed.invoiceType) return;
    // Tên và MST của đơn vị không dùng cho cá nhân (và ngược lại): giữ lại sẽ in sai ô trên hóa đơn.
    form.setFieldsValue({ partyA: undefined, taxCode: undefined });
    // Trường bắt buộc thay đổi theo loại: xóa báo lỗi cũ, kiểm lại khi bấm Lưu.
    form.setFields(
      (["partyA", "taxCode", "address", "email"] as const).map((name) => ({ name, errors: [] }))
    );
  };

  const onFinish: FormProps<FormValues>["onFinish"] = (values) =>
    onConfirm(toInvoiceRequest(values));

  return (
    <Modal
      open={open}
      title="Lấy hóa đơn điện tử"
      okText="Lưu thông tin"
      cancelText="Không lấy hóa đơn"
      onOk={() => form.submit()}
      onCancel={onCancel}
      width={640}
      style={{ top: 20 }}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={initialRequest ?? INITIAL_VALUES}
        onValuesChange={handleValuesChange}
        onFinish={onFinish}
      >
        <p className="mb-3 text-sm text-slate-600 dark:text-stone-300">
          Nhập trước khi thu tiền và kiểm tra kỹ với khách: hóa đơn tự xuất ngay sau khi thanh toán,
          đã xuất thì không sửa được. Khách chưa đủ thông tin thì chọn &quot;Không lấy hóa
          đơn&quot;.
        </p>
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item<FormValues> name="invoiceType" label="Loại hóa đơn" className="col-span-2">
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              options={[
                { value: "business", label: "Đơn vị" },
                { value: "personal", label: "Cá nhân" }
              ]}
            />
          </Form.Item>
          <Form.Item<FormValues>
            name="partyA"
            label={isBusiness ? "Tên đơn vị" : "Họ tên người mua"}
            rules={[
              {
                required: true,
                whitespace: true,
                message: isBusiness ? "Vui lòng nhập tên đơn vị" : "Vui lòng nhập họ tên người mua"
              }
            ]}
          >
            <Input maxLength={500} />
          </Form.Item>
          <Form.Item<FormValues>
            name="taxCode"
            label="Mã số thuế"
            validateTrigger="onBlur"
            rules={[
              {
                required: isBusiness,
                whitespace: true,
                message: "Vui lòng nhập mã số thuế"
              },
              {
                validator: (_, taxCode: string) => {
                  const problem = findTaxCodeProblem({ invoiceType, taxCode });
                  return problem ? Promise.reject(new Error(problem)) : Promise.resolve();
                }
              }
            ]}
          >
            <Input maxLength={100} placeholder={isBusiness ? "10 số hoặc 10-3 số" : "Nếu có"} />
          </Form.Item>
          <Form.Item<FormValues>
            name="address"
            label="Địa chỉ"
            rules={[
              {
                required: isBusiness,
                whitespace: true,
                message: "Vui lòng nhập địa chỉ đơn vị"
              }
            ]}
          >
            <Input maxLength={500} />
          </Form.Item>
          <Form.Item<FormValues>
            name="email"
            label="Email nhận hóa đơn"
            validateTrigger="onBlur"
            normalize={(value?: string) => value?.trim()}
            rules={[
              { required: true, message: "Vui lòng nhập email nhận hóa đơn" },
              { type: "email", message: "Email không hợp lệ" }
            ]}
          >
            <Input maxLength={200} />
          </Form.Item>
          <Form.Item<FormValues> name="phoneNumber" label="Số điện thoại">
            <Input maxLength={50} />
          </Form.Item>
          {isBusiness ? (
            <Form.Item<FormValues> name="representative" label="Người mua hàng / đại diện">
              <Input maxLength={255} />
            </Form.Item>
          ) : (
            <Form.Item<FormValues> name="citizenId" label="Số căn cước công dân">
              <Input maxLength={50} />
            </Form.Item>
          )}
          <Form.Item<FormValues> name="note" label="Ghi chú cho kế toán" className="col-span-2">
            <Input maxLength={2000} />
          </Form.Item>
        </div>
      </Form>
    </Modal>
  );
};

export default InvoiceRequestDialog;
