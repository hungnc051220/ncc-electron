import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { FormProps } from "antd";
import { Button, Form, Input } from "antd";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";
import SettingSmartPosLink from "./SettingSmartPosLink";

type FieldType = {
  posName: string;
  posShortName: string;
};

const SettingPos = () => {
  const { message } = useAntdApp();

  const { posName, posShortName, setPos } = useSettingPosStore();
  const { can } = usePermission();
  const canUpdate = can("settings_pos", "update");
  const [form] = Form.useForm<FieldType>();

  const savedValues: FieldType = { posName: posName ?? "", posShortName: posShortName ?? "" };
  const watchedPosName = Form.useWatch("posName", form);
  const watchedPosShortName = Form.useWatch("posShortName", form);
  const isDirty =
    (watchedPosName ?? savedValues.posName) !== savedValues.posName ||
    (watchedPosShortName ?? savedValues.posShortName) !== savedValues.posShortName;

  const onFinish: FormProps<FieldType>["onFinish"] = (values) => {
    const nextPosName = values.posName.trim();
    const nextPosShortName = values.posShortName.trim();
    setPos(nextPosName, nextPosShortName);
    form.setFieldsValue({ posName: nextPosName, posShortName: nextPosShortName });
    message.success("Cấu hình máy POS thành công");
  };

  return (
    <div className="space-y-4 py-1">
      <SettingHeader
        title="Cấu hình máy POS"
        description="Thông tin nhận diện máy POS đang dùng tại quầy."
      />

      <Form<FieldType>
        form={form}
        name="setting-pos"
        initialValues={savedValues}
        onFinish={onFinish}
        autoComplete="off"
        disabled={!canUpdate}
      >
        <SettingCard>
          <SettingRow title="Tên máy POS" description="Tên hiển thị của máy tại quầy." required>
            <Form.Item<FieldType>
              name="posName"
              className="mb-0!"
              rules={[{ required: true, whitespace: true, message: "Nhập tên máy POS" }]}
            >
              <Input aria-label="Tên máy POS" placeholder="Ví dụ: POS Quầy Vé 01" />
            </Form.Item>
          </SettingRow>

          <SettingRow title="Mã máy POS" description="Mã máy ghi trên đơn hàng." required>
            <Form.Item<FieldType>
              name="posShortName"
              className="mb-0!"
              rules={[{ required: true, whitespace: true, message: "Nhập mã máy POS" }]}
            >
              <Input aria-label="Mã máy POS" placeholder="Ví dụ: QV01" />
            </Form.Item>
          </SettingRow>
        </SettingCard>

        <SettingActions>
          <Button onClick={() => form.resetFields()} disabled={!canUpdate || !isDirty}>
            Hủy thay đổi
          </Button>
          <Button type="primary" htmlType="submit" disabled={!canUpdate || !isDirty}>
            Lưu cấu hình
          </Button>
        </SettingActions>
      </Form>

      <SettingSmartPosLink />
    </div>
  );
};

export default SettingPos;
