import { cn } from "@renderer/lib/utils";
import type { PricingStaleDetails } from "@shared/types";
import { Alert, Modal } from "antd";
import { SEAT_LABELS } from "../../lib/screeningPrice";
import { buildStaleComparisonRows } from "../tabScheduling/planPricing";

const EMPTY_PRICES = {
  priceOfPosition1: "",
  priceOfPosition2: "",
  priceOfPosition3: "",
  priceOfPosition4: ""
};

/** 409 `PRICING_STALE`: so giá đã dùng với giá hiện hành, người dùng phải bấm Thêm lại để xác nhận. */
const StalePriceModal = ({
  details,
  onClose
}: {
  details: PricingStaleDetails | null;
  onClose: () => void;
}) => (
  <Modal
    open={Boolean(details)}
    centered
    width={520}
    title="Giá vé của ca chiếu đã thay đổi"
    okText="Tải giá mới"
    cancelText="Đóng"
    onOk={onClose}
    onCancel={onClose}
  >
    <Alert
      type="warning"
      showIcon
      title="Ca chiếu chưa được lưu. Kiểm tra giá mới rồi bấm Thêm lại để xác nhận."
    />
    <table className="mt-3 w-full text-sm">
      <thead>
        <tr className="text-left text-(--ant-color-text-secondary)">
          <th className="py-1 font-medium">Loại ghế</th>
          <th className="py-1 text-right font-medium">Giá đã dùng</th>
          <th className="py-1 text-right font-medium">Giá hiện hành</th>
        </tr>
      </thead>
      <tbody>
        {details &&
          buildStaleComparisonRows(details.requested ?? EMPTY_PRICES, details.current).map(
            (row) => (
              <tr key={row.seatType} className="border-t border-(--ant-color-border-secondary)">
                <td className="py-1">{SEAT_LABELS[row.seatType] ?? row.seatType}</td>
                <td className="py-1 text-right tabular-nums">{row.requested}</td>
                <td
                  className={cn(
                    "py-1 text-right tabular-nums",
                    row.changed && "font-semibold text-(--ant-color-warning)"
                  )}
                >
                  {row.current}
                </td>
              </tr>
            )
          )}
      </tbody>
    </table>
  </Modal>
);

export default StalePriceModal;
