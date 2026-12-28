// Dữ liệu giả của preview. Tên phim, kế hoạch, nhân viên đều là hư cấu; ngày tính theo hôm nay để preview luôn "mới".
import type { PlanScreeningPriceMode } from "@shared/types";
import dayjs, { type Dayjs } from "dayjs";

export type MockFilm = {
  id: number;
  filmName: string;
  versionCode: string;
  duration: number;
  premieredDay: string;
  proposedPrice: number;
  ageAbove: number;
  statusCode: string;
};
export type MockRoom = { id: number; name: string; floor: string; orderNo: number; hidden: false };
export type MockPlan = {
  id: number;
  name: string;
  desciption: string;
  status: number | null;
  createdOnUtc: string;
  createdUser: string;
  startDate: string;
  endDate: string;
};
export type MockPlanFilm = { planCinemaId: number; filmId: number; order: number };
export type MockScreening = {
  id: number;
  planCinemaId: number;
  filmId: number;
  roomId: number;
  /** YYYY-MM-DD */
  projectDate: string;
  /** ISO kèm múi giờ */
  projectTime: string;
  priceOfPosition1: string;
  priceOfPosition2: string;
  priceOfPosition3: string;
  priceOfPosition4: string;
  isOnlineSelling: number;
  priceMode: PlanScreeningPriceMode;
  u22Enabled: boolean;
};

export const SEAT_CODES = { couple: "D", normal: "T", vip: "V" } as const;
/** Ngày bảng giá mới có hiệu lực (giống quy tắc thật của dự án). */
export const NEW_PRICE_FROM = "2027-01-01";

const FILM_SEED: [string, string, number, number][] = [
  ["Mùa hoa trên đỉnh Phù Vân", "2D", 118, 13],
  ["Chuyến tàu cuối năm", "2D", 104, 0],
  ["Biệt đội Sao Băng", "2D", 132, 13],
  ["Biệt đội Sao Băng", "3D", 132, 13],
  ["Nhà có năm nàng dâu", "2D", 110, 16],
  ["Chú rồng nhỏ và ngọn hải đăng", "2D", 92, 0],
  ["Chú rồng nhỏ và ngọn hải đăng", "3D", 92, 0],
  ["Bản giao hưởng thành phố", "2D", 126, 13],
  ["Kẻ gác đêm", "2D", 108, 18],
  ["Đại dương xanh thẳm", "3D", 140, 0],
  ["Tiệm ảnh ký ức", "2D", 99, 13],
  ["Vệt nắng cuối thềm", "2D", 115, 16],
  ["Hành trình về Trường Sa", "2D", 102, 0],
  ["Mật mã sông Hồng", "2D", 121, 16],
  ["Đội bóng xóm chài", "2D", 96, 0],
  ["Ngày em trở lại", "2D", 107, 13],
  ["Phù thủy đất Kinh Kỳ", "2D", 128, 13],
  ["Phù thủy đất Kinh Kỳ", "3D", 128, 13],
  ["Căn hộ số 9", "2D", 101, 18],
  ["Thư gửi người lính trẻ", "2D", 112, 0],
  ["Vũ điệu mùa nước nổi", "2D", 119, 13],
  ["Truy tìm kho báu Hoàng Sa", "2D", 124, 13],
  ["Cô giáo và bầy ong", "2D", 89, 0],
  ["Thành phố không ngủ", "2D", 134, 16],
  ["Gió qua đèo Mã Pí Lèng", "2D", 111, 13],
  ["Vương quốc băng tan", "3D", 98, 0],
  ["Đêm hội trăng rằm", "2D", 94, 0],
  ["Người lái đò", "2D", 106, 13]
];

export const today = () => dayjs().startOf("day");
/** Tuần phim bắt đầu Thứ 6. */
const weekStart = (offset: number) => {
  const now = today();
  const sinceFriday = (now.day() + 2) % 7;
  return now.subtract(sinceFriday, "day").add(offset * 7, "day");
};

const iso = (date: string, minutes: number) =>
  dayjs(`${date}T00:00:00`).add(minutes, "minute").format();
export const toIsoTime = iso;

const isoWeekLabel = (start: Dayjs) => {
  const end = start.add(6, "day");
  return `Kế hoạch tuần ${start.format("DD/MM")} – ${end.format("DD/MM/YYYY")}`;
};

/** Số giả ngẫu nhiên có hạt giống: dữ liệu giống nhau ở mọi lần tải. */
const seeded = (seed: number) => {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 4294967296;
    return state / 4294967296;
  };
};

export const getDayInfo = (date: string) => {
  const day = dayjs(date);
  const monthDay = day.format("MM-DD");
  const holidays: Record<string, string> = {
    "01-01": "Tết Dương lịch",
    "04-30": "Ngày Giải phóng miền Nam",
    "05-01": "Ngày Quốc tế Lao động",
    "09-02": "Quốc khánh"
  };
  const holidayName = holidays[monthDay] ?? null;
  const isWeekend = [0, 5, 6].includes(day.day());
  return {
    dateValue: date,
    dateTypeId: isWeekend ? 2 : 1,
    isHoliday: Boolean(holidayName),
    holidayName,
    isPromotionExcluded: monthDay === "12-31" || monthDay === "01-02",
    applyHolidayPrice: holidayName ? true : null
  };
};

const DAY_PARTS = [
  { id: 1, name: "Trước 12:00", from: 0, to: 12 * 60, add: 0 },
  { id: 2, name: "Từ 12:00 đến trước 17:00", from: 12 * 60, to: 17 * 60, add: 10_000 },
  { id: 3, name: "Từ 17:00 đến trước 23:00", from: 17 * 60, to: 23 * 60, add: 25_000 },
  { id: 4, name: "Từ 23:00", from: 23 * 60, to: 24 * 60, add: 5_000 }
];

/** Giá bảng giả của một suất, đúng shape `POST /pricing/plan-pricing`. */
export const computePricing = (film: MockFilm, date: string, minutes: number) => {
  const info = getDayInfo(date);
  const part = DAY_PARTS.find((item) => minutes >= item.from && minutes < item.to) ?? DAY_PARTS[3];
  const isNew = date >= NEW_PRICE_FROM;
  const base =
    55_000 + part.add + (info.isHoliday ? 25_000 : info.dateTypeId === 2 ? 15_000 : 0) + bump.value;
  const version = film.versionCode === "3D" ? 20_000 : 0;
  const long = isNew && film.duration >= 130 ? 10_000 : 0;
  const legacyAddOn = isNew ? 0 : film.proposedPrice;
  const seats = [
    { code: SEAT_CODES.couple, kind: "COUPLE", surcharge: 10_000 },
    { code: SEAT_CODES.normal, kind: "NORMAL", surcharge: 0 },
    { code: SEAT_CODES.vip, kind: "VIP", surcharge: 5_000 }
  ] as const;
  const breakdown = Object.fromEntries(
    seats.map((seat) => [
      seat.code,
      {
        seatKind: seat.kind,
        surchargeApplicable: true,
        basePrice: base,
        seatSurcharge: seat.surcharge,
        versionSurcharge: version,
        durationSurcharge: long,
        totalSurcharge: seat.surcharge + version + long,
        finalPrice: base + seat.surcharge + version + long
      }
    ])
  );
  return {
    dayPartId: part.id,
    dayPartName: part.name,
    pricings: Object.fromEntries(
      Object.entries(breakdown).map(([code, item]) => [code, item.finalPrice + legacyAddOn])
    ) as Record<string, number>,
    dateValue: date,
    baseDateTypeId: info.dateTypeId,
    isHoliday: info.isHoliday,
    holidayName: info.holidayName,
    isPromotionExcluded: info.isPromotionExcluded,
    applyHolidayPrice: info.applyHolidayPrice,
    effectiveDateTypeId: info.isHoliday ? 3 : info.dateTypeId,
    pricingReason: info.isHoliday ? ("HOLIDAY" as const) : ("BASE" as const),
    pricingVersion: `mock-${part.id}-${base}-${version}-${long}`,
    surchargeMode: isNew ? ("CONFIG" as const) : ("LEGACY" as const),
    priceBreakdown: isNew ? breakdown : null,
    legacyFilmAddOn: isNew ? null : legacyAddOn,
    priceTable: {
      id: isNew ? 2 : 1,
      name: isNew ? "Bảng giá mới" : "Bảng giá hiện hành",
      effectiveFrom: isNew ? NEW_PRICE_FROM : null,
      effectiveTo: isNew ? null : "2026-12-31",
      priceMechanism: isNew ? ("CONFIG" as const) : ("LEGACY" as const),
      isBase: !isNew
    }
  };
};
/** Kịch bản "giá vừa đổi": cộng thêm vào giá bảng để backend giả trả 409 đúng một lần. */
export const bump = { value: 0 };

const createDb = () => {
  const films: MockFilm[] = FILM_SEED.map(([filmName, versionCode, duration, ageAbove], index) => ({
    id: 5001 + index,
    filmName,
    versionCode,
    duration,
    ageAbove,
    statusCode: "SHOWING",
    premieredDay: weekStart(1)
      .subtract(Math.floor(index / 2) * 5, "day")
      .format("YYYY-MM-DD"),
    proposedPrice: index % 5 === 3 ? 10_000 : 0
  }));
  const rooms: MockRoom[] = Array.from({ length: 11 }, (_, index) => ({
    id: 1 + index,
    name: `Phòng ${index + 1}`,
    floor: index < 4 ? "Tầng 2" : index < 8 ? "Tầng 3" : "Tầng 4",
    orderNo: index,
    hidden: false
  }));

  const plans: MockPlan[] = [];
  const planFilms: MockPlanFilm[] = [];
  const screenings: MockScreening[] = [];
  let screeningId = 410_000;
  let planId = 12_100;
  const users = ["Trần Thu Hà", "Lê Minh Quân", "Phạm Ngọc Lan"];

  const addPlan = (
    name: string,
    status: number | null,
    start: Dayjs,
    end: Dayjs,
    createdOn: Dayjs,
    desciption = ""
  ) => {
    planId += 1;
    plans.push({
      id: planId,
      name,
      desciption,
      status,
      createdOnUtc: createdOn.format(),
      createdUser: users[planId % users.length],
      startDate: start.format("YYYY-MM-DD"),
      endDate: end.format("YYYY-MM-DD")
    });
    return planId;
  };
  const addFilms = (id: number, indexes: number[]) =>
    indexes.forEach((filmIndex, order) =>
      planFilms.push({ planCinemaId: id, filmId: films[filmIndex].id, order })
    );
  const addScreening = (
    id: number,
    film: MockFilm,
    roomId: number,
    date: string,
    minutes: number,
    extra: Partial<MockScreening> = {}
  ) => {
    const pricing = computePricing(film, date, minutes);
    screeningId += 1;
    screenings.push({
      id: screeningId,
      planCinemaId: id,
      filmId: film.id,
      roomId,
      projectDate: date,
      projectTime: iso(date, minutes),
      priceOfPosition1: `D:${pricing.pricings.D}`,
      priceOfPosition2: `T:${pricing.pricings.T}`,
      priceOfPosition3: `V:${pricing.pricings.V}`,
      priceOfPosition4: "",
      isOnlineSelling: 1,
      priceMode: "LIST",
      u22Enabled: true,
      ...extra
    });
  };
  /** Xếp kín một ngày cho mọi phòng, chừa giờ dọn phòng 10–20 phút. */
  const fillDay = (id: number, indexes: number[], date: Dayjs, seed: number, density = 1) => {
    const random = seeded(seed);
    rooms.forEach((room, roomIndex) => {
      let cursor = 8 * 60 + 30 + Math.floor(random() * 6) * 10;
      let filmCursor = (roomIndex * 3 + date.day()) % indexes.length;
      while (cursor < 22 * 60 + 40) {
        const film = films[indexes[filmCursor % indexes.length]];
        filmCursor += 1 + Math.floor(random() * 2);
        if (random() <= density) {
          addScreening(id, film, room.id, date.format("YYYY-MM-DD"), cursor, {
            isOnlineSelling: random() > 0.06 ? 1 : 0,
            u22Enabled: random() > 0.05
          });
        }
        cursor += Math.ceil((film.duration + 10 + Math.floor(random() * 3) * 5) / 5) * 5;
      }
    });
  };

  const current = weekStart(0);
  const next = weekStart(1);

  // Đang cập nhật
  const mainFilms = [0, 2, 3, 4, 5, 6, 7, 8, 9, 10, 1, 13, 16, 12];
  const main = addPlan(
    isoWeekLabel(next),
    0,
    next,
    next.add(6, "day"),
    today().subtract(1, "day").hour(9),
    "Lịch tuần, có ngày lễ"
  );
  addFilms(main, mainFilms);
  // Phim cuối danh sách cố ý chưa có suất nào để minh họa bước rà soát.
  const scheduled = mainFilms.slice(0, -1);
  [0, 1, 2].forEach((day) => fillDay(main, scheduled, next.add(day, "day"), 77 + day));
  fillDay(main, scheduled, next.add(3, "day"), 91, 0.55);
  // Một cặp suất trùng giờ (dữ liệu cũ) để minh họa cảnh báo.
  const clash = screenings.find(
    (item) =>
      item.planCinemaId === main &&
      item.roomId === 5 &&
      item.projectDate === next.add(1, "day").format("YYYY-MM-DD")
  )!;
  const clashFilm = films.find((film) => film.id === clash.filmId)!;
  const clashEnd = dayjs(clash.projectTime).add(clashFilm.duration - 15, "minute");
  const following = screenings.find(
    (item) =>
      item.planCinemaId === main &&
      item.roomId === 5 &&
      item.projectDate === clash.projectDate &&
      dayjs(item.projectTime).isAfter(dayjs(clash.projectTime))
  )!;
  following.projectTime = clashEnd.format();
  // Suất Đồng giá và giá nhập tay.
  const mainItems = screenings.filter((item) => item.planCinemaId === main);
  Object.assign(mainItems[14], {
    priceMode: "UNIFORM",
    priceOfPosition1: "D:60000",
    priceOfPosition2: "T:60000",
    priceOfPosition3: "V:60000",
    u22Enabled: false
  });
  Object.assign(mainItems[70], { priceMode: "MANUAL", priceOfPosition3: "V:120000" });

  addPlan(
    "Suất chiếu cộng đồng tháng 1",
    null,
    next.add(8, "day"),
    next.add(9, "day"),
    today().subtract(2, "day").hour(14),
    ""
  );
  const rejected = addPlan(
    "Chiếu sớm phim Tết",
    2,
    next.add(2, "day"),
    next.add(3, "day"),
    today().subtract(3, "day").hour(10),
    "Xin thêm phòng 9, 10 buổi tối"
  );
  addFilms(rejected, [16, 17, 20]);
  [2, 3].forEach((day) => {
    const date = next.add(day, "day").format("YYYY-MM-DD");
    addScreening(rejected, films[16], 9, date, 19 * 60);
    addScreening(rejected, films[20], 10, date, 19 * 60 + 30);
  });
  const following2 = addPlan(
    isoWeekLabel(weekStart(2)),
    0,
    weekStart(2),
    weekStart(2).add(6, "day"),
    today().subtract(4, "day").hour(15)
  );
  addFilms(following2, [2, 3, 7, 9, 13, 16, 17, 20]);

  // Chờ duyệt
  const waiting = addPlan(
    "Tuần phim thiếu nhi",
    1,
    next.add(1, "day"),
    next.add(2, "day"),
    today().subtract(1, "day").hour(11),
    "Phòng 7, buổi sáng cuối tuần"
  );
  addFilms(waiting, [5, 6, 14, 22, 26]);
  [1, 2].forEach((day) => {
    const date = next.add(day, "day").format("YYYY-MM-DD");
    [5, 14, 22].forEach((filmIndex, index) =>
      addScreening(waiting, films[filmIndex], 7, date, 8 * 60 + index * 115)
    );
  });
  const waiting2 = addPlan(
    "Liên hoan phim sinh viên",
    1,
    weekStart(2).add(1, "day"),
    weekStart(2).add(2, "day"),
    today().subtract(4, "day").hour(16)
  );
  addFilms(waiting2, [10, 11, 15]);
  [10, 11, 15].forEach((filmIndex, index) =>
    addScreening(
      waiting2,
      films[filmIndex],
      3 + index,
      weekStart(2).add(1, "day").format("YYYY-MM-DD"),
      18 * 60
    )
  );

  // Đã duyệt: tuần này xếp kín cả 7 ngày (khoảng 400–500 suất) để thử với dữ liệu lớn.
  const approved = addPlan(
    isoWeekLabel(current),
    3,
    current,
    current.add(6, "day"),
    current.subtract(5, "day").hour(9),
    "Đang bán vé"
  );
  const approvedFilms = [0, 1, 4, 5, 7, 8, 9, 10, 11, 14, 18, 19, 21];
  addFilms(approved, approvedFilms);
  Array.from({ length: 7 }, (_, day) =>
    fillDay(approved, approvedFilms, current.add(day, "day"), 300 + day)
  );
  for (let index = 1; index <= 5; index += 1) {
    const start = weekStart(-index);
    const id = addPlan(
      isoWeekLabel(start),
      3,
      start,
      start.add(6, "day"),
      start.subtract(5, "day").hour(9)
    );
    addFilms(id, approvedFilms.slice(0, 9));
    fillDay(id, approvedFilms.slice(0, 9), start, 500 + index, 0.5);
  }
  // Kế hoạch cũ còn mang status 4 (lưu trữ ở màn hiện tại): nhiều trang, hiện chung nhóm Đã duyệt
  for (let index = 6; index <= 52; index += 1) {
    const start = weekStart(-index);
    const id = addPlan(
      isoWeekLabel(start),
      4,
      start,
      start.add(6, "day"),
      start.subtract(5, "day").hour(9)
    );
    addFilms(id, approvedFilms.slice(index % 4, (index % 4) + 7));
    if (index < 12) fillDay(id, approvedFilms.slice(0, 7), start, 700 + index, 0.4);
  }

  return {
    films,
    rooms,
    plans,
    planFilms,
    screenings,
    nextPlanId: 13_000,
    nextScreeningId: 500_000
  };
};

export const db = createDb();
