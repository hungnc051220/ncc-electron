import { useCustomerSummary } from "@renderer/hooks/customers/useCustomers";
import { usePermission } from "@renderer/permissions/usePermission";
import { Badge } from "antd";
import { CUSTOMER_U22_PERMISSION_KEY } from "../customer.utils";

/** Số yêu cầu U22 đang chờ; chỉ hỏi máy chủ khi nhân viên có quyền xem chúng. */
const useU22Pending = () => {
  const { can } = usePermission();
  return useCustomerSummary(can(CUSTOMER_U22_PERMISSION_KEY, "list")).data?.u22Pending ?? 0;
};

/** Chấm đỏ ở nhóm menu: nhân viên duyệt U22 biết có việc mà không phải mở menu. */
export const CustomerGroupLabel = () => (
  <Badge dot={useU22Pending() > 0} offset={[4, 2]} styles={{ root: { color: "inherit" } }}>
    Quản lý khách hàng
  </Badge>
);

export const U22PendingLabel = () => (
  <span className="inline-flex items-center gap-2">
    Chờ duyệt U22
    <Badge count={useU22Pending()} size="small" />
  </span>
);
