import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { VnpaySposPaymentType, VnpaySposTerminal } from "@shared/types";
import { Button, Checkbox, Drawer, Form, Input, Switch } from "antd";
import { useState } from "react";
import {
  getSmartPosAdminErrorMessage,
  NCC_TERMINAL_CODE_PATTERN,
  PAYMENT_TYPE_LABEL,
  PAYMENT_TYPE_ORDER,
  POS_SHORT_NAME_PATTERN,
  VNPAY_CODE_PATTERN
} from "../smartPosTerminals.utils";

type FormValues = {
  terminalCode: string;
  terminalName: string;
  merchantId: string;
  terminalId: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  posShortName?: string;
  isActive: boolean;
};

interface SmartPosTerminalDrawerProps {
  /** null = thêm mới. */
  terminal: VnpaySposTerminal | null;
  existingCodes: string[];
  onClose: () => void;
  onSaved: (saved: VnpaySposTerminal, isNew: boolean) => void;
}

/** Mã không chứa khoảng trắng: bỏ ngay khi nhập (dán từ bảng VNPay hay kèm dấu cách). */
const trimCode = (value?: string) => value?.trim() ?? "";

const initialValues = (terminal: VnpaySposTerminal | null): FormValues => ({
  terminalCode: terminal?.terminalCode ?? "",
  terminalName: terminal?.terminalName ?? "",
  merchantId: terminal?.merchantId ?? "",
  terminalId: terminal?.terminalId ?? "",
  supportedPaymentTypes: terminal?.supportedPaymentTypes ?? [...PAYMENT_TYPE_ORDER],
  posShortName: terminal?.posShortName ?? "",
  isActive: terminal?.isActive ?? true
});

/** Thêm / sửa một máy SmartPOS (`PUT terminals/{code}`, upsert). Mã NCC không sửa được sau khi tạo. */
const SmartPosTerminalDrawer = ({
  terminal,
  existingCodes,
  onClose,
  onSaved
}: SmartPosTerminalDrawerProps) => {
  const { message, modal } = useAntdApp();
  const [form] = Form.useForm<FormValues>();
  const [saving, setSaving] = useState(false);
  const isNew = !terminal;
  /** Mã máy POS của máy tính đang dùng: quản trị viên đứng tại quầy gán nhanh không gõ tay. */
  const currentPosShortName = useSettingPosStore((state) => state.posShortName)?.trim() || "";
  const formPosShortName = Form.useWatch("posShortName", form);

  const save = async (values: FormValues) => {
    setSaving(true);
    try {
      const code = values.terminalCode.trim();
      const saved = await vnpaySposApi.upsertTerminal(code, {
        terminalName: values.terminalName.trim(),
        posShortName: values.posShortName?.trim() || null,
        merchantId: values.merchantId.trim(),
        terminalId: values.terminalId.trim(),
        supportedPaymentTypes: PAYMENT_TYPE_ORDER.filter((type) =>
          values.supportedPaymentTypes.includes(type)
        ),
        isActive: values.isActive
      });
      message.success(isNew ? "Thêm SmartPOS thành công" : "Cập nhật SmartPOS thành công");
      onSaved(saved, isNew);
    } catch (error) {
      message.error(getSmartPosAdminErrorMessage(error, "Lưu SmartPOS thất bại"));
    } finally {
      setSaving(false);
    }
  };

  // API là upsert: thêm mới trùng mã có sẵn sẽ ghi đè máy đó → hỏi lại trước.
  const onFinish = (values: FormValues) => {
    if (!isNew || !existingCodes.includes(values.terminalCode.trim())) return void save(values);
    modal.confirm({
      title: "Mã SmartPOS đã tồn tại",
      content: `Máy ${values.terminalCode.trim()} đã có. Cập nhật máy hiện có bằng thông tin vừa nhập?`,
      okText: "Cập nhật máy hiện có",
      cancelText: "Quay lại",
      onOk: () => save(values)
    });
  };

  return (
    <Drawer
      open
      width={480}
      title={isNew ? "Thêm SmartPOS" : `Sửa SmartPOS ${terminal.terminalCode}`}
      maskClosable={!saving}
      onClose={onClose}
      footer={
        <div className="flex justify-end gap-2">
          <Button onClick={onClose} disabled={saving}>
            Hủy
          </Button>
          <Button type="primary" loading={saving} onClick={() => form.submit()}>
            Lưu
          </Button>
        </div>
      }
    >
      <Form<FormValues>
        form={form}
        layout="vertical"
        name="smartpos-terminal"
        initialValues={initialValues(terminal)}
        onFinish={onFinish}
        disabled={saving}
      >
        <Form.Item<FormValues>
          name="terminalCode"
          normalize={trimCode}
          label="Mã SmartPOS (NCC)"
          extra="Mã do rạp tự đặt, dùng khi cài đặt trên máy SmartPOS."
          rules={[
            { required: true, message: "Nhập mã SmartPOS" },
            {
              pattern: NCC_TERMINAL_CODE_PATTERN,
              message: "Chỉ dùng chữ, số, - và _ (tối đa 50 ký tự)"
            }
          ]}
        >
          <Input disabled={!isNew} placeholder="SPOS-Q3" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="terminalName"
          label="Tên máy"
          extra="Gợi ý: ghi kèm 4 số cuối số seri máy."
          rules={[
            { required: true, whitespace: true, message: "Nhập tên máy" },
            { max: 100, message: "Tối đa 100 ký tự" }
          ]}
        >
          <Input placeholder="SmartPOS Quầy 3 (seri …1234)" />
        </Form.Item>
        <Form.Item<FormValues>
          name="merchantId"
          normalize={trimCode}
          label="Merchant Code (VNPay)"
          extra="Mã đơn vị do VNPay cung cấp."
          rules={[
            { required: true, message: "Nhập Merchant Code" },
            { pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }
          ]}
        >
          <Input placeholder="Nhập Merchant Code do VNPay cấp" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="terminalId"
          normalize={trimCode}
          label="Terminal Code (VNPay)"
          extra="Mã của máy SmartPOS do VNPay cung cấp."
          rules={[
            { required: true, message: "Nhập Terminal Code" },
            { pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }
          ]}
        >
          <Input placeholder="Nhập Terminal Code do VNPay cấp" autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="supportedPaymentTypes"
          label="Hình thức thanh toán"
          extra="Chỉ chọn hình thức VNPay đã bật cho máy."
          rules={[{ required: true, type: "array", min: 1, message: "Chọn ít nhất một hình thức" }]}
        >
          <Checkbox.Group
            options={PAYMENT_TYPE_ORDER.map((value) => ({
              value,
              label: PAYMENT_TYPE_LABEL[value]
            }))}
          />
        </Form.Item>
        <Form.Item<FormValues>
          name="posShortName"
          normalize={trimCode}
          label="Máy bán vé (Mã máy POS)"
          extra={
            <>
              Nhập đúng Mã máy POS trong Cài đặt của máy bán vé (ví dụ SPOSQA). Để trống nếu chưa
              gắn. Mỗi máy bán vé gắn tối đa một SmartPOS.
              {currentPosShortName && formPosShortName !== currentPosShortName && (
                <div>
                  <Button
                    type="link"
                    size="small"
                    className="h-auto! p-0!"
                    onClick={() => form.setFieldValue("posShortName", currentPosShortName)}
                  >
                    Dùng mã của máy này: {currentPosShortName}
                  </Button>
                </div>
              )}
            </>
          }
          rules={[{ pattern: POS_SHORT_NAME_PATTERN, message: "Mã máy POS không hợp lệ" }]}
        >
          <Input placeholder="M3" allowClear autoComplete="off" />
        </Form.Item>
        <Form.Item<FormValues>
          name="isActive"
          label="Bật"
          valuePropName="checked"
          extra="Tắt: máy không nhận yêu cầu thanh toán mới."
        >
          <Switch aria-label="Bật SmartPOS" />
        </Form.Item>
      </Form>
    </Drawer>
  );
};

export default SmartPosTerminalDrawer;
