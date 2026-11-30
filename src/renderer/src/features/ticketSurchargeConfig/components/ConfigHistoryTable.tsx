import { formatMoney } from "@renderer/lib/utils";
import type { RevenueSplitConfigVersion } from "@shared/types";
import { Table, Tag } from "antd";
import type { TableProps } from "antd";
import dayjs from "dayjs";
import { getConfigChanges } from "../../revenueSharing/revenueSplit";

const DATE_TIME_FORMAT = "DD/MM/YYYY HH:mm:ss";

const switchTag = (value: boolean) => (value ? <Tag color="green">Bật</Tag> : <Tag>Tắt</Tag>);

/** Nội dung thay đổi của phiên bản so với phiên bản trước (phiên bản đầu so với "chưa cấu hình"). */
const describeChanges = (row: RevenueSplitConfigVersion) =>
  getConfigChanges(
    {
      enabled: row.previousEnabled ?? false,
      baseTicketPrice: row.previousEnabled === null ? null : row.previousBaseTicketPrice,
      u22SurchargeEnabled: row.previousU22SurchargeEnabled ?? false
    },
    {
      enabled: row.enabled,
      baseTicketPrice: row.baseTicketPrice,
      u22SurchargeEnabled: row.u22SurchargeEnabled
    }
  );

const columns: TableProps<RevenueSplitConfigVersion>["columns"] = [
  {
    title: "Áp dụng từ",
    dataIndex: "effectiveFrom",
    width: 170,
    render: (value: string) => dayjs(value).format(DATE_TIME_FORMAT)
  },
  {
    title: "Nội dung thay đổi",
    key: "changes",
    render: (_, row) => {
      const changes = describeChanges(row);
      if (!changes.length) return "—";
      return (
        <ul className="m-0 list-none p-0">
          {changes.map((change) => (
            <li key={change.key}>
              {change.label}: {change.before} → <strong>{change.after}</strong>
            </li>
          ))}
        </ul>
      );
    }
  },
  {
    title: "Phân chia doanh thu",
    dataIndex: "enabled",
    width: 130,
    align: "center",
    render: switchTag
  },
  {
    title: "Giá vé gốc",
    dataIndex: "baseTicketPrice",
    align: "right",
    width: 120,
    render: (value: number | null) => (value === null ? "—" : formatMoney(value))
  },
  {
    title: "Phụ thu U22",
    dataIndex: "u22SurchargeEnabled",
    width: 110,
    align: "center",
    render: switchTag
  },
  { title: "Người lưu", dataIndex: "createdUser", width: 140 }
];

const ConfigHistoryTable = ({ history }: { history: RevenueSplitConfigVersion[] }) => (
  <Table<RevenueSplitConfigVersion>
    size="small"
    bordered
    rowKey="id"
    dataSource={history}
    columns={columns}
    scroll={{ x: 900 }}
    pagination={{ pageSize: 10, size: "small", hideOnSinglePage: true }}
    locale={{ emptyText: "Chưa có thay đổi" }}
  />
);

export default ConfigHistoryTable;
