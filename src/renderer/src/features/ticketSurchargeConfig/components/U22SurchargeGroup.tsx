import { formatMoney } from "@renderer/lib/utils";
import { Alert, Card, Switch, Table, Tag, Typography } from "antd";
import { Clapperboard } from "lucide-react";

const { Text } = Typography;

type U22ExampleRow = { key: string; label: string; u22Price: number; filmSurcharge: number };

const U22_EXAMPLES: U22ExampleRow[] = [
  { key: "weekday", label: "Thứ 2 – Thứ 5", u22Price: 55000, filmSurcharge: 10000 },
  { key: "weekend", label: "Thứ 6 – Chủ nhật", u22Price: 70000, filmSurcharge: 10000 },
  { key: "no-surcharge", label: "Phim không có phụ thu", u22Price: 55000, filmSurcharge: 0 }
];

interface U22SurchargeGroupProps {
  enabled: boolean;
  disabled: boolean;
  onEnabledChange: (value: boolean) => void;
}

/** Nhóm 2 — Phụ thu phim dài cho vé U22: đổi giá bán U22 ngay trên mọi kênh (POS, website, ViettelMoney). */
const U22SurchargeGroup = ({ enabled, disabled, onEnabledChange }: U22SurchargeGroupProps) => (
  <Card
    size="small"
    data-testid="u22-surcharge-group"
    title={
      <span className="flex items-center gap-2">
        <Clapperboard size={16} aria-hidden />
        2. Phụ thu phim dài cho vé U22
        <Tag color="orange">Thay đổi giá bán</Tag>
      </span>
    }
  >
    <div className="flex flex-col gap-4">
      <div className="flex max-w-3xl flex-col gap-1">
        <div className="flex items-center gap-2">
          <Switch
            checked={enabled}
            onChange={onEnabledChange}
            disabled={disabled}
            checkedChildren="Bật"
            unCheckedChildren="Tắt"
            aria-label="Áp dụng phụ thu phim dài cho vé U22"
          />
          <Text strong>Áp dụng phụ thu phim dài cho vé U22</Text>
        </div>
        <Text type="secondary">
          Bật: <strong>giá vé U22 = giá U22 theo ngày + phụ thu phim dài của suất chiếu</strong>.
          Tắt: giá vé U22 như hiện tại (chưa gồm phụ thu phim dài). Giá U22 theo ngày cấu hình ở
          &quot;Danh sách giá vé&quot; → tab Giá vé U22.
        </Text>
      </div>
      <Alert
        type="warning"
        showIcon
        title={<strong>Áp dụng ngay khi lưu cho mọi kênh bán: POS, website, ViettelMoney.</strong>}
        description={
          <ul className="m-0 list-disc pl-5">
            <li>
              Thu ngân/khách đang ở bước thanh toán U22 sẽ được yêu cầu{" "}
              <strong>xác nhận lại giá mới</strong>; đơn đã tạo giữ nguyên giá.
            </li>
            <li>
              Khi bật, suất chiếu chưa xác định được phụ thu phim dài{" "}
              <strong>tạm không bán vé U22</strong> (không đoán giá).
            </li>
            <li>
              Báo cáo phân chia doanh thu chỉ tách phần phụ thu U22 <strong>khách thực trả</strong>.
            </li>
          </ul>
        }
      />
      <div className="flex flex-col gap-2">
        <Text strong>Ví dụ giá vé U22 (phụ thu phim dài 10.000đ)</Text>
        <Table<U22ExampleRow>
          size="small"
          bordered
          pagination={false}
          rowKey="key"
          dataSource={U22_EXAMPLES}
          columns={[
            { title: "Ngày chiếu", dataIndex: "label" },
            {
              title: "Giá U22 theo ngày",
              dataIndex: "u22Price",
              align: "right",
              render: (value: number) => formatMoney(value)
            },
            {
              title: "Phụ thu phim dài",
              dataIndex: "filmSurcharge",
              align: "right",
              render: (value: number) => formatMoney(value)
            },
            {
              title: "Giá vé U22 khi tắt",
              key: "off",
              align: "right",
              render: (_, row) => formatMoney(row.u22Price)
            },
            {
              title: "Giá vé U22 khi bật",
              key: "on",
              align: "right",
              render: (_, row) => (
                <strong data-testid={`u22-example-on-${row.key}`}>
                  {formatMoney(row.u22Price + row.filmSurcharge)}
                </strong>
              )
            }
          ]}
        />
      </div>
    </div>
  </Card>
);

export default U22SurchargeGroup;
