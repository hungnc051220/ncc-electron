import { useFestivalFilmOptions } from "@renderer/hooks/festivals/useFestivals";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { formatNumber } from "@renderer/lib/utils";
import type { FestivalFilmOption } from "@shared/types";
import { Alert, Button, Image, Input, Modal, Table, Tag, Tooltip, type TableProps } from "antd";
import { useMemo, useState } from "react";
import {
  formatDay,
  formatScreeningAt,
  getFestivalErrorMessage,
  SCHEDULE_STATUS_COLOR,
  SCHEDULE_STATUS_LABEL
} from "../festival.utils";

interface FestivalFilmPickerModalProps {
  open: boolean;
  festivalId: number | null;
  /** Phim đang có trên form (kể cả chưa lưu): không chọn lại được. */
  existingFilmIds: number[];
  onClose: () => void;
  onAdd: (films: FestivalFilmOption[]) => void;
}

const MODAL_CLASS_NAMES = {
  body: "max-h-[calc(100vh-200px)] overflow-y-auto"
};

export const FilmPoster = ({ url, name }: { url: string | null; name: string }) =>
  url ? (
    <Image
      src={url}
      alt={name}
      width={32}
      height={46}
      className="rounded object-cover"
      preview={false}
      fallback="data:image/gif;base64,R0lGODlhAQABAAAAACw="
    />
  ) : (
    <div className="h-11.5 w-8 rounded bg-slate-200 dark:bg-slate-700" aria-hidden />
  );

export const ScheduleCell = ({
  film
}: {
  film: Pick<FestivalFilmOption, "scheduleStatus" | "nextScreeningAt" | "upcomingScreenings">;
}) => (
  <div className="flex flex-col items-start gap-0.5 text-xs leading-5">
    <Tag className="m-0!" color={SCHEDULE_STATUS_COLOR[film.scheduleStatus]}>
      {SCHEDULE_STATUS_LABEL[film.scheduleStatus]}
    </Tag>
    {film.nextScreeningAt && (
      <span className="text-slate-500 dark:text-slate-400">
        Suất gần nhất {formatScreeningAt(film.nextScreeningAt)}
        {film.upcomingScreenings > 1 ? ` · ${film.upcomingScreenings} suất` : ""}
      </span>
    )}
  </div>
);

const FestivalFilmPickerModal = ({
  open,
  festivalId,
  existingFilmIds,
  onClose,
  onAdd
}: FestivalFilmPickerModalProps) => {
  const [keyword, setKeyword] = useState("");
  const debouncedKeyword = useDebounce(keyword.trim(), 400);
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  /** Giữ phim đã chọn qua các trang/từ khóa. */
  const [selected, setSelected] = useState<Map<number, FestivalFilmOption>>(new Map());
  const existing = useMemo(() => new Set(existingFilmIds), [existingFilmIds]);

  const options = useFestivalFilmOptions(
    {
      keyword: debouncedKeyword || undefined,
      festivalId: festivalId ?? undefined,
      current,
      pageSize
    },
    open
  );

  const columns: TableProps<FestivalFilmOption>["columns"] = [
    {
      title: "Phim",
      key: "film",
      render: (_, film) => (
        <div className="flex min-w-0 items-center gap-2">
          <FilmPoster url={film.imageUrl} name={film.filmName ?? ""} />
          <div className="min-w-0">
            <div className="font-medium wrap-break-word">{film.filmName ?? "(Không có tên)"}</div>
            <div className="text-xs text-slate-500 dark:text-slate-400">
              Mã phim #{film.filmId}
              {film.premieredDay ? ` · Khởi chiếu ${formatDay(film.premieredDay)}` : ""}
            </div>
            <div className="mt-0.5 flex flex-wrap gap-1">
              {existing.has(film.filmId) && <Tag color="purple">Đã có trong Liên hoan phim</Tag>}
              {!(film.filmPublished && film.filmSellOnline) && (
                <Tooltip title="Phim đang ẩn hoặc tắt bán online nên chưa lên website">
                  <Tag color="warning">Phim đang ẩn/tắt bán online</Tag>
                </Tooltip>
              )}
            </div>
          </div>
        </div>
      )
    },
    {
      title: "Lịch chiếu",
      key: "schedule",
      width: 190,
      render: (_, film) => <ScheduleCell film={film} />
    },
    {
      title: "Số LHP",
      key: "festivalCount",
      width: 76,
      align: "center",
      render: (_, film) => (
        <Tooltip title="Số Liên hoan phim đang chứa phim này">{film.festivalCount}</Tooltip>
      )
    }
  ];

  const pageRows = options.data?.data ?? [];

  const handleAdd = () => {
    onAdd([...selected.values()]);
    setSelected(new Map());
  };

  return (
    <Modal
      open={open}
      title="Chọn phim Liên hoan phim"
      width="min(880px, calc(100vw - 48px))"
      onCancel={onClose}
      destroyOnHidden
      centered
      classNames={MODAL_CLASS_NAMES}
      footer={
        <div className="flex items-center justify-between gap-2">
          <span className="text-sm text-slate-500 dark:text-slate-400">
            Đã chọn <b>{selected.size}</b> phim
          </span>
          <div className="flex gap-2">
            <Button onClick={onClose}>Hủy</Button>
            <Button type="primary" disabled={selected.size === 0} onClick={handleAdd}>
              {selected.size ? `Thêm ${selected.size} phim` : "Thêm phim"}
            </Button>
          </div>
        </div>
      }
    >
      <div className="flex flex-col gap-3">
        <Alert
          type="info"
          showIcon
          title="Chỉ hiện phim có trạng thái Liên hoan phim (FESTIVAL) chưa bị xóa, kể cả phim chưa có lịch chiếu."
        />
        <Input.Search
          allowClear
          autoFocus
          aria-label="Tìm phim theo tên hoặc mã phim"
          placeholder="Tìm theo tên phim (không cần dấu) hoặc mã phim"
          value={keyword}
          onChange={(event) => {
            setKeyword(event.target.value);
            setCurrent(1);
          }}
        />
        {options.isError ? (
          <Alert
            type="error"
            showIcon
            title={getFestivalErrorMessage(options.error, "Không tải được danh sách phim")}
            action={
              <Button size="small" onClick={() => void options.refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (
          <Table<FestivalFilmOption>
            rowKey="filmId"
            size="small"
            bordered
            columns={columns}
            dataSource={pageRows}
            loading={options.isFetching}
            // Cuộn trong bảng để thanh phân trang luôn thấy được ở màn 768px.
            scroll={{ x: 560, y: "max(220px, calc(100vh - 440px))" }}
            locale={{
              emptyText: debouncedKeyword
                ? "Không tìm thấy phim phù hợp"
                : "Chưa có phim nào ở trạng thái Liên hoan phim"
            }}
            rowSelection={{
              selectedRowKeys: [...selected.keys()],
              preserveSelectedRowKeys: true,
              getCheckboxProps: (film) => ({
                disabled: existing.has(film.filmId),
                "aria-label": `Chọn phim ${film.filmName ?? film.filmId}`
              }),
              onChange: (keys, rows) => {
                setSelected((previous) => {
                  const next = new Map<number, FestivalFilmOption>();
                  const byId = new Map(
                    [...previous.values(), ...rows.filter(Boolean)].map((row) => [row.filmId, row])
                  );
                  keys.forEach((key) => {
                    const row = byId.get(Number(key));
                    if (row) next.set(row.filmId, row);
                  });
                  return next;
                });
              }
            }}
            pagination={{
              current,
              pageSize,
              total: options.data?.total ?? 0,
              size: "small",
              showSizeChanger: true,
              pageSizeOptions: [10, 20, 50],
              onChange: (nextPage, nextPageSize) => {
                setCurrent(nextPageSize !== pageSize ? 1 : nextPage);
                setPageSize(nextPageSize);
              },
              showTotal: (total) => `${formatNumber(total)} phim`
            }}
          />
        )}
      </div>
    </Modal>
  );
};

export default FestivalFilmPickerModal;
