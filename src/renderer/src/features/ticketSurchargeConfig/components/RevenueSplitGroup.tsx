import { formatMoney } from "@renderer/lib/utils";
import { Card, InputNumber, Switch, Tag, Typography } from "antd";
import { Split } from "lucide-react";
import type { BaseTicketPriceLimits } from "../../revenueSharing/revenueSplit";
import RevenueSplitExampleTable, { EXAMPLE_FILM_SURCHARGE } from "./RevenueSplitExampleTable";

const { Text } = Typography;

interface RevenueSplitGroupProps {
  enabled: boolean;
  baseTicketPrice: number | null;
  limits: BaseTicketPriceLimits;
  validationError: string | null;
  disabled: boolean;
  onEnabledChange: (value: boolean) => void;
  onBaseTicketPriceChange: (value: number | null) => void;
}

/** Nhóm 1 — Phân chia doanh thu phụ thu: chỉ ảnh hưởng báo cáo chia doanh thu với chủ phim, không đổi giá bán. */
const RevenueSplitGroup = ({
  enabled,
  baseTicketPrice,
  limits,
  validationError,
  disabled,
  onEnabledChange,
  onBaseTicketPriceChange
}: RevenueSplitGroupProps) => (
  <Card
    size="small"
    data-testid="revenue-split-group"
    title={
      <span className="flex items-center gap-2">
        <Split size={16} aria-hidden />
        1. Phân chia doanh thu phụ thu
        <Tag color="blue">Chỉ ảnh hưởng báo cáo</Tag>
      </span>
    }
  >
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start gap-8">
        <div className="flex max-w-md flex-col gap-1">
          <div className="flex items-center gap-2">
            <Switch
              checked={enabled}
              onChange={onEnabledChange}
              disabled={disabled}
              checkedChildren="Bật"
              unCheckedChildren="Tắt"
              aria-label="Phân chia doanh thu phụ thu"
            />
            <Text strong>Tách phụ thu khỏi doanh thu chia với chủ phim</Text>
          </div>
          <Text type="secondary">
            Bật: phần giá vé đến <strong>giá vé gốc</strong> chia với chủ phim theo tỷ lệ của từng
            phim; <strong>phụ thu ghế và phụ thu phim dài NCC hưởng 100%</strong>. Tắt: chia toàn bộ
            doanh thu vé như trước.
          </Text>
        </div>
        <div className="flex flex-col gap-1">
          <Text strong>Giá vé gốc (áp dụng mọi loại ghế)</Text>
          <InputNumber<number>
            className="w-48!"
            min={limits.min}
            max={limits.max}
            step={limits.step}
            precision={0}
            value={baseTicketPrice}
            onChange={(value) => onBaseTicketPriceChange(value ?? null)}
            disabled={disabled}
            status={validationError ? "error" : undefined}
            aria-label="Giá vé gốc"
            placeholder="VD: 70.000"
            suffix="đ"
            formatter={(input) =>
              input === undefined || input === null || `${input}` === ""
                ? ""
                : Number(input).toLocaleString("vi-VN")
            }
            parser={(input) =>
              input ? Number(String(input).replace(/[^\d]/g, "")) : (null as unknown as number)
            }
          />
          {validationError ? (
            <Text type="danger" data-testid="base-price-error">
              {validationError}
            </Text>
          ) : (
            <Text type="secondary">Bội số của 1.000đ. Khi tắt, giá đã nhập vẫn được giữ.</Text>
          )}
        </div>
      </div>
      <ul className="m-0 list-disc pl-5 text-[13px]">
        <li>
          Giá ghế <strong>thấp hơn</strong> giá vé gốc: không phát sinh phụ thu ghế, chia toàn bộ
          giá ghế (không bù cho chủ phim).
        </li>
        <li>
          Vé U22 chỉ tách phần phụ thu phim dài <strong>khách thực trả</strong>. Vé giảm giá chính
          sách, voucher, suất đồng giá: <strong>giữ cách chia cũ</strong> và được thống kê
          &quot;chưa phân bổ&quot; trên báo cáo.
        </li>
        <li>
          Áp dụng cho <strong>đơn tạo từ thời điểm lưu</strong>; vé đã bán không tính lại.
        </li>
      </ul>
      {baseTicketPrice !== null && !validationError && (
        <div className="flex flex-col gap-2">
          <Text strong>
            Ví dụ: giá vé gốc {formatMoney(baseTicketPrice)}, phụ thu phim dài{" "}
            {formatMoney(EXAMPLE_FILM_SURCHARGE)}, tỷ lệ chia 50/50
          </Text>
          <RevenueSplitExampleTable baseTicketPrice={baseTicketPrice} />
        </div>
      )}
    </div>
  </Card>
);

export default RevenueSplitGroup;
