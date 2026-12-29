// Dữ liệu mẫu dùng chung cho test của màn Lập kế hoạch chiếu phim.
import type { PlanFilmProps, PlanPricingProps, PlanScreeningDetailProps } from "@shared/types";
import type { PlanWorkspace } from "./hooks/usePlanWorkspace";
import { markConflicts, toScreening, type Screening, type SlotFilm } from "./lib/schedule";

export const DATE = "2099-01-05";
export const FILMS: SlotFilm[] = [
  { id: 1, name: "Kẻ gác đêm", versionCode: "2D", duration: 100 },
  { id: 2, name: "Đại dương xanh", versionCode: "3D", duration: 140 }
];
export const ROOMS = [1, 2, 3].map((id) => ({ id, name: `Phòng ${id}` }));

export const RULES = {
  ruleVersion: "holiday-v3.2",
  schema: { holidayPriceMode: true, promotionExclusion: true, screeningPolicy: true },
  ready: true,
  enforcedPolicies: ["U22"]
};

export const PRICING: PlanPricingProps = {
  dayPartId: 7,
  pricings: { D: 95000, T: 80000, V: 85000 },
  dateValue: DATE,
  time: "19:00",
  baseDateTypeId: 1,
  isHoliday: false,
  holidayName: null,
  isPromotionExcluded: false,
  applyHolidayPrice: null,
  effectiveDateTypeId: 1,
  pricingReason: "BASE",
  dayPartName: "Từ 17h đến 23:00",
  pricingVersion: "aaaa"
};
export const HOLIDAY_PRICING: PlanPricingProps = {
  ...PRICING,
  dayPartId: 17,
  pricings: { D: 105000, T: 90000, V: 95000 },
  isHoliday: true,
  holidayName: "Ngày văn hóa",
  applyHolidayPrice: true,
  effectiveDateTypeId: 2,
  pricingReason: "HOLIDAY",
  dayPartName: "Ngày lễ",
  pricingVersion: "bbbb"
};

/** Suất đúng dạng `GET /plan-screenings` trả về (không có phiên bản phim). */
export const rawScreening = (
  id: number,
  time: string,
  extra: Partial<PlanScreeningDetailProps> = {}
) => {
  const film = FILMS.find((item) => item.id === (extra.filmId ?? 1))!;
  const roomId = extra.roomId ?? 1;
  const projectDate = extra.projectDate ?? DATE;
  return {
    id,
    planCinemaId: 1,
    filmId: film.id,
    roomId,
    projectDate,
    projectTime: `${projectDate}T${time}:00`,
    priceOfPosition1: "D:95000",
    priceOfPosition2: "T:80000",
    priceOfPosition3: "V:85000",
    priceOfPosition4: "",
    isOnlineSelling: 1,
    filmInfo: { id: film.id, filmName: film.name, duration: film.duration },
    roomInfo: { id: roomId, name: `Phòng ${roomId}` },
    u22Policy: { source: "SCREENING_POLICY", u22Enabled: true, priceMode: "LIST" },
    ...extra
  } as unknown as PlanScreeningDetailProps;
};
export const screening = (...args: Parameters<typeof rawScreening>): Screening =>
  toScreening(rawScreening(...args));

/** Dữ liệu kế hoạch dựng sẵn, cho test chỉ cần form hoặc thao tác suất. */
export const fakeWorkspace = (extra: Partial<PlanWorkspace> = {}): PlanWorkspace => {
  const screenings = markConflicts(extra.screenings ?? []);
  const others = extra.others ?? [];
  const busy = [...screenings, ...others];
  return {
    planId: 1,
    films: FILMS.map((film) => ({
      planCinemaId: 1,
      filmId: film.id,
      film: { filmName: film.name, versionCode: film.versionCode, duration: film.duration }
    })) as unknown as PlanFilmProps[],
    slotFilms: new Map(FILMS.map((film) => [film.id, film])),
    screenings,
    others,
    busy,
    loadBusy: async () => busy,
    rooms: ROOMS,
    days: [DATE],
    addDays: () => undefined,
    removeDay: () => undefined,
    dayInfo: new Map(),
    rules: RULES,
    isRulesLoading: false,
    colorOf: () => "#1677ff",
    editionOf: () => undefined,
    can: { view: true, update: true, delete: true, online: true },
    isIncomplete: false,
    ...extra
  } as unknown as PlanWorkspace;
};
