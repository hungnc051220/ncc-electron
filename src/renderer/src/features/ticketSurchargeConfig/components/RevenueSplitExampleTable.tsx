import { formatMoney } from "@renderer/lib/utils";
import { Table } from "antd";
import { splitTicket } from "../../revenueSharing/revenueSplit";

export const EXAMPLE_FILM_SURCHARGE = 10000;
const EXAMPLE_RATE = 0.5;
const EXAMPLE_SEATS = [
  { key: "normal", label: "Ghế thường", seatPrice: 85000 },
  { key: "vip", label: "Ghế VIP", seatPrice: 90000 }
];

type ExampleRow = { key: string; label: string; values: number[]; strong?: boolean };

/** Ví dụ phân bổ một vé theo giá vé gốc đang nhập (phụ thu phim dài 10.000đ, tỷ lệ chia 50/50). */
const RevenueSplitExampleTable = ({ baseTicketPrice }: { baseTicketPrice: number }) => {
  const splits = EXAMPLE_SEATS.map((seat) =>
    splitTicket({
      seatPrice: seat.seatPrice,
      filmSurcharge: EXAMPLE_FILM_SURCHARGE,
      baseTicketPrice,
      rate: EXAMPLE_RATE
    })
  );
  const rows: ExampleRow[] = [
    { key: "seat", label: "Giá ghế", values: EXAMPLE_SEATS.map((seat) => seat.seatPrice) },
    { key: "film", label: "Phụ thu phim dài", values: splits.map((split) => split.filmSurcharge) },
    {
      key: "pay",
      label: "Khách thanh toán",
      values: splits.map((split) => split.customerPays),
      strong: true
    },
    {
      key: "share",
      label: "Doanh thu tính chia (giá gốc)",
      values: splits.map((split) => split.shareable)
    },
    {
      key: "seatSurcharge",
      label: "Phụ thu chênh lệch ghế",
      values: splits.map((split) => split.seatSurcharge)
    },
    {
      key: "totalSurcharge",
      label: "Tổng phụ thu (NCC hưởng 100%)",
      values: splits.map((split) => split.totalSurcharge)
    },
    {
      key: "ncc",
      label: "NCC hưởng",
      values: splits.map((split) => split.nccRevenue),
      strong: true
    },
    {
      key: "owner",
      label: "Chủ phim hưởng",
      values: splits.map((split) => split.ownerRevenue),
      strong: true
    }
  ];
  return (
    <Table<ExampleRow>
      size="small"
      bordered
      pagination={false}
      rowKey="key"
      dataSource={rows}
      columns={[
        {
          title: "Nội dung",
          dataIndex: "label",
          render: (value: string, row) => (row.strong ? <strong>{value}</strong> : value)
        },
        ...EXAMPLE_SEATS.map((seat, index) => ({
          title: seat.label,
          key: seat.key,
          align: "right" as const,
          render: (_: unknown, row: ExampleRow) => (
            <span
              className={row.strong ? "font-semibold" : undefined}
              data-testid={`example-${row.key}-${seat.key}`}
            >
              {formatMoney(row.values[index])}
            </span>
          )
        }))
      ]}
    />
  );
};

export default RevenueSplitExampleTable;
