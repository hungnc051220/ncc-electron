import { useAuthStore } from "@renderer/store/auth.store";
import { server } from "@renderer/test/msw/server";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { initApi } from "./client";
import { festivalsApi } from "./festivals.api";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://festivals.test";
const BASE = `${API}/api/pos/festivals`;

const recordRequests = () => {
  const requests: { method: string; url: URL; body?: unknown; auth: string | null }[] = [];
  server.events.on("request:start", async ({ request }) => {
    const contentType = request.headers.get("content-type");
    const body = contentType?.includes("application/json")
      ? await request.clone().json()
      : undefined;
    requests.push({
      method: request.method,
      url: new URL(request.url),
      body,
      auth: request.headers.get("authorization")
    });
  });
  return requests;
};

const emptyPage = { data: [], total: 0, current: 1, pageSize: 20, pageCount: 0 };

describe("festivalsApi", () => {
  let requests: ReturnType<typeof recordRequests>;

  beforeEach(async () => {
    await initApi(API);
    useAuthStore.getState().login("staff-token", "staff-refresh", 12);
    requests = recordRequests();
  });

  afterEach(() => {
    server.events.removeAllListeners();
  });

  it("sends list filters with the staff token and omits empty ones", async () => {
    server.use(http.get(BASE, () => HttpResponse.json({ ...emptyPage, today: "2026-12-06" })));

    const page = await festivalsApi.getPage({
      keyword: "",
      eventStatus: "ONGOING",
      displayStatus: undefined,
      current: 2,
      pageSize: 50
    });

    expect(page.today).toBe("2026-12-06");
    const params = Object.fromEntries(requests[0].url.searchParams);
    expect(params).toEqual({ eventStatus: "ONGOING", current: "2", pageSize: "50" });
    expect(requests[0].auth).toBe("Bearer staff-token");
  });

  it("asks film options for one festival", async () => {
    server.use(http.get(`${BASE}/film-options`, () => HttpResponse.json(emptyPage)));

    await festivalsApi.getFilmOptions({ keyword: "panorama", festivalId: 7, current: 1 });

    expect(requests[0].url.pathname).toBe("/api/pos/festivals/film-options");
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({
      keyword: "panorama",
      festivalId: "7",
      current: "1"
    });
  });

  it("updates with PUT body + version and publishes with PATCH", async () => {
    server.use(
      http.put(`${BASE}/7`, () => HttpResponse.json({ id: 7 })),
      http.patch(`${BASE}/7/publish`, () => HttpResponse.json({ id: 7 }))
    );
    const dto = {
      name: "LHP",
      description: null,
      bannerUrl: null,
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      displayFrom: "2026-12-06",
      displayTo: "2026-12-22",
      isPublished: true,
      displayOrder: 0,
      films: [{ filmId: 11404, isPublished: true, displayOrder: 1 }],
      version: 3
    };

    await festivalsApi.update({ id: 7, dto });
    await festivalsApi.publish({
      id: 7,
      dto: { isPublished: false, version: 4, acknowledgeImpact: true }
    });

    expect(requests[0]).toMatchObject({ method: "PUT", body: dto });
    expect(requests[1]).toMatchObject({
      method: "PATCH",
      body: { isPublished: false, version: 4, acknowledgeImpact: true }
    });
    expect(requests[1].url.pathname).toBe("/api/pos/festivals/7/publish");
  });

  it("deletes with version and only sends acknowledgeImpact when confirmed", async () => {
    server.use(http.delete(`${BASE}/7`, () => HttpResponse.json({ id: 7, deleted: true })));

    await festivalsApi.delete({ id: 7, version: 2, acknowledgeImpact: false });
    const result = await festivalsApi.delete({ id: 7, version: 2, acknowledgeImpact: true });

    expect(result).toEqual({ id: 7, deleted: true });
    expect(Object.fromEntries(requests[0].url.searchParams)).toEqual({ version: "2" });
    expect(Object.fromEntries(requests[1].url.searchParams)).toEqual({
      version: "2",
      acknowledgeImpact: "true"
    });
  });

  it("reads and saves the event display order", async () => {
    const list = {
      items: [
        {
          id: 31,
          name: "LHP A",
          bannerUrl: null,
          startDate: "2026-12-10",
          endDate: "2026-12-20",
          displayFrom: "2026-12-06",
          displayTo: "2026-12-31",
          displayOrder: 1,
          version: 4,
          displayStatus: "VISIBLE"
        }
      ],
      today: "2026-12-06"
    };
    server.use(
      http.get(`${BASE}/display-order`, () => HttpResponse.json(list)),
      http.patch(`${BASE}/display-order`, () => HttpResponse.json(list))
    );

    expect(await festivalsApi.getDisplayOrder()).toEqual(list);
    const body = {
      items: [
        { festivalId: 32, version: 1 },
        { festivalId: 31, version: 4 }
      ]
    };
    expect(await festivalsApi.updateDisplayOrder(body)).toEqual(list);

    expect(requests[0]).toMatchObject({ method: "GET", auth: "Bearer staff-token" });
    expect(requests[0].url.pathname).toBe("/api/pos/festivals/display-order");
    expect(requests[1]).toMatchObject({ method: "PATCH", body });
    expect(requests[1].url.pathname).toBe("/api/pos/festivals/display-order");
  });

  it("creates without displayOrder when the form omits it", async () => {
    server.use(http.post(BASE, () => HttpResponse.json({ id: 9 }, { status: 201 })));
    const dto = {
      name: "LHP",
      description: null,
      bannerUrl: "https://res.anvui.vn/a.png",
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      displayFrom: "2026-12-06",
      displayTo: "2026-12-22",
      isPublished: false,
      films: []
    };

    await festivalsApi.create(dto);

    expect(requests[0]).toMatchObject({ method: "POST", body: dto });
    expect(requests[0].body).not.toHaveProperty("displayOrder");
  });
});
