// Dữ liệu của kế hoạch đang mở: phim, suất, phòng, chính sách ngày, quyền và suất của kế hoạch khác đang giữ phòng.
import { filmsApi } from "@renderer/api/films.api";
import { holidaysApi } from "@renderer/api/holidays.api";
import { planCinemasApi } from "@renderer/api/planCinemas.api";
import { filmsKey } from "@renderer/hooks/films/keys";
import { holidaysKeys } from "@renderer/hooks/holidays/keys";
import { planCinemasKeys } from "@renderer/hooks/planCinemas/keys";
import { usePlanCinemaDetail } from "@renderer/hooks/planCinemas/usePlanCinemaDetail";
import { usePlanFilmList } from "@renderer/hooks/planFilms/usePlanFilmList";
import { planScreeningsKeys } from "@renderer/hooks/planScreenings/keys";
import {
  fetchAllPlanScreenings,
  screeningsOfOtherPlansQuery,
  useScreeningsOfPlan
} from "@renderer/hooks/planScreenings/planScreeningLists";
import { useScreeningRooms } from "@renderer/hooks/screeningRooms/useScreeningRooms";
import { usePricingRules } from "@renderer/hooks/ticketPrices/usePricingRules";
import { compareNaturalText } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type {
  FilmProps,
  HolidayProps,
  PlanCinemaProps,
  PlanScreeningDetailProps
} from "@shared/types";
import {
  keepPreviousData,
  queryOptions,
  useQueries,
  useQuery,
  useQueryClient,
  type UseQueryResult
} from "@tanstack/react-query";
import dayjs from "dayjs";
import { useCallback, useMemo, useState } from "react";
import { isPlanHoldingRooms } from "../lib/planStatus";
import {
  filmColor,
  filmEditions,
  markConflicts,
  roomLabel,
  shiftDate,
  toDateRanges,
  toScreening,
  type Screening,
  type SlotFilm
} from "../lib/schedule";

/** Kế hoạch dài hơn số ngày này chỉ liệt kê các ngày có suất và chỉ đối chiếu kế hoạch khác ở ngày đang xem. */
const MAX_DAYS = 62;

/** Tên và trạng thái của các kế hoạch khác đang có suất: để ghi tên và bỏ kế hoạch đã lưu trữ hoặc đã xóa. */
const plansByIdsQuery = (ids: number[]) =>
  queryOptions({
    queryKey: planCinemasKeys.byIds(ids),
    queryFn: async () =>
      (await planCinemasApi.getAll({ current: 1, pageSize: ids.length, ids })).data,
    enabled: ids.length > 0
  });
const planIdsOf = (items: PlanScreeningDetailProps[]) =>
  [...new Set(items.map((item) => item.planCinemaId))].sort((left, right) => left - right);

const toHeldSlots = (items: PlanScreeningDetailProps[], plans: PlanCinemaProps[]): Screening[] => {
  const byId = new Map(plans.map((plan) => [plan.id, plan]));
  return items.flatMap((raw) => {
    const plan = byId.get(raw.planCinemaId);
    if (plan && !isPlanHoldingRooms(plan)) return [];
    return [{ ...toScreening(raw), planName: plan?.name ?? "kế hoạch khác" }];
  });
};

/** Hai khoảng ngày có thể gối nhau nên bỏ suất lặp theo id. */
const combineScreenings = (results: UseQueryResult<PlanScreeningDetailProps[]>[]) => ({
  items: [
    ...new Map(
      results.flatMap((result) => result.data ?? []).map((item) => [item.id, item] as const)
    ).values()
  ],
  isError: results.some((result) => result.isError)
});
const combineDays = (results: UseQueryResult<HolidayProps[]>[]) =>
  results.flatMap((result) => result.data ?? []);
const combineFilms = (results: UseQueryResult<FilmProps>[]) =>
  results.flatMap((result) => (result.data ? [result.data] : []));

const NO_FILMS: never[] = [];

export const usePlanWorkspace = (planId: number | undefined) => {
  const { can } = usePermission();
  const queryClient = useQueryClient();
  const [watched, setWatched] = useState("|");
  /** Ngày hoặc tuần đang xem, có thể nằm ngoài khoảng ngày của kế hoạch. */
  const watchDays = useCallback((from: string, to = from) => setWatched(`${from}|${to}`), []);
  const plan = usePlanCinemaDetail(planId);
  const filmsQuery = usePlanFilmList(planId);
  const screeningsQuery = useScreeningsOfPlan(planId);
  const roomsQuery = useScreeningRooms({ current: 1, pageSize: 100, hidden: false });
  const rules = usePricingRules();

  const rooms = useMemo(
    () =>
      (roomsQuery.data?.data ?? [])
        .map((room) => ({ ...room, name: roomLabel(room.name) }))
        .sort((a, b) => compareNaturalText(a.name, b.name)),
    [roomsQuery.data]
  );
  const films = filmsQuery.data ?? NO_FILMS;

  // Danh sách suất không trả phiên bản phim: lấy từ phim của kế hoạch, phim không còn trong kế hoạch thì tra chi tiết.
  const outsideFilmIds = useMemo(() => {
    if (!filmsQuery.data) return [];
    const inPlan = new Set(films.map((item) => item.filmId));
    return [...new Set((screeningsQuery.data ?? []).map((item) => item.filmId))].filter(
      (filmId) => filmId && !inPlan.has(filmId)
    );
  }, [films, filmsQuery.data, screeningsQuery.data]);
  const outsideFilms = useQueries({
    queries: outsideFilmIds.map((filmId) => ({
      queryKey: filmsKey.getDetail(filmId),
      queryFn: () => filmsApi.getDetail(filmId)
    })),
    combine: combineFilms
  });
  const slotFilms = useMemo(
    () =>
      new Map<number, SlotFilm>([
        ...outsideFilms.map(
          (film) =>
            [
              film.id,
              {
                id: film.id,
                name: film.filmName,
                versionCode: film.versionCode ?? "",
                duration: film.duration ?? 0
              }
            ] as const
        ),
        ...films.map(
          (item) =>
            [
              item.filmId,
              {
                id: item.filmId,
                name: item.film?.filmName ?? `#${item.filmId}`,
                versionCode: item.film?.versionCode ?? "",
                duration: item.film?.duration ?? 0
              }
            ] as const
        )
      ]),
    [films, outsideFilms]
  );
  const screenings = useMemo<Screening[]>(
    () =>
      markConflicts(
        (screeningsQuery.data ?? []).map((raw) => {
          const item = toScreening(raw);
          return {
            ...item,
            versionCode: slotFilms.get(item.filmId)?.versionCode || item.versionCode
          };
        })
      ),
    [screeningsQuery.data, slotFilms]
  );

  // Màu theo tên phim: bản 2D và 3D của một phim cùng màu, kéo sắp xếp phim không làm đổi màu.
  const { colorOf, editionOf } = useMemo(() => {
    const names = new Map(
      [
        ...films.map((item) => [item.filmId, item.film?.filmName ?? `#${item.filmId}`] as const),
        ...screenings.map((item) => [item.filmId, item.filmName] as const)
      ].sort(([left], [right]) => left - right)
    );
    const unique = [...new Set(names.values())];
    const editions = filmEditions(unique);
    return {
      colorOf: (filmId: number) => filmColor(unique.indexOf(names.get(filmId) ?? "")),
      /** Nhãn bản phim khi kế hoạch có nhiều bản của cùng một phim. */
      editionOf: (filmId: number) => editions.get(names.get(filmId) ?? "")
    };
  }, [films, screenings]);

  /** Các ngày của kế hoạch: ngày có suất + khoảng ngày của kế hoạch (nếu có), tối thiểu 7 ngày để lập mới. */
  const days = useMemo(() => {
    const used = screenings.map((item) => item.date);
    const bounds = [plan.data?.startDate, plan.data?.endDate].flatMap((value) =>
      value && dayjs(value).isValid() ? [dayjs(value).format("YYYY-MM-DD")] : []
    );
    const dates = [...used, ...bounds].sort();
    const from = dates[0] ?? dayjs().add(1, "day").format("YYYY-MM-DD");
    const last = dates[dates.length - 1] ?? shiftDate(from, 6);
    if (dayjs(last).diff(dayjs(from), "day") >= MAX_DAYS && used.length > 0) {
      return [...new Set(used)].sort();
    }
    const list: string[] = [];
    for (let day = from; day <= last && list.length < MAX_DAYS; day = shiftDate(day, 1)) {
      list.push(day);
    }
    return list;
  }, [plan.data, screenings]);

  // Suất của kế hoạch khác trong cùng khoảng ngày, và ở những ngày đang xem nếu nằm ngoài kế hoạch: phòng đã bị giữ.
  const firstDay = days[0];
  const lastDay = days[days.length - 1];
  const isLongPlan = dayjs(lastDay).diff(dayjs(firstDay), "day") >= MAX_DAYS;
  const [watchedFrom, watchedTo] = watched.split("|");
  const ranges: [string, string][] = [
    ...(isLongPlan ? [] : [[firstDay, lastDay] as [string, string]]),
    ...(watchedFrom && (isLongPlan || watchedFrom < firstDay || watchedTo > lastDay)
      ? [[watchedFrom, watchedTo] as [string, string]]
      : [])
  ];
  const isReady = Boolean(screeningsQuery.data && plan.data);
  const otherRaws = useQueries({
    queries: ranges.map(([from, to]) => {
      const query = screeningsOfOtherPlansQuery(planId, from, to);
      return { ...query, enabled: isReady };
    }),
    combine: combineScreenings
  });
  const otherPlanIds = useMemo(() => planIdsOf(otherRaws.items), [otherRaws.items]);
  const otherPlans = useQuery({
    ...plansByIdsQuery(otherPlanIds),
    placeholderData: keepPreviousData
  });
  const others = useMemo(
    () => toHeldSlots(otherRaws.items, otherPlans.data ?? []),
    [otherPlans.data, otherRaws.items]
  );
  const busy = useMemo(() => [...screenings, ...others], [others, screenings]);

  /**
   * Mọi suất đang giữ phòng trong các ngày cần xếp, luôn đọc mới ngay trước khi lưu: người khác có thể vừa xếp suất ở
   * máy khác, và backend không kiểm tra trùng giờ khi dời suất.
   */
  const loadBusy = async (dates: string[]): Promise<Screening[]> => {
    const raws = (
      await Promise.all(
        toDateRanges(dates).map(([fromDate, toDate]) =>
          fetchAllPlanScreenings({ fromDate, toDate })
        )
      )
    ).flat();
    const own = raws.filter((item) => item.planCinemaId === planId);
    const rest = raws.filter((item) => item.planCinemaId !== planId);
    const ids = planIdsOf(rest);
    const plans = ids.length ? await queryClient.fetchQuery(plansByIdsQuery(ids)) : [];
    return [...own.map(toScreening), ...toHeldSlots(rest, plans)];
  };

  const years = useMemo(
    () => [
      ...new Set(
        [...days, watchedFrom, watchedTo].filter(Boolean).map((day) => Number(day.slice(0, 4)))
      )
    ],
    [days, watchedFrom, watchedTo]
  );
  const dayRows = useQueries({
    queries: years.map((year) => ({
      queryKey: holidaysKeys.year(year),
      queryFn: () => holidaysApi.getYear(year)
    })),
    combine: combineDays
  });
  const dayInfo = useMemo(
    () => new Map<string, HolidayProps>(dayRows.map((day) => [day.dateValue.slice(0, 10), day])),
    [dayRows]
  );

  const canUpdate = can("plan_cinema", "update");
  return {
    planId,
    plan: plan.data,
    films,
    slotFilms,
    screenings,
    others,
    /** Suất của kế hoạch này và của kế hoạch khác: đều chặn xếp trùng phòng, trùng giờ. */
    busy,
    loadBusy,
    watchDays,
    rooms,
    days,
    dayInfo,
    rules: rules.data ?? null,
    isRulesLoading: rules.isLoading,
    colorOf,
    editionOf,
    can: {
      view: can("plan_cinema", "view"),
      update: canUpdate,
      delete: can("plan_cinema", "delete"),
      online: canUpdate || can("online_showtime_booking", "update")
    },
    isLoading: plan.isLoading || filmsQuery.isLoading || screeningsQuery.isLoading,
    isFetching: filmsQuery.isFetching || screeningsQuery.isFetching,
    /** Chưa có dữ liệu để hiển thị. */
    isLoadError:
      (plan.isError && !plan.data) ||
      (filmsQuery.isError && !filmsQuery.data) ||
      (screeningsQuery.isError && !screeningsQuery.data),
    /** Đang hiển thị dữ liệu cũ hoặc thiếu vì lần tải gần nhất lỗi. */
    isIncomplete:
      plan.isError ||
      filmsQuery.isError ||
      screeningsQuery.isError ||
      roomsQuery.isError ||
      otherRaws.isError,
    refetch: () =>
      Promise.all([
        plan.refetch(),
        filmsQuery.refetch(),
        roomsQuery.refetch(),
        queryClient.invalidateQueries({ queryKey: planScreeningsKeys.all }),
        queryClient.invalidateQueries({ queryKey: planCinemasKeys.all })
      ])
  };
};
export type PlanWorkspace = ReturnType<typeof usePlanWorkspace>;
