import { CopyOutlined, DeleteOutlined, GlobalOutlined, StopOutlined } from "@ant-design/icons";
import { Button } from "antd";
import type { PlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import type { Screening } from "../../lib/schedule";

/** Thanh thao tác hàng loạt, chỉ hiện khi có suất được chọn. */
const SelectionBar = ({
  ws,
  scheduler,
  items,
  onClear,
  onCopy
}: {
  ws: PlanWorkspace;
  scheduler: PlanScheduler;
  items: Screening[];
  onClear: () => void;
  onCopy: (items: Screening[]) => void;
}) => (
  <div className="flex items-center gap-2">
    <span className="text-sm whitespace-nowrap">
      Đã chọn <b>{items.length}</b> suất
    </span>
    {ws.can.update && (
      <Button icon={<CopyOutlined />} onClick={() => onCopy(items)}>
        Sao chép sang ngày
      </Button>
    )}
    {ws.can.online && (
      <>
        <Button icon={<GlobalOutlined />} onClick={() => void scheduler.setOnline(items, true)}>
          Bật online
        </Button>
        <Button icon={<StopOutlined />} onClick={() => void scheduler.setOnline(items, false)}>
          Tắt online
        </Button>
      </>
    )}
    {ws.can.delete && (
      <Button
        danger
        icon={<DeleteOutlined />}
        onClick={() => scheduler.confirmDelete(items, onClear)}
      >
        Xóa
      </Button>
    )}
    <Button type="text" onClick={onClear}>
      Bỏ chọn
    </Button>
  </div>
);

export default SelectionBar;
