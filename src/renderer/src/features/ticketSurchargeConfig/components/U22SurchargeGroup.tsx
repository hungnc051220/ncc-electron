import { Card, Switch, Tag, Typography } from "antd";
import { Clapperboard } from "lucide-react";
import { blockClassNames } from "./RevenueSplitGroup";

const { Text } = Typography;

interface U22SurchargeGroupProps {
  /** Giá trị đang áp dụng (trạng thái) và giá trị đang sửa. */
  savedEnabled: boolean;
  enabled: boolean;
  disabled: boolean;
  onEnabledChange: (value: boolean) => void;
}

/** Nhóm 2 — Phụ thu cho vé U22: đổi giá bán U22 ngay khi lưu, không phụ thuộc ngày bắt đầu của nhóm 1. */
const U22SurchargeGroup = ({
  savedEnabled,
  enabled,
  disabled,
  onEnabledChange
}: U22SurchargeGroupProps) => (
  <Card
    size="small"
    data-testid="u22-surcharge-group"
    classNames={blockClassNames(enabled)}
    extra={
      <Switch
        checked={enabled}
        onChange={onEnabledChange}
        disabled={disabled}
        checkedChildren="Bật"
        unCheckedChildren="Tắt"
        aria-label="Phụ thu cho vé U22"
      />
    }
    title={
      <span className="flex items-center gap-2">
        <Clapperboard size={16} aria-hidden />
        Phụ thu cho vé U22
        {savedEnabled ? (
          <Tag color="green" data-testid="u22-surcharge-status">
            Đang bật
          </Tag>
        ) : (
          <Tag data-testid="u22-surcharge-status">Đang tắt</Tag>
        )}
      </span>
    }
  >
    <Text type="secondary">
      Bật: <strong>giá vé U22 = giá U22 + phụ thu phim dài của suất</strong> (VD 55.000đ + 10.000đ =
      65.000đ).
    </Text>
  </Card>
);

export default U22SurchargeGroup;
