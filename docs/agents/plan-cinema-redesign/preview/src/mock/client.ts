// Thay cho `@renderer/api/client`: cùng một `axios` instance nhưng adapter trả lời từ bộ nhớ. Không có mạng.
import axios, { AxiosError, type AxiosResponse, type InternalAxiosRequestConfig } from "axios";
import dayjs from "dayjs";
import {
  bump,
  computePricing,
  db,
  getDayInfo,
  NEW_PRICE_FROM,
  toIsoTime,
  type MockScreening
} from "./db";

export type Scenario = "normal" | "stale" | "slow" | "error";
export const scenario: { value: Scenario } = { value: "normal" };
/** Số request của phiên, để đối chiếu khi kiểm tra preview. */
export const requestLog: string[] = [];

type Filter = Record<string, unknown>;
type Body = Record<string, unknown>;

class MockHttpError extends Error {
  constructor(
    readonly status: number,
    readonly body: Body
  ) {
    super(String(body.message ?? "Lỗi giả lập"));
  }
}

const paginate = <T>(items: T[], params: URLSearchParams) => {
  const current = Number(params.get("current") ?? 1);
  const pageSize = Number(params.get("pageSize") ?? 20);
  return {
    data: items.slice((current - 1) * pageSize, current * pageSize),
    total: items.length,
    current,
    pageSize,
    pageCount: Math.max(1, Math.ceil(items.length / pageSize))
  };
};

const normalize = (value: unknown) =>
  String(value ?? "")
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .replace(/đ/gi, "d")
    .toLowerCase();

const matches = (record: Filter, filter: Filter): boolean =>
  Object.entries(filter).every(([key, condition]) => {
    if (key === "or") return (condition as Filter[]).some((item) => matches(record, item));
    const value = record[key];
    if (condition === null) return value === null || value === undefined;
    if (typeof condition === "object") {
      const rule = condition as {
        in?: unknown[];
        ne?: unknown;
        between?: string[];
        like?: string;
      };
      if ("ne" in rule) return value !== rule.ne;
      if (rule.in) return rule.in.includes(value);
      if (rule.like) return normalize(value).includes(normalize(rule.like.replace(/%/g, "")));
      if (rule.between) {
        const [from, to] = rule.between;
        const isDateOnly = from.length === 10;
        const current = dayjs(String(value));
        return isDateOnly
          ? current.format("YYYY-MM-DD") >= from && current.format("YYYY-MM-DD") <= to
          : !current.isBefore(dayjs(from)) && !current.isAfter(dayjs(to));
      }
      return true;
    }
    return String(value) === String(condition);
  });

const parseFilter = (params: URLSearchParams): Filter =>
  params.get("filter") ? (JSON.parse(params.get("filter")!) as Filter) : {};

const minutesOf = (item: Pick<MockScreening, "projectTime">) => {
  const time = dayjs(item.projectTime);
  return time.hour() * 60 + time.minute();
};

const toScreeningDetail = (item: MockScreening) => ({
  ...item,
  daypartId: 0,
  deleted: false,
  roomInfo: db.rooms.find((room) => room.id === item.roomId),
  // Backend thật không trả versionCode trong danh sách suất chiếu.
  filmInfo: { ...db.films.find((film) => film.id === item.filmId)!, versionCode: undefined },
  u22Policy: {
    source: "SCREENING_POLICY" as const,
    u22Enabled: item.u22Enabled,
    priceMode: item.priceMode,
    priceMechanism: item.projectDate >= NEW_PRICE_FROM ? ("CONFIG" as const) : ("LEGACY" as const)
  }
});

const findPlan = (id: number) => {
  const plan = db.plans.find((item) => item.id === id);
  if (!plan) throw new MockHttpError(404, { message: "Không tìm thấy kế hoạch" });
  return plan;
};

const listPrice = (item: Pick<MockScreening, "filmId" | "projectDate" | "projectTime">) =>
  computePricing(
    db.films.find((film) => film.id === item.filmId)!,
    item.projectDate,
    minutesOf(item)
  );

const clock = (minute: number) =>
  `${String(Math.floor(minute / 60) % 24).padStart(2, "0")}:${String(minute % 60).padStart(2, "0")}`;
const GAP_MINUTES = 5;
/** Quy tắc giữ phòng khi thêm và dời suất (`PlanScreeningSlotGuard`): cách ít nhất 5 phút, chỉ lưu trữ mới nhả phòng. */
const assertFreeRoom = (dto: MockScreening, excludeId = 0) => {
  const durationOf = (filmId: number) => db.films.find((film) => film.id === filmId)!.duration;
  const start = minutesOf(dto);
  const end = start + durationOf(dto.filmId);
  const taken = db.screenings.find((item) => {
    if (item.id === excludeId || findPlan(item.planCinemaId).status === 4) return false;
    if (item.roomId !== dto.roomId || item.projectDate !== dto.projectDate) return false;
    const itemStart = minutesOf(item);
    const itemEnd = itemStart + durationOf(item.filmId);
    return start < itemEnd + GAP_MINUTES && itemStart < end + GAP_MINUTES;
  });
  if (!taken) return;
  const takenStart = minutesOf(taken);
  const film = db.films.find((item) => item.id === taken.filmId)!;
  throw new MockHttpError(400, {
    code: "PLAN_SCREENING_TIME_CONFLICT",
    message: `Đã có lịch chiếu tồn tại. Hai suất cùng phòng phải cách nhau ít nhất ${GAP_MINUTES} phút.`,
    details: {
      gapMinutes: GAP_MINUTES,
      conflicts: [
        {
          planScreenId: taken.id,
          planCinemaId: taken.planCinemaId,
          planCinemaName: findPlan(taken.planCinemaId).name,
          filmName: film.filmName,
          startTime: clock(takenStart),
          endTime: clock(takenStart + film.duration)
        }
      ]
    }
  });
};

type PricedDto = MockScreening & { pricingVersion?: string };
/** Quy tắc giá khi ghi: phiên bản giá cũ hoặc giá LIST khác giá bảng thì trả 409 kèm giá hiện hành. */
const assertFreshPrice = (dto: PricedDto) => {
  if (scenario.value === "stale" && bump.value === 0) bump.value = 5_000;
  const current = listPrice(dto);
  const isListStale =
    dto.priceMode === "LIST" &&
    (dto.priceOfPosition1 !== `D:${current.pricings.D}` ||
      dto.priceOfPosition2 !== `T:${current.pricings.T}` ||
      dto.priceOfPosition3 !== `V:${current.pricings.V}`);
  if ((dto.pricingVersion && dto.pricingVersion !== current.pricingVersion) || isListStale) {
    throw new MockHttpError(409, {
      code: "PRICING_STALE",
      message: "Giá vé đã thay đổi",
      details: { requested: dto, current }
    });
  }
};

const handleRepricing = (body: Body) => {
  const { fromDate, toDate, includePast } = body as {
    fromDate: string;
    toDate: string;
    includePast: boolean;
  };
  const items = db.screenings
    .filter((item) => item.projectDate >= fromDate && item.projectDate <= toDate)
    .map((item) => {
      const pricing = listPrice(item);
      const configured = {
        priceOfPosition1: `D:${pricing.pricings.D}`,
        priceOfPosition2: `T:${pricing.pricings.T}`,
        priceOfPosition3: `V:${pricing.pricings.V}`,
        priceOfPosition4: ""
      };
      const isPast = dayjs(item.projectTime).isBefore(dayjs());
      return {
        planScreenId: item.id,
        planCinemaId: item.planCinemaId,
        projectDate: item.projectDate,
        projectTime: dayjs(item.projectTime).format("HH:mm"),
        roomId: item.roomId,
        roomName: db.rooms.find((room) => room.id === item.roomId)?.name ?? null,
        filmId: item.filmId,
        filmName: db.films.find((film) => film.id === item.filmId)?.filmName ?? null,
        versionCode: db.films.find((film) => film.id === item.filmId)?.versionCode ?? null,
        isPast,
        stored: { ...item, daypartId: null, dayPartName: null },
        configured: isPast
          ? null
          : {
              ...configured,
              daypartId: pricing.dayPartId,
              dayPartName: pricing.dayPartName,
              effectiveDateTypeId: pricing.effectiveDateTypeId,
              pricingReason: pricing.pricingReason,
              pricingVersion: pricing.pricingVersion
            },
        configuredError: null,
        priceSource: item.priceMode,
        differs:
          !isPast &&
          (configured.priceOfPosition1 !== item.priceOfPosition1 ||
            configured.priceOfPosition2 !== item.priceOfPosition2 ||
            configured.priceOfPosition3 !== item.priceOfPosition3),
        blockers: []
      };
    })
    .filter((item) => includePast || !item.isPast);
  return { generatedAt: dayjs().format(), includePast, total: items.length, items };
};

const handle = (method: string, path: string, params: URLSearchParams, body: Body): unknown => {
  const id = Number(path.split("/").pop());
  const route = `${method} ${path.replace(/\/\d[\d-]*$/, "/:id")}`;

  switch (route) {
    case "GET /api/pos/plan-cinema": {
      const filter = parseFilter(params);
      const items = db.plans
        .filter((item) => matches(item as unknown as Filter, filter))
        .sort((left, right) => right.createdOnUtc.localeCompare(left.createdOnUtc));
      return paginate(
        items.map((item) => ({ ...item })),
        params
      );
    }
    case "GET /api/pos/plan-cinema/:id":
      return { ...findPlan(id) };
    case "POST /api/pos/plan-cinema": {
      const plan = {
        id: (db.nextPlanId += 1),
        name: String(body.name),
        desciption: String(body.desciption ?? ""),
        status: 0,
        createdOnUtc: dayjs().format(),
        createdUser: "Bạn (preview)",
        startDate: "",
        endDate: ""
      };
      db.plans.push(plan);
      return { ...plan };
    }
    case "PATCH /api/pos/plan-cinema/:id":
      Object.assign(findPlan(id), { status: Number(body.status) });
      return { ...findPlan(id) };
    case "POST /api/pos/plan-cinema/approve-reject":
      Object.assign(findPlan(Number(body.id)), { status: body.isApproved ? 3 : 2 });
      return { ok: true };
    case "DELETE /api/pos/plan-cinema/:id":
      findPlan(id);
      if (db.screenings.some((item) => item.planCinemaId === id)) {
        throw new MockHttpError(400, {
          message: "Không thể xóa kế hoạch chiếu vì nó có các suất chiếu trong tương lai"
        });
      }
      db.plans = db.plans.filter((item) => item.id !== id);
      db.planFilms = db.planFilms.filter((item) => item.planCinemaId !== id);
      return { ok: true };

    case "GET /api/pos/plan-film": {
      const filter = parseFilter(params);
      const items = db.planFilms
        .filter((item) => matches(item as unknown as Filter, filter))
        .sort((left, right) => left.order - right.order)
        .map((item) => ({ ...item, film: db.films.find((film) => film.id === item.filmId) }));
      return paginate(items, params);
    }
    case "POST /api/pos/plan-film":
    case "PATCH /api/pos/plan-film":
      (body.data as { planCinemaId: number; filmId: number; order: number }[]).forEach((dto) => {
        const found = db.planFilms.find(
          (item) => item.planCinemaId === dto.planCinemaId && item.filmId === dto.filmId
        );
        if (found) found.order = dto.order;
        else {
          db.planFilms.push({
            planCinemaId: dto.planCinemaId,
            filmId: dto.filmId,
            order: dto.order
          });
        }
      });
      return { ok: true };
    case "DELETE /api/pos/plan-film":
      (body.data as { planCinemaId: number; filmId: number }[]).forEach((dto) => {
        if (
          db.screenings.some(
            (item) => item.planCinemaId === dto.planCinemaId && item.filmId === dto.filmId
          )
        ) {
          throw new MockHttpError(400, {
            message: "Không thể xóa phim trong kế hoạch vì có các buổi chiếu liên quan"
          });
        }
        db.planFilms = db.planFilms.filter(
          (item) => !(item.planCinemaId === dto.planCinemaId && item.filmId === dto.filmId)
        );
      });
      return { ok: true };

    case "GET /api/pos/plan-screenings": {
      const filter = parseFilter(params);
      const items = db.screenings
        .filter((item) => matches(item as unknown as Filter, filter))
        .sort((left, right) => left.projectTime.localeCompare(right.projectTime));
      return paginate(items.map(toScreeningDetail), params);
    }
    case "GET /api/pos/plan-screenings/:id": {
      const found = db.screenings.find((item) => item.id === id);
      if (!found) throw new MockHttpError(404, { message: "Không tìm thấy suất chiếu" });
      return toScreeningDetail(found);
    }
    case "POST /api/pos/plan-screenings": {
      const dto = body as unknown as PricedDto;
      assertFreshPrice(dto);
      assertFreeRoom(dto);
      const created: MockScreening = {
        id: (db.nextScreeningId += 1),
        planCinemaId: dto.planCinemaId,
        filmId: dto.filmId,
        roomId: dto.roomId,
        projectDate: dto.projectDate,
        projectTime: toIsoTime(dto.projectDate, minutesOf(dto)),
        priceOfPosition1: dto.priceOfPosition1,
        priceOfPosition2: dto.priceOfPosition2,
        priceOfPosition3: dto.priceOfPosition3,
        priceOfPosition4: "",
        isOnlineSelling: Number(dto.isOnlineSelling ?? 1),
        priceMode: dto.priceMode ?? "LIST",
        u22Enabled: dto.u22Enabled ?? false
      };
      db.screenings.push(created);
      return { id: created.id, u22Policy: toScreeningDetail(created).u22Policy };
    }
    case "PATCH /api/pos/plan-screenings/:id": {
      const found = db.screenings.find((item) => item.id === id);
      if (!found) throw new MockHttpError(404, { message: "Không tìm thấy suất chiếu" });
      const { isOnlineSelling, ...rest } = body as Partial<PricedDto>;
      const hasSchedule = ["filmId", "roomId", "projectDate", "projectTime"].some(
        (key) => key in rest
      );
      if (hasSchedule || "priceOfPosition2" in rest) {
        const hasVersion = rest.priceMode !== "LIST" || Boolean(rest.pricingVersion);
        if (!rest.priceMode || !hasVersion) {
          throw new MockHttpError(400, { message: "Thiếu priceMode hoặc pricingVersion" });
        }
        assertFreshPrice({ ...found, ...rest });
        if (hasSchedule) assertFreeRoom({ ...found, ...rest }, found.id);
      }
      delete rest.pricingVersion;
      Object.assign(
        found,
        rest,
        isOnlineSelling === undefined ? {} : { isOnlineSelling: Number(isOnlineSelling) }
      );
      return toScreeningDetail(found);
    }
    case "DELETE /api/pos/plan-screenings/:id":
      db.screenings = db.screenings.filter((item) => item.id !== id);
      return { ok: true };
    case "POST /api/pos/plan-screenings/repricing/preview":
      return handleRepricing(body);

    case "GET /api/pos/rooms":
      return paginate(db.rooms, params);
    case "GET /api/pos/v1/films": {
      const filter = parseFilter(params);
      const items = db.films
        .filter((item) => matches(item as unknown as Filter, filter))
        .sort((left, right) => right.premieredDay.localeCompare(left.premieredDay));
      return paginate(items, params);
    }
    case "GET /api/pos/v1/films/:id":
      return db.films.find((film) => film.id === id);
    case "GET /api/pos/date-in-year": {
      const [from, to] = (parseFilter(params).dateValue as { between: [string, string] }).between;
      const days: ReturnType<typeof getDayInfo>[] = [];
      for (let day = dayjs(from); !day.isAfter(dayjs(to)); day = day.add(1, "day")) {
        days.push(getDayInfo(day.format("YYYY-MM-DD")));
      }
      return paginate(days, params);
    }
    case "GET /api/pos/pricing/rules/current":
      return {
        ruleVersion: "preview",
        ready: true,
        schema: { holidayPriceMode: true, promotionExclusion: true, screeningPolicy: true },
        enforcedPolicies: ["U22"]
      };
    case "POST /api/pos/pricing/plan-pricing": {
      const dto = body as { filmId: number; date: string };
      const time = dayjs(dto.date);
      return listPrice({
        filmId: dto.filmId,
        projectDate: time.format("YYYY-MM-DD"),
        projectTime: dto.date
      });
    }
    default:
      throw new MockHttpError(501, { message: `Preview chưa giả lập: ${route}` });
  }
};

const adapter = async (config: InternalAxiosRequestConfig): Promise<AxiosResponse> => {
  const url = new URL(axios.getUri({ ...config, baseURL: "" }), "http://preview.invalid");
  const method = (config.method ?? "get").toUpperCase();
  const rawBody = config.data as unknown;
  const body = (typeof rawBody === "string" ? JSON.parse(rawBody) : (rawBody ?? {})) as Body;
  requestLog.push(`${method} ${url.pathname}`);
  const isList = method === "GET" && url.pathname === "/api/pos/plan-screenings";
  await new Promise((done) =>
    setTimeout(done, scenario.value === "slow" ? 1_500 : method === "GET" ? 60 : 90)
  );
  const respond = (status: number, data: unknown): AxiosResponse => ({
    data: structuredClone(data),
    status,
    statusText: String(status),
    headers: {},
    config
  });
  try {
    if (scenario.value === "error" && isList) {
      throw new MockHttpError(500, { message: "Lỗi giả lập" });
    }
    return respond(200, handle(method, url.pathname, url.searchParams, body));
  } catch (error) {
    if (!(error instanceof MockHttpError)) throw error;
    throw new AxiosError(
      error.message,
      "ERR_BAD_RESPONSE",
      config,
      null,
      respond(error.status, { statusCode: error.status, ...error.body })
    );
  }
};

export const api = axios.create({ adapter });
export const refreshApi = axios.create({ adapter });
export const initApi = async () => undefined;
export const getApiBaseUrl = () => "preview";
export const subscribeApiBaseUrl = () => () => undefined;
