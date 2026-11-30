import { UndoOutlined } from "@ant-design/icons";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import {
  DEFAULT_BRANCH_SETTINGS,
  useSettingBranchStore
} from "@renderer/store/settingBranch.store";
import type { FormProps } from "antd";
import { Button, Form, Input, Typography } from "antd";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";

type FieldType = {
  cinemaName: string;
  address: string;
};

const { Text } = Typography;

const SettingBranch = () => {
  const { message } = useAntdApp();

  const { cinemaName, address, setBranch } = useSettingBranchStore();
  const { can } = usePermission();
  const canUpdate = can("settings_branch", "update");
  const [form] = Form.useForm<FieldType>();

  const savedValues: FieldType = {
    cinemaName: cinemaName || DEFAULT_BRANCH_SETTINGS.cinemaName,
    address: address || DEFAULT_BRANCH_SETTINGS.address
  };

  const watchedCinemaName = Form.useWatch("cinemaName", form);
  const watchedAddress = Form.useWatch("address", form);
  const isDirty =
    (watchedCinemaName ?? savedValues.cinemaName) !== savedValues.cinemaName ||
    (watchedAddress ?? savedValues.address) !== savedValues.address;

  const onFinish: FormProps<FieldType>["onFinish"] = (values) => {
    const nextCinemaName = values.cinemaName.trim();
    const nextAddress = values.address.trim();
    setBranch(nextCinemaName, nextAddress);
    form.setFieldsValue({ cinemaName: nextCinemaName, address: nextAddress });
    message.success("Cấu hình chi nhánh thành công");
  };

  const onRestoreDefault = () => {
    form.setFieldsValue({ ...DEFAULT_BRANCH_SETTINGS });
  };

  return (
    <div className="space-y-4 py-1">
      <SettingHeader
        title="Cài đặt chi nhánh"
        description="Thông tin chi nhánh hiển thị trên vé xem phim."
      />

      <Form<FieldType>
        form={form}
        name="setting-branch"
        initialValues={savedValues}
        onFinish={onFinish}
        autoComplete="off"
        disabled={!canUpdate}
      >
        <SettingCard>
          <SettingRow title="Tên chi nhánh" description="Tên rạp hiển thị trên vé." required>
            <Form.Item<FieldType>
              name="cinemaName"
              className="mb-0!"
              rules={[{ required: true, whitespace: true, message: "Nhập tên chi nhánh" }]}
            >
              <Input
                aria-label="Tên chi nhánh"
                placeholder="Ví dụ: TRUNG TÂM CHIẾU PHIM QUỐC GIA"
              />
            </Form.Item>
          </SettingRow>

          <SettingRow title="Địa chỉ" description="Địa chỉ rạp hiển thị trên vé." required>
            <Form.Item<FieldType>
              name="address"
              className="mb-0!"
              rules={[{ required: true, whitespace: true, message: "Nhập địa chỉ chi nhánh" }]}
            >
              <Input.TextArea
                aria-label="Địa chỉ"
                placeholder="Ví dụ: Số 87 Láng Hạ, Ô Chợ Dừa, Hà Nội"
                autoSize={{ minRows: 2, maxRows: 4 }}
              />
            </Form.Item>
          </SettingRow>

          <SettingRow
            title="Thông tin mặc định"
            description="Thông tin gốc của Trung tâm Chiếu phim Quốc gia."
          >
            <div className="flex items-center justify-between gap-3">
              <div className="min-w-0 text-[13px] leading-5">
                <Text type="secondary" className="block">
                  {DEFAULT_BRANCH_SETTINGS.cinemaName}
                </Text>
                <Text type="secondary" className="block">
                  {DEFAULT_BRANCH_SETTINGS.address}
                </Text>
              </div>
              <Button icon={<UndoOutlined />} onClick={onRestoreDefault} className="shrink-0">
                Khôi phục
              </Button>
            </div>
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
    </div>
  );
};

export default SettingBranch;
