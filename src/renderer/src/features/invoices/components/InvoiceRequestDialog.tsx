import type { InvoiceDto } from "@renderer/api/invoice.api";
import { useCreateInvoice } from "@renderer/hooks/invoices/useCreateInvoice";
import { useLatestInvoiceBuyer } from "@renderer/hooks/invoices/useLatestInvoiceBuyer";
import { useOrderDetail } from "@renderer/hooks/orders/useOrderDetail";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import type { InvoiceIssueMode, InvoiceProps } from "@shared/types";
import type { FormProps } from "antd";
import { Form, Input, Modal, Radio } from "antd";
import { useEffect } from "react";
import { findTaxCodeProblem, ISSUE_MODE_LABELS, normalizeTaxCode } from "../invoiceRequest.utils";

interface InvoiceRequestDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  orderId: number;
}

interface FormValues {
  issueMode: InvoiceIssueMode;
  invoiceType: InvoiceProps["invoiceType"];
  partyA?: string;
  taxCode?: string;
  address?: string;
  email?: string;
  phoneNumber?: string;
  representative?: string;
  citizenId?: string;
  note?: string;
}

const INITIAL_VALUES: FormValues = { issueMode: "now", invoiceType: "business" };

const optional = (value?: string | null) => value?.trim() || undefined;

/** Bỏ trường trống: backend coi chuỗi rỗng là giá trị sai (vd. email), không phải "không nhập". */
const toInvoiceDto = (orderId: number, values: FormValues): InvoiceDto => ({
  orderId,
  issueMode: values.issueMode,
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

/**
 * "Lấy hóa đơn" tại quầy, mở sau khi đơn đã thanh toán. Xuất ngay: cron gửi Viettel trong khoảng 1 phút;
 * xuất sau: yêu cầu nằm ở tab "Chờ xuất" cho kế toán.
 */
const InvoiceRequestDialog = ({ open, onOpenChange, orderId }: InvoiceRequestDialogProps) => {
  const { message, modal } = useAntdApp();
  const [form] = Form.useForm<FormValues>();
  const createInvoice = useCreateInvoice();

  // Đơn của khách lẻ không có customerId, nên không điền sẵn thông tin của người khác.
  const { data: orderDetail } = useOrderDetail(orderId);
  const { data: latestBuyer } = useLatestInvoiceBuyer(orderDetail?.order?.customerId);

  const issueMode = Form.useWatch("issueMode", form) ?? INITIAL_VALUES.issueMode;
  const invoiceType = Form.useWatch("invoiceType", form) ?? INITIAL_VALUES.invoiceType;
  const isNow = issueMode === "now";
  const isBusiness = invoiceType === "business";

  useEffect(() => {
    // Thu ngân đã bắt đầu nhập thì không ghi đè.
    if (!latestBuyer || form.isFieldsTouched()) return;

    form.setFieldsValue({
      invoiceType: latestBuyer.invoiceType === "personal" ? "personal" : "business",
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
    if (changed.invoiceType) {
      // Tên và MST của đơn vị không dùng cho cá nhân (và ngược lại): giữ lại sẽ in sai ô trên hóa đơn.
      form.setFieldsValue({ partyA: undefined, taxCode: undefined });
    }
    if (changed.invoiceType || changed.issueMode) {
      // Trường bắt buộc thay đổi theo lựa chọn: xóa báo lỗi cũ, kiểm lại khi bấm Lưu.
      form.setFields(
        (["partyA", "taxCode", "address", "email"] as const).map((name) => ({ name, errors: [] }))
      );
    }
  };

  const handleCancel = () => {
    modal.confirm({
      title: "Đơn này chưa có hóa đơn",
      content:
        "Nếu đóng, hệ thống không tự xuất hóa đơn cho đơn này và kế toán không thấy yêu cầu. Nếu khách chưa đủ thông tin, hãy chọn Xuất sau.",
      okText: "Nhập tiếp",
      cancelText: "Vẫn đóng",
      onCancel: () => onOpenChange(false)
    });
  };

  const onFinish: FormProps<FormValues>["onFinish"] = (values) => {
    createInvoice.mutate(toInvoiceDto(orderId, values), {
      onSuccess: () => {
        message.success(
          values.issueMode === "now"
            ? "Đã gửi xuất hóa đơn. Kết quả có sau khoảng 1 phút."
            : 'Đã lưu yêu cầu vào danh sách "Chờ xuất" cho kế toán.'
        );
        onOpenChange(false);
      },
      onError: (error: unknown) => {
        message.error(getApiErrorMessage(error, "Lưu thông tin hóa đơn thất bại"));
      }
    });
  };

  return (
    <Modal
      open={open}
      title={`Lấy hóa đơn điện tử - đơn ${orderId}`}
      okText={isNow ? "Xuất hóa đơn" : "Lưu"}
      cancelText="Đóng"
      onOk={() => form.submit()}
      onCancel={handleCancel}
      okButtonProps={{ loading: createInvoice.isPending }}
      cancelButtonProps={{ disabled: createInvoice.isPending }}
      closable={!createInvoice.isPending}
      keyboard={!createInvoice.isPending}
      width={640}
      style={{ top: 20 }}
      mask={{ closable: false }}
    >
      <Form
        form={form}
        layout="vertical"
        initialValues={INITIAL_VALUES}
        onValuesChange={handleValuesChange}
        onFinish={onFinish}
      >
        <div className="grid grid-cols-2 gap-x-4">
          <Form.Item<FormValues>
            name="issueMode"
            label="Thời điểm xuất"
            extra={
              isNow
                ? "Kiểm tra kỹ với khách: hóa đơn đã xuất không sửa được."
                : "Có thể thiếu thông tin, kế toán bổ sung rồi xuất."
            }
          >
            <Radio.Group
              optionType="button"
              buttonStyle="solid"
              options={[
                { value: "now", label: ISSUE_MODE_LABELS.now },
                { value: "later", label: ISSUE_MODE_LABELS.later }
              ]}
            />
          </Form.Item>
          <Form.Item<FormValues> name="invoiceType" label="Loại hóa đơn">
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
            // Backend bắt buộc tên ở cả hai chế độ.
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
                required: isNow && isBusiness,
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
                required: isNow && isBusiness,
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
              { required: isNow, message: "Vui lòng nhập email nhận hóa đơn" },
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
