import { ReloadOutlined } from "@ant-design/icons";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePrinterStore } from "@renderer/store/printer.store";
import type { FormProps } from "antd";
import { Button, Form, Select, Typography } from "antd";
import { useEffect } from "react";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";

type FieldType = {
  printerName: string;
};

const { Text } = Typography;

const SettingPrinter = () => {
  const { message } = useAntdApp();

  const [form] = Form.useForm<FieldType>();
  const { printers, selectedPrinter, setSelectedPrinter, fetchPrinters, loading } =
    usePrinterStore();
  const watchedPrinterName = Form.useWatch("printerName", form);
  const isDirty = (watchedPrinterName ?? selectedPrinter) !== selectedPrinter;

  useEffect(() => {
    void fetchPrinters();
  }, [fetchPrinters]);

  useEffect(() => {
    form.setFieldsValue({ printerName: selectedPrinter });
  }, [form, selectedPrinter]);

  const onFinish: FormProps<FieldType>["onFinish"] = (values) => {
    setSelectedPrinter(values.printerName);
    message.success("Cấu hình máy in mặc định thành công");
  };

  const printerOptions = printers.map((printer) => ({
    label: printer.displayName || printer.name,
    value: printer.name
  }));

  return (
    <div className="space-y-4 py-1">
      <SettingHeader
        title="Cấu hình máy in"
        description="Máy in dùng để in vé trên máy này."
        extra={
          <Button icon={<ReloadOutlined />} loading={loading} onClick={() => void fetchPrinters()}>
            Quét lại
          </Button>
        }
      />

      <Form<FieldType>
        form={form}
        name="setting-printer"
        initialValues={{ printerName: selectedPrinter }}
        onFinish={onFinish}
        autoComplete="off"
      >
        <SettingCard>
          <SettingRow
            title="Máy in mặc định"
            description="Máy in vé tại quầy và vé online."
            required
          >
            <Form.Item<FieldType>
              name="printerName"
              className="mb-0!"
              rules={[{ required: true, message: "Chọn máy in mặc định" }]}
            >
              <Select
                aria-label="Máy in mặc định"
                loading={loading}
                options={printerOptions}
                placeholder="Chọn máy in mặc định"
                showSearch={{ optionFilterProp: "label" }}
                notFoundContent={loading ? "Đang tải danh sách máy in..." : "Không có máy in nào"}
              />
            </Form.Item>
          </SettingRow>

          <SettingRow title="Thiết bị khả dụng" description="Máy in đang kết nối với máy này.">
            {loading ? (
              <Text type="secondary">Đang tải...</Text>
            ) : printers.length > 0 ? (
              <Text>{printers.length} máy in</Text>
            ) : (
              <Text type="warning">Chưa tìm thấy máy in nào</Text>
            )}
          </SettingRow>
        </SettingCard>

        <SettingActions>
          <Button onClick={() => form.resetFields()} disabled={!isDirty}>
            Hủy thay đổi
          </Button>
          <Button
            type="primary"
            htmlType="submit"
            disabled={printerOptions.length === 0 || !isDirty}
          >
            Lưu cấu hình
          </Button>
        </SettingActions>
      </Form>
    </div>
  );
};

export default SettingPrinter;
