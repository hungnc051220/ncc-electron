// Nút chuyển bảng giá đang xem, đặt cùng hàng "Giá mặc định / Giá theo ngày cụ thể" của ma trận. Mặc định xem bảng giá
// mới (không hiện tiêu đề); khi xem bảng giá cũ có nhãn "Bảng giá cũ" + phạm vi áp dụng lấy từ dữ liệu backend. Nút chỉ
// đổi bảng XEM / SỬA trên giao diện, không đổi cách hệ thống tính giá (backend tự chọn theo ngày suất chiếu). Hết giai đoạn
// chuyển giao: chỉ cần thôi render component này.
import { Button, Tag, Typography } from "antd";
import { ArchiveIcon, Undo2Icon } from "lucide-react";
import type { PriceTableView } from "./priceTables";

const { Text } = Typography;

interface PriceTableSwitchProps {
  view: PriceTableView;
  /** "Áp dụng đến hết 31/12/2026" khi đang xem bảng giá cũ. */
  legacyRange: string | null;
  onToggle: () => void;
  disabled?: boolean;
}

const PriceTableSwitch = ({ view, legacyRange, onToggle, disabled }: PriceTableSwitchProps) => {
  const isLegacy = view === "legacy";
  return (
    <div className="flex flex-wrap items-center gap-2" data-testid="price-table-switch">
      {isLegacy && (
        <>
          <Tag color="orange" className="m-0" data-testid="price-table-legacy-tag">
            Bảng giá cũ
          </Tag>
          {legacyRange && (
            <Text type="secondary" className="text-xs" data-testid="price-table-range">
              {legacyRange}
            </Text>
          )}
        </>
      )}
      <Button
        // Icon lucide dùng trực tiếp (nét viền); bọc bằng Icon của antd sẽ bị tô đặc (fill="currentColor").
        icon={
          isLegacy ? (
            <Undo2Icon size={16} strokeWidth={1.75} aria-hidden />
          ) : (
            <ArchiveIcon size={16} strokeWidth={1.75} aria-hidden />
          )
        }
        onClick={onToggle}
        disabled={disabled}
        data-testid="price-table-toggle"
      >
        {isLegacy ? "Quay lại giá mới" : "Hiển thị giá cũ"}
      </Button>
    </div>
  );
};

export default PriceTableSwitch;
