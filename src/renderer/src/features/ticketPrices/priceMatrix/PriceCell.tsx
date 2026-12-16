import { MoreOutlined } from "@ant-design/icons";
import { formatMoney } from "@renderer/lib/utils";
import type { TicketPriceProps } from "@shared/types";
import { Button, Dropdown, Popover, Tag, Tooltip } from "antd";
import type { MenuProps } from "antd";
import dayjs from "dayjs";
import { Plus, SquarePen, Trash2 } from "lucide-react";
import { memo, useState } from "react";
import type { PriceCellData } from "./priceMatrix";

export interface PriceCellActions {
  canCreate: boolean;
  canUpdate: boolean;
  canDelete: boolean;
  onEdit: (record: TicketPriceProps) => void;
  onDelete: (record: TicketPriceProps) => void;
  onCreate: (target: PriceCellTarget) => void;
}

export interface PriceCellTarget {
  versionCode: string;
  daypartId: number;
  positionId: number;
}

interface PriceCellProps extends PriceCellTarget {
  cell?: PriceCellData;
  /** Mô tả ô cho trình đọc màn hình và tiêu đề popover, vd. "2D · Ngày thường · Trước 12h · Ghế thường". */
  label: string;
  actions: PriceCellActions;
  /** Chế độ giá theo ngày: giá mặc định đang áp dụng của ô, để giải thích ô trống. */
  fallbackDefault?: TicketPriceProps;
  /** Ngày đang xem (DD/MM/YYYY) khi ở chế độ giá theo ngày. */
  dayLabel?: string;
  /** Giá đã gồm phụ thu loại ghế, phiên bản phim (tham khảo); không có thì ô chỉ hiện giá cơ bản. */
  surchargedPrice?: number | null;
}

const formatAudit = (record: TicketPriceProps) => {
  const time = record.updatedOnUtc || record.createdOnUtc;
  const user = record.updatedUser || record.createdUser;
  return [time && dayjs(time).format("DD/MM/YYYY HH:mm"), user].filter(Boolean).join(" · ");
};

const recordMenu = (
  record: TicketPriceProps,
  { canUpdate, canDelete, onEdit, onDelete }: PriceCellActions
): MenuProps => ({
  items: [
    ...(canUpdate ? [{ key: "edit", icon: <SquarePen size={14} />, label: "Sửa giá" }] : []),
    ...(canDelete
      ? [{ key: "delete", icon: <Trash2 size={14} />, label: "Xóa", danger: true }]
      : [])
  ],
  onClick: ({ key, domEvent }) => {
    domEvent.stopPropagation();
    if (key === "edit") onEdit(record);
    if (key === "delete") onDelete(record);
  }
});

/** Danh sách mọi bản ghi trùng của một ô, đánh dấu bản backend đang áp dụng. */
const DuplicateList = ({
  cell,
  actions,
  onDone
}: {
  cell: PriceCellData;
  actions: PriceCellActions;
  onDone: () => void;
}) => (
  <div className="flex w-80 flex-col gap-2">
    <p className="m-0 text-xs text-slate-500 dark:text-slate-400">
      Có {cell.records.length} bản ghi cùng cấu hình. Khi tính giá, hệ thống dùng bản ghi mới nhất
      (mã lớn nhất); các bản còn lại không có hiệu lực.
    </p>
    <ul className="m-0 flex list-none flex-col gap-1 p-0">
      {cell.records.map((record) => {
        const isEffective = record.id === cell.effective.id;
        return (
          <li
            key={record.id}
            className="flex items-center gap-2 rounded-md border border-app-border px-2 py-1.5"
          >
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2">
                <span className="font-semibold tabular-nums">{formatMoney(record.price)}</span>
                {isEffective ? (
                  <Tag color="success" className="m-0">
                    Đang áp dụng
                  </Tag>
                ) : (
                  <Tag className="m-0">Không hiệu lực</Tag>
                )}
              </div>
              <div className="truncate text-xs text-slate-500 dark:text-slate-400">
                Mã #{record.id}
                {formatAudit(record) && ` · ${formatAudit(record)}`}
              </div>
            </div>
            {actions.canUpdate && (
              <Tooltip title="Sửa giá">
                <Button
                  size="small"
                  type="text"
                  aria-label={`Sửa bản ghi #${record.id}`}
                  icon={<SquarePen size={14} />}
                  onClick={() => {
                    onDone();
                    actions.onEdit(record);
                  }}
                />
              </Tooltip>
            )}
            {actions.canDelete && (
              <Tooltip title="Xóa">
                <Button
                  size="small"
                  type="text"
                  danger
                  aria-label={`Xóa bản ghi #${record.id}`}
                  icon={<Trash2 size={14} />}
                  onClick={() => {
                    onDone();
                    actions.onDelete(record);
                  }}
                />
              </Tooltip>
            )}
          </li>
        );
      })}
    </ul>
  </div>
);

/** Ô có nhiều bản ghi trùng: bấm để xem, sửa, xóa từng bản ghi. */
const DuplicateCell = ({
  cell,
  label,
  actions,
  children
}: {
  cell: PriceCellData;
  label: string;
  actions: PriceCellActions;
  children: React.ReactNode;
}) => {
  const [open, setOpen] = useState(false);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomRight"
      title={label}
      content={<DuplicateList cell={cell} actions={actions} onDone={() => setOpen(false)} />}
    >
      <button
        type="button"
        className="tpm-cell tpm-cell-filled tpm-cell-action"
        aria-label={`${label}: ${cell.records.length} bản ghi trùng, xem và quản lý`}
      >
        {children}
      </button>
    </Popover>
  );
};

const PriceCell = ({
  cell,
  label,
  actions,
  versionCode,
  daypartId,
  positionId,
  fallbackDefault,
  dayLabel,
  surchargedPrice
}: PriceCellProps) => {
  if (!cell) {
    const hint = dayLabel
      ? fallbackDefault
        ? `Chưa có giá riêng ngày ${dayLabel}. Suất chiếu ngày này ở ca này dùng giá mặc định ${formatMoney(fallbackDefault.price)}.`
        : `Chưa có giá riêng ngày ${dayLabel} và cũng chưa có giá mặc định.`
      : undefined;
    const content = actions.canCreate ? (
      <button
        type="button"
        className="tpm-cell tpm-cell-empty tpm-cell-action"
        aria-label={`Thêm giá ${label}`}
        onClick={() => actions.onCreate({ versionCode, daypartId, positionId })}
      >
        <span className="tpm-cell-dash">—</span>
        <span className="tpm-cell-add">
          <Plus size={14} />
          Thêm
        </span>
      </button>
    ) : (
      <span className="tpm-cell tpm-cell-empty" aria-label={`Chưa có giá ${label}`}>
        <span className="tpm-cell-dash">—</span>
      </span>
    );
    return hint ? (
      <Tooltip title={hint} mouseEnterDelay={0.4}>
        {content}
      </Tooltip>
    ) : (
      content
    );
  }

  const { effective, records } = cell;
  const isDuplicate = records.length > 1;
  const price = (
    <>
      {isDuplicate && (
        <span className="tpm-cell-dup" aria-hidden>
          ×{records.length}
        </span>
      )}
      {surchargedPrice == null ? (
        <span className="tpm-cell-price">{formatMoney(effective.price)}</span>
      ) : (
        <span className="tpm-cell-prices">
          <span className="tpm-cell-price">{formatMoney(effective.price)}</span>
          <span className="tpm-price-surcharged" data-testid="surcharged-price">
            {formatMoney(surchargedPrice)}
          </span>
        </span>
      )}
    </>
  );

  if (isDuplicate) {
    return (
      <DuplicateCell cell={cell} label={label} actions={actions}>
        {price}
      </DuplicateCell>
    );
  }

  const menu = recordMenu(effective, actions);
  const hasMenu = (menu.items?.length ?? 0) > 0;

  return (
    <div className="tpm-cell-wrap">
      {actions.canUpdate ? (
        <button
          type="button"
          className="tpm-cell tpm-cell-filled tpm-cell-action"
          aria-label={`Sửa giá ${label}`}
          onClick={() => actions.onEdit(effective)}
        >
          {price}
        </button>
      ) : (
        <span className="tpm-cell tpm-cell-filled">{price}</span>
      )}
      {hasMenu && (
        <Dropdown menu={menu} trigger={["click"]} placement="bottomRight">
          <button
            type="button"
            className="tpm-cell-more"
            aria-label={`Thao tác giá ${label}`}
            onClick={(event) => event.stopPropagation()}
          >
            <MoreOutlined />
          </button>
        </Dropdown>
      )}
    </div>
  );
};

export default memo(PriceCell);
