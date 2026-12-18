import { useCustomerRoles } from "@renderer/hooks/customerRoles/useCustomerRoles";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useChangePasswordUser } from "@renderer/hooks/users/useChangePasswordUser";
import { useUserDetail } from "@renderer/hooks/users/useUserDetail";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { useAuthStore } from "@renderer/store/auth.store";
import type { FormProps } from "antd";
import { Button, Form, Input, Skeleton, Tag, Typography } from "antd";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";

type FieldType = {
  password: string;
  new_password: string;
};

const { Text } = Typography;

const ChangePassword = () => {
  const { message } = useAntdApp();

  const [form] = Form.useForm<FieldType>();
  const logout = useAuthStore((s) => s.logout);
  const userId = useAuthStore((s) => s.userId);
  const changePassword = useChangePasswordUser();
  const { data: user, isLoading } = useUserDetail(userId ?? 0);
  const { data: customerRoles } = useCustomerRoles();

  const roleNames =
    user?.roleIds
      ?.split(",")
      .map((item) => Number(item.trim()))
      .filter((item) => !Number.isNaN(item))
      .map((roleId) => customerRoles?.find((role) => role.id === roleId)?.name)
      .filter(Boolean) ?? [];

  const contact = [user?.email, user?.mobile].filter(Boolean).join(" · ");

  const onFinish: FormProps<FieldType>["onFinish"] = (values) => {
    changePassword.mutate(values, {
      onSuccess: () => {
        form.resetFields();
        message.success("Đổi mật khẩu thành công. Vui lòng đăng nhập lại");
        logout();
      },
      onError: (error: unknown) => {
        message.error(getApiErrorMessage(error, "Đổi mật khẩu thất bại"));
      }
    });
  };

  return (
    <div className="space-y-4 py-1">
      <SettingHeader
        title="Cấu hình tài khoản"
        description="Thông tin và mật khẩu của tài khoản đang đăng nhập."
      />

      <SettingCard>
        {isLoading ? (
          <div className="px-5 py-4">
            <Skeleton active title={false} paragraph={{ rows: 3 }} />
          </div>
        ) : (
          <>
            <SettingRow title="Tài khoản" description="Họ tên và tên đăng nhập.">
              <div className="flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <Text strong className="block">
                    {user?.fullname || "-"}
                  </Text>
                  <Text type="secondary" className="block break-all text-[13px]">
                    {user?.username || "-"}
                  </Text>
                </div>
                <Tag className="shrink-0" color={user?.isHidden ? "default" : "success"}>
                  {user?.isHidden ? "Đang ẩn" : "Đang hoạt động"}
                </Tag>
              </div>
            </SettingRow>

            <SettingRow title="Liên hệ" description="Email, số điện thoại và địa chỉ.">
              <Text className="block break-all">{contact || "-"}</Text>
              {user?.address ? (
                <Text type="secondary" className="block text-[13px]">
                  {user.address}
                </Text>
              ) : null}
            </SettingRow>

            <SettingRow title="Nhóm người dùng" description="Nhóm quyền của tài khoản.">
              {roleNames.length ? (
                <div className="flex flex-wrap gap-1.5">
                  {roleNames.map((roleName) => (
                    <Tag key={roleName} color="blue">
                      {roleName}
                    </Tag>
                  ))}
                </div>
              ) : (
                <Text type="secondary">-</Text>
              )}
            </SettingRow>
          </>
        )}
      </SettingCard>

      <Form<FieldType> form={form} name="account-settings" onFinish={onFinish} autoComplete="off">
        <SettingCard>
          <SettingRow title="Mật khẩu hiện tại" description="Mật khẩu đang sử dụng." required>
            <Form.Item<FieldType>
              name="password"
              className="mb-0!"
              rules={[{ required: true, message: "Nhập mật khẩu hiện tại" }]}
            >
              <Input.Password aria-label="Mật khẩu hiện tại" placeholder="Nhập mật khẩu hiện tại" />
            </Form.Item>
          </SettingRow>

          <SettingRow title="Mật khẩu mới" description="Mật khẩu thay thế mật khẩu cũ." required>
            <Form.Item<FieldType>
              name="new_password"
              className="mb-0!"
              rules={[{ required: true, message: "Nhập mật khẩu mới" }]}
            >
              <Input.Password aria-label="Mật khẩu mới" placeholder="Nhập mật khẩu mới" />
            </Form.Item>
          </SettingRow>
        </SettingCard>

        <SettingActions>
          <Button type="primary" htmlType="submit" loading={changePassword.isPending}>
            Đổi mật khẩu
          </Button>
        </SettingActions>
      </Form>
    </div>
  );
};

export default ChangePassword;
