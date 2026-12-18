import AutoHeightTable from "@renderer/components/AutoHeightTable";
import type { CustomerLock } from "@shared/types";
import { Tag, type TableProps } from "antd";
import { EMPTY, formatDateTime } from "../customer.utils";

interface LockEvent {
  key: string;
  isLock: boolean;
  at: string;
  by: string | null;
  reason: string | null;
}

/** Mỗi lần khóa có thể có thêm một lần mở khóa; mới nhất trước. */
const toEvents = (locks: CustomerLock[]): LockEvent[] =>
  locks.flatMap((lock) => [
    ...(lock.unlockedAt
      ? [
          {
            key: `${lock.id}-unlock`,
            isLock: false,
            at: lock.unlockedAt,
            by: lock.unlockedByName,
            reason: lock.unlockReason
          }
        ]
      : []),
    {
      key: `${lock.id}-lock`,
      isLock: true,
      at: lock.lockedAt,
      by: lock.lockedByName,
      reason: lock.lockReason
    }
  ]);

const COLUMNS: TableProps<LockEvent>["columns"] = [
  { title: "Thời gian", key: "at", width: 140, render: (_, { at }) => formatDateTime(at) },
  {
    title: "Thao tác",
    key: "action",
    width: 110,
    render: (_, { isLock }) => (
      <Tag className="m-0!" color={isLock ? "error" : "success"}>
        {isLock ? "Khóa" : "Mở khóa"}
      </Tag>
    )
  },
  { title: "Lý do", key: "reason", render: (_, { reason }) => reason ?? EMPTY },
  { title: "Người thực hiện", key: "by", width: 170, render: (_, { by }) => by ?? EMPTY }
];

const CustomerLocksTab = ({ locks }: { locks: CustomerLock[] }) => (
  <AutoHeightTable<LockEvent>
    rowKey="key"
    size="small"
    bordered
    dataSource={toEvents(locks)}
    columns={COLUMNS}
    scroll={{ x: 760 }}
    pagination={false}
  />
);

export default CustomerLocksTab;
