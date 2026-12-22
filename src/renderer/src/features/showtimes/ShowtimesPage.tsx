import { usePlanScreeningsByDate } from "@renderer/hooks/planScreenings/usePlanScreeningsByDate";
import { useRealtimeClock } from "@renderer/hooks/useRealtimeClock";
import { useHideApiEnvironmentBadge } from "@renderer/lib/apiEnvironmentBadgeVisibility";
import { DetailPlanScreeningProps, PlanScreeningProps } from "@shared/types";
import { Button, Checkbox, DatePicker, Table } from "antd";
import dayjs from "dayjs";
import { parseAsBoolean, useQueryState } from "nuqs";
import { startTransition, useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useSearchParams } from "react-router";
import type { DatePickerProps, TableProps } from "antd";
import type { Dayjs } from "dayjs";

import customParseFormat from "dayjs/plugin/customParseFormat";
import { usePlanScreeningsAvailableDates } from "@renderer/hooks/planScreenings/usePlanScreeningsAvailableDates";
import RefreshButton from "@renderer/components/RefreshButton";
import { cn, isPlanScreeningLocked } from "@renderer/lib/utils";

dayjs.extend(customParseFormat);

const LAST_SELECTED_SHOWTIME_ID_KEY = "showtimes:last-selected-plan-screening-id";
const LAST_SELECTED_SHOWTIME_DATE_KEY = "showtimes:last-selected-date";
const SHOULD_RESTORE_SELECTED_SHOWTIME_KEY = "showtimes:restore-last-selected";

const capitalizeFirstLetter = (value: string) =>
  value ? value.charAt(0).toUpperCase() + value.slice(1) : value;

const ShowtimesPage = () => {
  // Màn bán vé (chọn suất chiếu): nhân viên bán không cần nhãn môi trường (NCC 22/12/2026)
  useHideApiEnvironmentBadge();
  const location = useLocation();
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const tick = useRealtimeClock();
  const callbackUrl = searchParams.get("callbackUrl");
  const id = searchParams.get("id");
  const returnTo = searchParams.get("returnTo");
  const reopenOrderId = searchParams.get("reopenOrderId");
  const autoOpenPlanScreening = searchParams.get("autoOpenPlanScreening");
  const shouldResetDate = searchParams.get("resetDate") === "1";
  const isSwapSeatsFlow = callbackUrl === "/order-history/swap-seats";

  const [date, setDate] = useQueryState("date", {
    defaultValue: dayjs().format("YYYY-MM-DD")
  });
  const [showPast, setShowPast] = useQueryState("showPast", parseAsBoolean.withDefault(false));
  const today = dayjs().format("YYYY-MM-DD");
  const [lastSelectedPlanScreeningId, setLastSelectedPlanScreeningId] = useState<number | null>(
    null
  );

  useEffect(() => {
    const shouldRestoreSelectedShowtime =
      sessionStorage.getItem(SHOULD_RESTORE_SELECTED_SHOWTIME_KEY) === "1";
    const storedDate = sessionStorage.getItem(LAST_SELECTED_SHOWTIME_DATE_KEY);
    const storedId = sessionStorage.getItem(LAST_SELECTED_SHOWTIME_ID_KEY);

    if (shouldRestoreSelectedShowtime && storedDate === date && storedId) {
      const parsedId = Number(storedId);
      sessionStorage.removeItem(SHOULD_RESTORE_SELECTED_SHOWTIME_KEY);
      setLastSelectedPlanScreeningId(Number.isNaN(parsedId) ? null : parsedId);
      return;
    }

    sessionStorage.removeItem(SHOULD_RESTORE_SELECTED_SHOWTIME_KEY);
    sessionStorage.removeItem(LAST_SELECTED_SHOWTIME_ID_KEY);
    sessionStorage.removeItem(LAST_SELECTED_SHOWTIME_DATE_KEY);
    setLastSelectedPlanScreeningId(null);
  }, [date]);

  useEffect(() => {
    if (!shouldResetDate) return;

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("resetDate");

    if (date !== today) {
      void setDate(today);
    }

    setSearchParams(nextSearchParams, { replace: true });
  }, [date, searchParams, setDate, setSearchParams, shouldResetDate, today]);

  useEffect(() => {
    if (!isSwapSeatsFlow) {
      return;
    }

    if (dayjs(date, "YYYY-MM-DD").isBefore(dayjs(), "day")) {
      void setDate(today);
    }

    if (showPast) {
      void setShowPast(false);
    }
  }, [date, isSwapSeatsFlow, setDate, setShowPast, showPast, today]);

  useEffect(() => {
    if (!callbackUrl || !id || !autoOpenPlanScreening) {
      return;
    }

    const returnToSearchParams = new URLSearchParams(searchParams);
    returnToSearchParams.delete("autoOpenPlanScreening");
    const showtimesReturnTo = `${location.pathname}${
      returnToSearchParams.toString() ? `?${returnToSearchParams.toString()}` : ""
    }`;

    const nextSearchParams = new URLSearchParams({
      "plan-screening": autoOpenPlanScreening,
      returnTo: showtimesReturnTo
    });

    if (returnTo) {
      nextSearchParams.set("successReturnTo", returnTo);
    }

    if (reopenOrderId) {
      nextSearchParams.set("reopenOrderId", reopenOrderId);
    }

    navigate(`${callbackUrl}/${id}?${nextSearchParams.toString()}`);
  }, [
    autoOpenPlanScreening,
    callbackUrl,
    id,
    location.pathname,
    navigate,
    reopenOrderId,
    returnTo,
    searchParams
  ]);

  const fromDate = dayjs(date, "YYYY-MM-DD").startOf("month").format("DD-MM-YYYY");
  const toDate = dayjs(date, "YYYY-MM-DD").add(1, "month").endOf("month").format("DD-MM-YYYY");

  const { data, isFetching, refetch } = usePlanScreeningsByDate(date);
  const { data: showDates } = usePlanScreeningsAvailableDates(fromDate, toDate);

  const showDateSet = new Set(showDates?.map((d) => dayjs(d, "DD-MM-YYYY").format("YYYY-MM-DD")));

  const filteredList = useMemo(() => {
    if (!data) return [];
    const selected = dayjs(date, "YYYY-MM-DD");
    const today = dayjs();
    const isPastDay = selected.isBefore(today, "day");
    const isToday = selected.isSame(today, "day");

    if (isPastDay) {
      return showPast ? data.map((f) => ({ ...f, details: [...f.details] })) : [];
    }

    if (!isToday) {
      return data.map((f) => ({ ...f, details: [...f.details] }));
    }

    void tick;

    return data
      .map((film) => ({
        ...film,
        details: showPast
          ? [...film.details]
          : film.details.filter(
              (detail) => !isPlanScreeningLocked(selected.format("YYYY-MM-DD"), detail.projectTime)
            )
      }))
      .filter((film) => film.details.length > 0);
  }, [data, showPast, date, tick]);

  const columns: TableProps<PlanScreeningProps>["columns"] = [
    {
      title: "STT",
      width: 50,
      render: (_, __, index) => index + 1,
      fixed: "left",
      align: "center"
    },
    {
      title: "Phim",
      dataIndex: "filmName",
      fixed: "left",
      width: 350,
      render: (value: string) => <span className="font-semibold text-sm">{value}</span>
    },
    {
      title: "Suất chiếu",
      dataIndex: "details",
      render: (showtimes: DetailPlanScreeningProps[]) => (
        <div className="flex flex-wrap gap-1.5">
          {showtimes.map((s) => {
            const now = dayjs();
            const selectedDate = dayjs(date, "YYYY-MM-DD");
            const isPastDay = selectedDate.isBefore(now, "day");
            const isToday = selectedDate.isSame(now, "day");
            const isPastShowtime = isPlanScreeningLocked(
              selectedDate.format("YYYY-MM-DD"),
              s.projectTime
            );
            const isFutureShowtime = !isPastShowtime;
            const isDisabledShowtime = isSwapSeatsFlow && (isPastDay || isPastShowtime);
            const isLastSelectedShowtime = lastSelectedPlanScreeningId === s.planScreeningsId;

            return (
              <Button
                key={s.projectTime}
                type="default"
                danger={isPastDay || (!isFutureShowtime && isToday)}
                disabled={isDisabledShowtime}
                className={cn(
                  "w-14!",
                  isLastSelectedShowtime &&
                    "border-primary bg-primary text-white shadow-[0_10px_24px_rgba(70,79,180,0.28)] hover:border-primary hover:bg-primary hover:text-white dark:border-primary dark:bg-primary dark:text-white"
                )}
                aria-pressed={isLastSelectedShowtime}
                onClick={() => {
                  sessionStorage.setItem(SHOULD_RESTORE_SELECTED_SHOWTIME_KEY, "1");
                  sessionStorage.setItem(LAST_SELECTED_SHOWTIME_ID_KEY, String(s.planScreeningsId));
                  sessionStorage.setItem(LAST_SELECTED_SHOWTIME_DATE_KEY, date);
                  setLastSelectedPlanScreeningId(s.planScreeningsId);

                  startTransition(() => {
                    if (callbackUrl && id) {
                      const nextSearchParams = new URLSearchParams({
                        "plan-screening": String(s.planScreeningsId)
                      });

                      if (returnTo) {
                        nextSearchParams.set("returnTo", returnTo);
                      }

                      if (reopenOrderId) {
                        nextSearchParams.set("reopenOrderId", reopenOrderId);
                      }

                      navigate(`${callbackUrl}/${id}?${nextSearchParams.toString()}`);
                    } else {
                      const nextSearchParams = new URLSearchParams({
                        returnTo: `${location.pathname}${location.search}`
                      });

                      navigate(
                        `/plan-screening/${s.planScreeningsId}?${nextSearchParams.toString()}`,
                        { replace: true }
                      );
                    }
                  });
                }}
              >
                {dayjs(s.projectTime).format("HH:mm")}
              </Button>
            );
          })}
        </div>
      )
    }
  ];

  const cellRender: DatePickerProps<Dayjs>["cellRender"] = (current, info) => {
    if (info.type !== "date") return info.originNode;

    const dateKey = (current as Dayjs).format("YYYY-MM-DD");
    const hasShow = showDateSet.has(dateKey);

    return (
      <div
        className={cn(
          "ant-picker-cell-inner flex items-center justify-center",
          hasShow && "text-orange-500 font-bold"
        )}
      >
        {(current as Dayjs).date()}
      </div>
    );
  };

  const disabledDate: DatePickerProps<Dayjs>["disabledDate"] = (current) =>
    isSwapSeatsFlow ? current.isBefore(dayjs().startOf("day"), "day") : false;

  return (
    <div className="relative flex-1 min-h-screen text-black dark:text-white">
      <div className="pointer-events-none absolute inset-0">
        <div className="absolute inset-0 bg-app-bg" />
        <div className="absolute inset-0 bg-[linear-gradient(155deg,rgba(244,250,246,0.97),rgba(229,240,233,0.9)_34%,rgba(213,227,218,0.84)_100%)] dark:bg-[linear-gradient(145deg,#050609_0%,#101116_36%,#19181b_68%,#06070a_100%)]" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_16%_20%,rgba(59,130,246,0.08),transparent_24%),radial-gradient(circle_at_84%_16%,rgba(16,185,129,0.12),transparent_24%),radial-gradient(circle_at_52%_78%,rgba(34,197,94,0.08),transparent_26%)] dark:bg-[radial-gradient(ellipse_at_50%_-12%,rgba(245,213,148,0.18),transparent_42%),radial-gradient(ellipse_at_12%_18%,rgba(148,163,184,0.12),transparent_30%),radial-gradient(ellipse_at_88%_22%,rgba(217,119,6,0.1),transparent_34%)]" />
        <div className="absolute inset-0 bg-[linear-gradient(180deg,rgba(255,255,255,0.18),rgba(255,255,255,0.04)_34%,rgba(255,255,255,0)_100%)] dark:bg-[linear-gradient(180deg,rgba(255,244,214,0.07),rgba(255,255,255,0.014)_30%,rgba(0,0,0,0.18)_100%)]" />
        <div className="absolute inset-0 opacity-18 bg-[linear-gradient(rgba(71,85,105,0.05)_1px,transparent_1px),linear-gradient(90deg,rgba(71,85,105,0.05)_1px,transparent_1px)] bg-size-[42px_42px] dark:opacity-[0.055] dark:bg-[linear-gradient(rgba(250,240,220,0.08)_1px,transparent_1px),linear-gradient(90deg,rgba(250,240,220,0.04)_1px,transparent_1px)]" />
        <div className="absolute -top-10 left-4 h-56 w-56 rounded-full bg-sky-300/26 blur-3xl dark:hidden" />
        <div className="absolute top-10 right-0 h-72 w-72 rounded-full bg-emerald-200/22 blur-3xl dark:hidden" />
        <div className="absolute bottom-0 left-1/3 h-64 w-64 rounded-full bg-green-200/18 blur-3xl dark:hidden" />
        <div className="absolute inset-0 hidden bg-[linear-gradient(112deg,transparent_0%,transparent_28%,rgba(250,240,220,0.085)_45%,transparent_62%,transparent_100%)] dark:block" />
        <div className="absolute inset-0 hidden bg-[radial-gradient(ellipse_at_center,transparent_0%,transparent_46%,rgba(0,0,0,0.64)_100%)] dark:block" />
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_center,transparent_0%,transparent_56%,rgba(6,18,12,0.1)_100%)] dark:hidden" />
      </div>
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-slate-900/10 bg-white/12 p-4 shadow-sm backdrop-blur-xl dark:border-stone-100/12 dark:bg-black/28 dark:shadow-[0_18px_44px_rgba(0,0,0,0.24)]">
        <div className="flex items-center gap-3">
          <h2 className="font-bold text-lg">Danh sách phim đang chiếu</h2>
        </div>
        <div className="flex items-center gap-3">
          <p className="font-semibold">Ngày chiếu</p>
          <DatePicker
            value={dayjs(date)}
            format={(value) => capitalizeFirstLetter(value.format("dddd DD/MM/YYYY"))}
            onChange={(date) => setDate(dayjs(date).format("YYYY-MM-DD"))}
            allowClear={false}
            cellRender={cellRender}
            disabledDate={disabledDate}
            style={{ width: 200 }}
          />

          <Checkbox
            checked={showPast}
            disabled={isSwapSeatsFlow}
            onChange={(e) => void setShowPast(e.target.checked)}
          >
            Hiển thị lịch đã chiếu
          </Checkbox>
          <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
        </div>
        <Button
          onClick={() => {
            if (returnTo) {
              const nextReturnTo = new URL(returnTo, window.location.origin);

              if (reopenOrderId) {
                nextReturnTo.searchParams.set("reopenOrderId", reopenOrderId);
              }

              navigate(`${nextReturnTo.pathname}${nextReturnTo.search}`, { replace: true });
              return;
            }

            navigate(-1);
          }}
        >
          Đóng
        </Button>
      </div>

      <Table
        rootClassName="showtimes-transparent-table"
        rowKey="filmName"
        size="small"
        dataSource={filteredList || []}
        columns={columns}
        loading={isFetching}
        pagination={false}
        tableLayout="auto"
        showHeader={false}
      />
    </div>
  );
};

export default ShowtimesPage;
