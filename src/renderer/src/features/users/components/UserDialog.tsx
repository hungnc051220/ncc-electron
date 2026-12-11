import { manufacturersApi } from "@renderer/api/manufacturers.api";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { useInfiniteSelectOptions } from "@renderer/hooks/useInfiniteSelectOptions";
import { useCreateUser } from "@renderer/hooks/users/useCreateUser";
import { useUpdateUser } from "@renderer/hooks/users/useUpdateUser";
import { useUserDetail } from "@renderer/hooks/users/useUserDetail";
import { parseRoleIds, sameRoleIds } from "@renderer/features/users/userRoleIds";
import type { FormProps } from "antd";
import { Alert, Button, Form, Input, Modal, Select, Spin } from "antd";
import { CustomerRoleProps, UserProps } from "@shared/types";
import { UserDto, UserUpdateDto } from "@renderer/api/users.api";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
interface UserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editingUser?: UserProps | null;
  customerRoles: CustomerRoleProps[];
  isFetchingCustomerRoles: boolean;
}

const UserDialog = ({
  open,
  onOpenChange,
  editingUser,
  customerRoles,
  isFetchingCustomerRoles
}: UserDialogProps) => {
  const { message } = useAntdApp();

  const [form] = Form.useForm();
  const isEdit = !!editingUser;

  // Sửa: nhóm hiện tại lấy từ chi tiết (luôn tải lại), vì `roleIds` của dòng danh sách có thể chỉ còn nhóm
  // đang lọc. Form chỉ hiện khi đã có chi tiết mới, để không lưu đè bằng danh sách nhóm thiếu.
  const detail = useUserDetail(editingUser?.id ?? 0, { enabled: isEdit, fresh: true });
  const detailRoleIds = parseRoleIds(detail.data?.roleIds);
  const isDetailLoading = isEdit && !detail.isError && !detail.isFetchedAfterMount;
  const isDetailMissing = isEdit && !detail.isError && detail.isFetchedAfterMount && !detail.data;
  const isReady = !isEdit || (detail.isFetchedAfterMount && !detail.isError && !!detail.data);

  const createUser = useCreateUser();
  const updateUser = useUpdateUser();
  const manufacturerSelect = useInfiniteSelectOptions({
    queryKey: ["manufacturers"],
    queryFn: ({ pageParam, searchText }) =>
      manufacturersApi.getAll({
        current: pageParam,
        pageSize: 20,
        name: searchText,
        isHidden: false
      }),
    mapOption: (item) => ({
      value: item.id,
      label: item.fullName
    }),
    prefetchAll: true
  });

  const onOk = () => form.submit();
  const onCancel = () => onOpenChange(false);

  const getInitialValues = (): UserDto | undefined => {
    if (!editingUser) return undefined;
    return {
      roleIds: detailRoleIds,
      username: editingUser.username,
      email: editingUser.email,
      manufacturerId: editingUser.manufacturerId,
      customerFirstName: editingUser.customerFirstName,
      customerLastName: editingUser.customerLastName,
      address: editingUser.address,
      mobile: editingUser.mobile
    };
  };

  const onFinish: FormProps<UserDto>["onFinish"] = (values: UserDto) => {
    if (!isEdit) {
      createUser.mutate(
        { ...values, confirmPassword: values.password },
        {
          onSuccess: () => {
            message.success("Thêm người dùng thành công");
            onCancel();
          },
          onError: (error: unknown) => {
            message.error(getApiErrorMessage(error, "Thêm người dùng thất bại"));
          }
        }
      );
    } else {
      // Nhóm không đổi thì không gửi `roleIds`: backend giữ nguyên nhóm hiện có.
      const { roleIds, ...otherValues } = values;
      const dto: UserUpdateDto = sameRoleIds(roleIds ?? [], detailRoleIds) ? otherValues : values;
      updateUser.mutate(
        { id: editingUser.id, dto },
        {
          onSuccess: () => {
            message.success("Cập nhật người dùng thành công");
            onCancel();
          },
          onError: (error: unknown) => {
            message.error(getApiErrorMessage(error, "Cập nhật người dùng thất bại"));
          }
        }
      );
    }
  };

  return (
    <Modal
      open={open}
      title={isEdit ? "Cập nhật người dùng" : "Thêm mới người dùng"}
      onOk={onOk}
      onCancel={onCancel}
      okButtonProps={{
        loading: createUser.isPending || updateUser.isPending,
        disabled: !isReady
      }}
      cancelButtonProps={{
        disabled: createUser.isPending || updateUser.isPending
      }}
      width={876}
    >
      {isDetailLoading ? (
        <div className="flex justify-center py-16">
          <Spin />
        </div>
      ) : isEdit && detail.isError ? (
        <Alert
          className="mt-4"
          type="error"
          showIcon
          title={getApiErrorMessage(detail.error, "Không tải được thông tin người dùng")}
          description="Cần tải được nhóm hiện tại của người dùng trước khi cập nhật."
          action={
            <Button size="small" loading={detail.isFetching} onClick={() => detail.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : isDetailMissing ? (
        <Alert className="mt-4" type="warning" showIcon title="Người dùng không còn tồn tại" />
      ) : (
        <Form form={form} layout="vertical" onFinish={onFinish} initialValues={getInitialValues()}>
          <div className="grid grid-cols-2 gap-x-4 mt-4">
            <Form.Item<UserDto>
              name="roleIds"
              label="Nhóm người dùng"
              rules={[{ required: true, message: "Hãy chọn nhóm người dùng" }]}
            >
              <Select
                mode="multiple"
                allowClear
                className="w-full"
                placeholder="Chọn nhóm người dùng"
                options={customerRoles?.map((item) => ({
                  value: item.id,
                  label: item.name
                }))}
                loading={isFetchingCustomerRoles}
              />
            </Form.Item>

            <div className="grid grid-cols-2 gap-x-3">
              <Form.Item<UserDto>
                name="customerFirstName"
                label="Họ"
                rules={[{ required: true, message: "Hãy nhập họ" }]}
              >
                <Input placeholder="Nhập họ" />
              </Form.Item>
              <Form.Item<UserDto>
                name="customerLastName"
                label="Tên"
                rules={[{ required: true, message: "Hãy nhập tên" }]}
              >
                <Input placeholder="Nhập tên" />
              </Form.Item>
            </div>

            <Form.Item name="manufacturerId" label="Hãng phát hành">
              <Select
                allowClear
                className="w-full"
                placeholder="Chọn hãng phát hành"
                showSearch={{
                  filterOption: false,
                  onSearch: manufacturerSelect.onSearch
                }}
                loading={manufacturerSelect.loading}
                options={manufacturerSelect.options}
                onPopupScroll={manufacturerSelect.onPopupScroll}
                onClear={manufacturerSelect.onClear}
              />
            </Form.Item>
            <Form.Item name="address" label="Địa chỉ">
              <Input placeholder="Nhập địa chỉ" />
            </Form.Item>
            <Form.Item<UserDto>
              name="email"
              label="Email"
              rules={[{ required: true, message: "Hãy nhập email" }]}
            >
              <Input placeholder="Nhập email" />
            </Form.Item>
            <Form.Item<UserDto>
              name="mobile"
              label="Số điện thoại"
              rules={[{ required: true, message: "Hãy nhập số điện thoại" }]}
            >
              <Input placeholder="Nhập số điện thoại" />
            </Form.Item>
            <Form.Item<UserDto>
              name="username"
              label="Tên đăng nhập"
              rules={[{ required: true, message: "Hãy nhập tên đăng nhập" }]}
            >
              <Input placeholder="Nhập tên đăng nhập" />
            </Form.Item>
            <Form.Item<UserDto>
              name="password"
              label="Mật khẩu"
              rules={[{ required: !isEdit, message: "Hãy nhập tên đăng nhập" }]}
            >
              <Input.Password placeholder="Nhập mật khẩu" />
            </Form.Item>
          </div>
        </Form>
      )}
    </Modal>
  );
};

export default UserDialog;
