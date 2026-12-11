import { useUpdateUser } from "@renderer/hooks/users/useUpdateUser";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { UserProps } from "@shared/types";
import { Modal } from "antd";
import { useAntdApp } from "@renderer/hooks/useAntdApp";

interface ChangeHiddenUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  user: UserProps;
  username: string;
}

const ChangeHiddenUserDialog = ({
  open,
  onOpenChange,
  user,
  username
}: ChangeHiddenUserDialogProps) => {
  const { message } = useAntdApp();

  const changeStatusUser = useUpdateUser();

  const onOk = () => {
    // Chỉ gửi trường cần đổi: `roleIds` của dòng danh sách (có thể đã lọc theo nhóm) sẽ thay mất các nhóm khác.
    changeStatusUser.mutate(
      { id: user.id, dto: { isHidden: !user.isHidden } },
      {
        onSuccess: () => {
          message.success("Thay đổi ẩn/hiện người dùng thành công");
          onOpenChange(false);
        },
        onError: (error: unknown) => {
          message.error(getApiErrorMessage(error, "Thay đổi ẩn/hiện người dùng thất bại"));
        }
      }
    );
  };

  return (
    <Modal
      open={open}
      title="Xác nhận thay đổi trạng thái ẩn/hiện người dùng"
      onOk={onOk}
      onCancel={() => onOpenChange(false)}
      confirmLoading={changeStatusUser.isPending}
      destroyOnHidden
    >
      Bạn có chắc chắn muốn thay đổi trạng thái ẩn/hiện người dùng <strong>{username}</strong>?
    </Modal>
  );
};

export default ChangeHiddenUserDialog;
