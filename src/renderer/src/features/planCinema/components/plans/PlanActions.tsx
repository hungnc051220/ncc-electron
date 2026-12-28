import {
  CheckOutlined,
  CloseOutlined,
  DeleteOutlined,
  MoreOutlined,
  ReloadOutlined,
  SendOutlined
} from "@ant-design/icons";
import { useApproveRejectPlanCinema } from "@renderer/hooks/planCinemas/useApproveRejectPlanCinema";
import { useDeletePlanCinema } from "@renderer/hooks/planCinemas/useDeletePlanCinema";
import { useUpdatePlanCinema } from "@renderer/hooks/planCinemas/useUpdatePlanCinema";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { usePermission } from "@renderer/permissions/usePermission";
import type { PlanCinemaProps } from "@shared/types";
import { Button, Dropdown } from "antd";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { statusGroupOf } from "../../lib/planStatus";
import SubmitReview from "./SubmitReview";

type ConfirmOptions = {
  title: string;
  okText: string;
  note: string;
  detail?: React.ReactNode;
  danger?: boolean;
  width?: number;
  action: () => Promise<unknown>;
  done: string;
  failed: string;
};

/**
 * Một hành động chính theo trạng thái; Làm mới và Xóa nằm trong menu "…". Điều kiện quyền: Gửi duyệt cần cả `approve` và
 * `update`; Chấp nhận / Không chấp nhận cần `approve`; Xóa cần `delete`.
 */
const PlanActions = ({
  ws,
  plan,
  onDeleted
}: {
  ws: PlanWorkspace;
  plan: PlanCinemaProps;
  onDeleted: () => void;
}) => {
  const { can } = usePermission();
  const { message, modal } = useAntdApp();
  const updatePlan = useUpdatePlanCinema();
  const approveReject = useApproveRejectPlanCinema();
  const deletePlan = useDeletePlanCinema();
  const canApprove = can("plan_cinema", "approve");
  const canUpdate = can("plan_cinema", "update");
  const canDelete = can("plan_cinema", "delete");
  const group = statusGroupOf(plan.status);
  const conflictCount = ws.screenings.filter((item) => item.conflictWith).length;

  const confirm = ({
    title,
    okText,
    note,
    detail,
    danger,
    width,
    action,
    done,
    failed
  }: ConfirmOptions) =>
    modal.confirm({
      title,
      okText,
      width,
      cancelText: "Quay lại",
      okButtonProps: { danger },
      content: (
        <div className="space-y-3">
          <div>
            <div className="font-medium">{plan.name}</div>
            <div className="text-(--ant-color-text-secondary)">
              {ws.films.length} phim · {ws.screenings.length} suất chiếu
            </div>
          </div>
          {detail}
          <div>{note}</div>
        </div>
      ),
      onOk: async () => {
        try {
          await action();
          message.success(done);
        } catch (error) {
          message.error(getApiErrorMessage(error, failed));
        }
      }
    });

  const STATUS_FAILED = "Cập nhật trạng thái kế hoạch thất bại";
  const submit = () =>
    confirm({
      title: "Gửi duyệt kế hoạch?",
      okText: "Gửi duyệt",
      note: "Kế hoạch chuyển sang Chờ duyệt.",
      detail: <SubmitReview ws={ws} />,
      width: 560,
      action: () => updatePlan.mutateAsync({ id: plan.id, dto: { status: 1 } }),
      done: "Đã gửi duyệt kế hoạch",
      failed: STATUS_FAILED
    });
  const reject = () =>
    confirm({
      title: "Không chấp nhận kế hoạch?",
      okText: "Không chấp nhận",
      note: "Kế hoạch trở về Đang cập nhật để sửa rồi gửi duyệt lại.",
      danger: true,
      action: () => approveReject.mutateAsync({ dto: { id: plan.id, isApproved: false } }),
      done: "Không chấp nhận, kế hoạch đã về Đang cập nhật",
      failed: STATUS_FAILED
    });
  const approve = () =>
    confirm({
      title: "Chấp nhận kế hoạch?",
      okText: "Chấp nhận",
      note: "Kế hoạch chuyển sang Đã duyệt.",
      detail: conflictCount > 0 && (
        <div className="text-(--ant-color-error)">
          Còn {conflictCount} suất trùng giờ trong cùng phòng.
        </div>
      ),
      action: () => approveReject.mutateAsync({ dto: { id: plan.id, isApproved: true } }),
      done: "Đã duyệt kế hoạch",
      failed: STATUS_FAILED
    });
  const remove = () =>
    confirm({
      title: "Xóa kế hoạch chiếu phim?",
      okText: "Xóa kế hoạch",
      note: "Thao tác không thể thu hồi.",
      detail: ws.screenings.length > 0 && (
        <div className="text-(--ant-color-warning)">
          Kế hoạch còn suất chiếu. Cần xóa hết suất chiếu trước thì mới xóa được kế hoạch.
        </div>
      ),
      danger: true,
      action: async () => {
        await deletePlan.mutateAsync(plan.id);
        onDeleted();
      },
      done: "Xóa kế hoạch chiếu phim thành công",
      failed: "Xóa kế hoạch chiếu phim thất bại"
    });

  return (
    <div className="flex shrink-0 items-center gap-3">
      {group === "updating" && canApprove && canUpdate && (
        <Button type="primary" icon={<SendOutlined />} onClick={submit}>
          Gửi duyệt
        </Button>
      )}
      {group === "pending" && canApprove && (
        <>
          <Button danger icon={<CloseOutlined />} onClick={reject}>
            Không chấp nhận
          </Button>
          <Button
            type="primary"
            // Màu của trạng thái Đã duyệt, khác màu nút tạo mới và gửi duyệt.
            className="bg-hit! not-disabled:hover:brightness-110"
            icon={<CheckOutlined />}
            onClick={approve}
          >
            Chấp nhận
          </Button>
        </>
      )}
      <Dropdown
        trigger={["click"]}
        menu={{
          items: [
            { key: "refresh", icon: <ReloadOutlined />, label: "Làm mới dữ liệu" },
            ...(canDelete
              ? [{ key: "delete", danger: true, icon: <DeleteOutlined />, label: "Xóa kế hoạch" }]
              : [])
          ],
          onClick: ({ key }) => (key === "delete" ? remove() : void ws.refetch())
        }}
      >
        <Button icon={<MoreOutlined />} aria-label="Thao tác khác" />
      </Dropdown>
    </div>
  );
};

export default PlanActions;
