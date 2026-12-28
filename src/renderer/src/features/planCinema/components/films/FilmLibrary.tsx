import { PlusOutlined, SearchOutlined } from "@ant-design/icons";
import { useFilms } from "@renderer/hooks/films/useFilms";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { cn, formatMoney, formatNumber } from "@renderer/lib/utils";
import type { FilmProps } from "@shared/types";
import { Button, Checkbox, Drawer, Empty, Input, Segmented, Spin } from "antd";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import { useFilmActions } from "../../hooks/useFilmActions";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import VersionTag from "./VersionTag";

/** Thư viện phim: tìm, lọc phiên bản, chọn nhiều bằng cách bấm cả dòng, giữ lựa chọn khi đổi trang/tìm kiếm. */
const FilmLibrary = ({ ws, onAdded }: { ws: PlanWorkspace; onAdded: () => void }) => {
  const { add } = useFilmActions(ws);
  const [search, setSearch] = useState("");
  const [version, setVersion] = useState<"all" | "2D" | "3D">("all");
  const [hideAdded, setHideAdded] = useState(true);
  const [picked, setPicked] = useState<FilmProps[]>([]);
  const [saving, setSaving] = useState(false);
  const filmName = useDebounce(search.trim(), 250);
  const { data, isFetching } = useFilms({
    current: 1,
    pageSize: 100,
    filmName,
    sortBy: "premieredDay.desc"
  });
  const inPlan = useMemo(() => new Set(ws.films.map((film) => film.filmId)), [ws.films]);
  const films = (data?.data ?? []).filter(
    (film) =>
      (version === "all" || film.versionCode === version) && !(hideAdded && inPlan.has(film.id))
  );
  const toggle = (film: FilmProps) => {
    if (inPlan.has(film.id)) return;
    setPicked((list) =>
      list.some((item) => item.id === film.id)
        ? list.filter((item) => item.id !== film.id)
        : [...list, film]
    );
  };

  return (
    <div className="@container flex h-full min-h-0 flex-col gap-2">
      <Input
        allowClear
        autoFocus
        prefix={<SearchOutlined />}
        placeholder="Tìm phim theo tên"
        value={search}
        onChange={(event) => setSearch(event.target.value)}
      />
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented
          size="small"
          value={version}
          onChange={setVersion}
          options={[
            { value: "all", label: "Tất cả" },
            { value: "2D", label: "2D" },
            { value: "3D", label: "3D" }
          ]}
        />
        <Checkbox checked={hideAdded} onChange={(event) => setHideAdded(event.target.checked)}>
          <span className="text-xs">Ẩn phim đã có</span>
        </Checkbox>
      </div>
      <div className="min-h-0 flex-1 overflow-y-auto rounded-md border border-(--ant-color-border-secondary)">
        <Spin spinning={isFetching} size="small">
          {films.map((film) => {
            const added = inPlan.has(film.id);
            const checked = picked.some((item) => item.id === film.id);
            return (
              <button
                key={film.id}
                type="button"
                disabled={added}
                onClick={() => toggle(film)}
                className={cn(
                  "flex w-full items-center gap-2.5 border-b border-(--ant-color-border-secondary) px-2.5 py-1.5 text-left last:border-b-0",
                  added ? "cursor-default opacity-50" : "cursor-pointer hover:bg-primary/8",
                  checked && "bg-primary/10 dark:bg-primary/25"
                )}
              >
                <Checkbox checked={checked || added} disabled={added} tabIndex={-1} />
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 text-sm leading-4.5">{film.filmName}</span>
                  <span className="block text-xs text-(--ant-color-text-secondary)">
                    {film.duration} phút ·{" "}
                    <span className="hidden @min-[300px]:inline">Khởi chiếu </span>
                    {dayjs(film.premieredDay).format("DD/MM/YYYY")}
                    {film.proposedPrice > 0 && ` · +${formatMoney(film.proposedPrice)}`}
                  </span>
                </span>
                <VersionTag code={film.versionCode} />
              </button>
            );
          })}
          {films.length === 0 && !isFetching && (
            <Empty
              className="py-6"
              image={Empty.PRESENTED_IMAGE_SIMPLE}
              description="Không có phim phù hợp"
            />
          )}
        </Spin>
      </div>
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-(--ant-color-text-secondary)">
          {picked.length ? `Đã chọn ${picked.length} phim` : `${formatNumber(films.length)} phim`}
        </span>
        <Button
          type="primary"
          loading={saving}
          disabled={picked.length === 0}
          onClick={async () => {
            setSaving(true);
            const isAdded = await add(picked.map((film) => film.id));
            setSaving(false);
            if (isAdded) onAdded();
          }}
        >
          Thêm {picked.length || ""} phim
        </Button>
      </div>
    </div>
  );
};

export const AddFilmsButton = ({
  ws,
  label = "Thêm phim",
  type = "primary",
  size
}: {
  ws: PlanWorkspace;
  label?: string;
  type?: "primary" | "default";
  size?: "small";
}) => {
  const [open, setOpen] = useState(false);
  if (!ws.can.update) return null;
  return (
    <>
      <Button size={size} type={type} icon={<PlusOutlined />} onClick={() => setOpen(true)}>
        {label}
      </Button>
      <Drawer
        open={open}
        onClose={() => setOpen(false)}
        title="Thêm phim cho kế hoạch"
        size={460}
        destroyOnHidden
      >
        <FilmLibrary ws={ws} onAdded={() => setOpen(false)} />
      </Drawer>
    </>
  );
};
