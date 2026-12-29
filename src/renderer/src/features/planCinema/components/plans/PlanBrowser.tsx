import { SearchOutlined } from "@ant-design/icons";
import type { PlanStatusGroup } from "@renderer/api/planCinemas.api";
import { usePlanCinemas } from "@renderer/hooks/planCinemas/usePlanCinemas";
import { usePlanStatusCounts } from "@renderer/hooks/planCinemas/usePlanStatusCounts";
import { useDebounce } from "@renderer/hooks/useDebounce";
import { rangePresets } from "@renderer/lib/dateRangePresets";
import { cn } from "@renderer/lib/utils";
import type { PlanCinemaProps } from "@shared/types";
import { Alert, Button, DatePicker, Empty, Input, Pagination, Spin } from "antd";
import type { Dayjs } from "dayjs";
import dayjs from "dayjs";
import { useState } from "react";
import { isRejectedPlan, PLAN_STATUS_GROUPS, PLAN_STATUS_META } from "../../lib/planStatus";

const PAGE_SIZE = 10;

/** Bộ lọc trạng thái kèm số lượng. */
const StatusFilter = ({
  value,
  counts,
  onChange
}: {
  value: PlanStatusGroup;
  /** Đang tìm hoặc lọc ngày thì là số kế hoạch khớp ở từng trạng thái. */
  counts: Record<PlanStatusGroup, number | undefined>;
  onChange: (value: PlanStatusGroup) => void;
}) => {
  return (
    <div
      className="grid shrink-0 grid-cols-3 gap-1.5"
      role="tablist"
      aria-label="Trạng thái kế hoạch"
    >
      {PLAN_STATUS_GROUPS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={value === key}
          onClick={() => onChange(key)}
          className={cn(
            "flex h-11 min-w-0 cursor-pointer flex-col items-center justify-center rounded-md border px-0.5 text-xs leading-4 transition-colors",
            value === key
              ? "border-primary bg-primary/10 font-semibold text-app-text dark:bg-primary/30"
              : "border-app-border text-(--ant-color-text-secondary) hover:border-primary"
          )}
        >
          <span className="max-w-full truncate">{PLAN_STATUS_META[key].label}</span>
          <span className="flex items-center gap-1.5 tabular-nums">
            <span className={cn("size-2 shrink-0 rounded-full", PLAN_STATUS_META[key].dot)} />
            {counts[key] ?? "…"}
          </span>
        </button>
      ))}
    </div>
  );
};

const PlanRow = ({
  plan,
  selected,
  focused,
  onSelect
}: {
  plan: PlanCinemaProps;
  selected: boolean;
  focused: boolean;
  onSelect: () => void;
}) => (
  <button
    type="button"
    onClick={onSelect}
    aria-current={selected}
    className={cn(
      "flex w-full cursor-pointer flex-col gap-0.5 rounded-md border-l-3 px-2.5 py-1.5 text-left transition-colors",
      selected
        ? "border-primary bg-primary/10 dark:bg-primary/30"
        : "border-transparent hover:bg-goku dark:hover:bg-white/8",
      focused && !selected && "bg-goku dark:bg-white/8"
    )}
  >
    <span className={cn("text-sm leading-5", selected && "font-semibold")}>{plan.name}</span>
    <span className="flex items-center gap-1.5 text-xs text-(--ant-color-text-secondary)">
      <span className="truncate">
        {dayjs(plan.createdOnUtc).format("DD/MM/YYYY")} · {plan.createdUser}
        {isRejectedPlan(plan.status) && " · Không được duyệt"}
      </span>
    </span>
  </button>
);

/** Tìm, lọc và chọn kế hoạch. */
const PlanBrowser = ({
  planId,
  initialStatusGroup,
  onSelect
}: {
  planId?: number;
  /** Mở đúng nhóm của kế hoạch đang xem. */
  initialStatusGroup: PlanStatusGroup;
  onSelect: (planId: number) => void;
}) => {
  const [statusGroup, setStatusGroup] = useState<PlanStatusGroup>(initialStatusGroup);
  const [search, setSearch] = useState("");
  const [range, setRange] = useState<[Dayjs | null, Dayjs | null] | null>(null);
  const [current, setCurrent] = useState(1);
  const [focusIndex, setFocusIndex] = useState(-1);
  const name = useDebounce(search.trim(), 250);
  const query = {
    name: name || undefined,
    fromDate: range?.[0]?.startOf("day").format(),
    toDate: range?.[1]?.endOf("day").format()
  };
  const filtered = Boolean(name || (query.fromDate && query.toDate));
  const { data, isFetching, isError, refetch } = usePlanCinemas({
    ...query,
    statusGroup,
    current,
    pageSize: PAGE_SIZE
  });
  const counts = usePlanStatusCounts(PLAN_STATUS_GROUPS, query);
  const changeStatus = (key: PlanStatusGroup) => {
    setStatusGroup(key);
    setCurrent(1);
    setFocusIndex(-1);
  };
  const plans = data?.data ?? [];

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setFocusIndex((index) => Math.min(plans.length - 1, Math.max(0, index + step)));
    } else if (event.key === "Enter" && plans[focusIndex]) onSelect(plans[focusIndex].id);
  };

  return (
    <div className="flex h-full min-h-0 flex-col gap-2">
      <DatePicker.RangePicker
        className="w-full shrink-0"
        format="DD/MM/YYYY"
        presets={rangePresets}
        value={range}
        onChange={(value) => {
          setRange(value);
          setCurrent(1);
          setFocusIndex(-1);
        }}
        placeholder={["Lập từ ngày", "đến ngày"]}
      />
      <Input
        allowClear
        autoFocus
        prefix={<SearchOutlined />}
        placeholder="Tìm kế hoạch theo tên"
        value={search}
        onKeyDown={onKeyDown}
        onChange={(event) => {
          setSearch(event.target.value);
          setCurrent(1);
          setFocusIndex(0);
        }}
      />
      <StatusFilter value={statusGroup} counts={counts} onChange={changeStatus} />
      <div className="min-h-0 flex-1 overflow-y-auto">
        <Spin spinning={isFetching} size="small">
          <div className="flex min-h-16 flex-col gap-0.5">
            {plans.map((plan, index) => (
              <PlanRow
                key={plan.id}
                plan={plan}
                selected={plan.id === planId}
                focused={index === focusIndex}
                onSelect={() => onSelect(plan.id)}
              />
            ))}
            {isError && !data && (
              <Alert
                type="error"
                showIcon
                title="Chưa tải được danh sách kế hoạch"
                action={
                  <Button size="small" onClick={() => void refetch()}>
                    Tải lại
                  </Button>
                }
              />
            )}
            {data && plans.length === 0 && (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={filtered ? "Không có kế hoạch nào khớp bộ lọc" : "Chưa có kế hoạch"}
              >
                {filtered &&
                  PLAN_STATUS_GROUPS.filter((key) => key !== statusGroup && counts[key]).map(
                    (key) => (
                      <Button key={key} type="link" size="small" onClick={() => changeStatus(key)}>
                        Xem {counts[key]} kết quả ở {PLAN_STATUS_META[key].label}
                      </Button>
                    )
                  )}
              </Empty>
            )}
          </div>
        </Spin>
      </div>
      {data && (
        <div className="flex shrink-0 items-center justify-between gap-1 border-t border-(--ant-color-border-secondary) pt-2">
          <span className="text-xs whitespace-nowrap text-(--ant-color-text-secondary) tabular-nums">
            {data.total > PAGE_SIZE
              ? `${(current - 1) * PAGE_SIZE + 1}–${Math.min(current * PAGE_SIZE, data.total)} / ${data.total}`
              : data.total}{" "}
            kế hoạch
          </span>
          <Pagination
            size="small"
            showLessItems
            current={current}
            pageSize={PAGE_SIZE}
            total={Math.max(1, data.total)}
            showSizeChanger={false}
            onChange={(page) => {
              setCurrent(page);
              setFocusIndex(-1);
            }}
          />
        </div>
      )}
    </div>
  );
};

export default PlanBrowser;
