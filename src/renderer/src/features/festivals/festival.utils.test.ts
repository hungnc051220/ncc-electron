import type { FestivalFilm, FestivalFilmOption, PermissionAction } from "@shared/types";
import { AxiosError, AxiosHeaders } from "axios";
import dayjs from "dayjs";
import { describe, expect, it, vi } from "vitest";
import {
  appendFilmRows,
  canEditAnything,
  classifyFestivalError,
  describeImpactWarning,
  formatDay,
  formatDayRange,
  formatScreeningAt,
  moveFilmRow,
  previewDisplayStatus,
  resolveFestivalPermissions,
  resolveFormAccess,
  runWithImpactConfirmation,
  toFilmItems,
  toFilmRows,
  toFormField,
  toSaveFestivalDto,
  validateFestivalInput
} from "./festival.utils";

const apiError = (status: number, data: unknown) =>
  new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    data,
    headers: {},
    config: { headers: new AxiosHeaders() }
  });

const can =
  (actions: PermissionAction[], key = "festivals") =>
  (permissionKey: string, action: PermissionAction) =>
    permissionKey === key && actions.includes(action);

const film = (overrides: Partial<FestivalFilm>): FestivalFilm => ({
  filmId: 1,
  filmName: "Phim",
  filmNameEn: null,
  imageUrl: null,
  statusCode: "FESTIVAL",
  statusName: "Liên hoan phim",
  filmPublished: true,
  filmSellOnline: true,
  filmDeleted: false,
  isPublished: true,
  displayOrder: 1,
  warnings: [],
  scheduleStatus: "NO_SCHEDULE",
  nextScreeningAt: null,
  lastScreeningAt: null,
  upcomingScreenings: 0,
  onSaleScreenings: 0,
  ...overrides
});

const option = (overrides: Partial<FestivalFilmOption>): FestivalFilmOption => ({
  filmId: 11404,
  filmName: "Phim mới",
  filmNameEn: null,
  imageUrl: null,
  premieredDay: "2026-12-01",
  filmPublished: true,
  filmSellOnline: true,
  isInFestival: false,
  festivalCount: 0,
  scheduleStatus: "NO_SCHEDULE",
  nextScreeningAt: null,
  lastScreeningAt: null,
  upcomingScreenings: 0,
  onSaleScreenings: 0,
  ...overrides
});

describe("festival permissions", () => {
  it("is fail-closed without the festivals key", () => {
    const actual = resolveFestivalPermissions(can(["access", "update"], "films"));

    expect(Object.values(actual).every((value) => value === false)).toBe(true);
  });

  it("reads with access, list or view and maps approve/configure", () => {
    expect(resolveFestivalPermissions(can(["view"])).canRead).toBe(true);
    const actual = resolveFestivalPermissions(can(["list", "approve", "configure"]));

    expect(actual).toMatchObject({
      canRead: true,
      canCreate: false,
      canUpdate: false,
      canApprove: true,
      canConfigure: true,
      canDelete: false
    });
    expect(canEditAnything(actual)).toBe(true);
    expect(canEditAnything(resolveFestivalPermissions(can(["list", "delete"])))).toBe(false);
  });

  it("enables form parts like the backend rules", () => {
    const configureOnly = resolveFestivalPermissions(can(["list", "configure"]));
    expect(resolveFormAccess(configureOnly, false)).toEqual({
      info: false,
      publish: false,
      films: true
    });
    // Tạo mới luôn cần `create`; có `configure`/`approve` mới thêm phim/bật công khai được.
    expect(resolveFormAccess(configureOnly, true)).toEqual({
      info: false,
      publish: false,
      films: false
    });
    const creator = resolveFestivalPermissions(can(["create", "approve"]));
    expect(resolveFormAccess(creator, true)).toEqual({ info: true, publish: true, films: false });
  });
});

describe("festival validation", () => {
  const valid = {
    name: "LHP Châu Âu",
    bannerUrl: "https://res.anvui.vn/banner.png",
    startDate: "2026-12-10",
    endDate: "2026-12-20",
    displayFrom: "2026-12-06",
    displayTo: "2026-12-22",
    displayOrder: 0,
    filmIds: [1, 2]
  };

  it("accepts a valid festival and same-day ranges", () => {
    expect(validateFestivalInput(valid)).toEqual({});
    expect(
      validateFestivalInput({ ...valid, endDate: valid.startDate, displayTo: valid.displayFrom })
    ).toEqual({});
  });

  it("mirrors the backend rules", () => {
    const actual = validateFestivalInput({
      name: "   ",
      bannerUrl: "http://insecure.example/banner.png",
      startDate: "2026-12-20",
      endDate: "2026-12-10",
      displayFrom: "2026-12-22",
      displayTo: "2026-12-06",
      displayOrder: -1,
      filmIds: [1, 1]
    });

    expect(actual).toEqual({
      name: "Vui lòng nhập tên Liên hoan phim",
      bannerUrl: "Ảnh banner phải là đường dẫn https://",
      eventDays: "Ngày kết thúc phải bằng hoặc sau ngày bắt đầu",
      displayDays: "Ngày kết thúc hiển thị phải bằng hoặc sau ngày bắt đầu hiển thị",
      displayOrder: "Thứ tự là số nguyên từ 0 đến 1000000",
      films: "Danh sách phim có phim bị trùng"
    });
    expect(validateFestivalInput({ ...valid, name: "a".repeat(256) }).name).toBe(
      "Tên tối đa 255 ký tự"
    );
  });

  it("maps backend fields to form fields", () => {
    expect(toFormField("startDate")).toBe("eventDays");
    expect(toFormField("endDate")).toBe("eventDays");
    expect(toFormField("displayTo")).toBe("displayDays");
    expect(toFormField("bannerUrl")).toBe("bannerUrl");
    expect(toFormField("unknown")).toBeNull();
  });
});

describe("festival film list", () => {
  it("orders saved films and keeps warnings", () => {
    const rows = toFilmRows([
      film({ filmId: 3, displayOrder: 2 }),
      film({ filmId: 2, displayOrder: 1, warnings: ["FILM_NOT_FESTIVAL"] })
    ]);

    expect(rows.map((row) => row.filmId)).toEqual([2, 3]);
    expect(rows[0].warnings).toEqual(["FILM_NOT_FESTIVAL"]);
    expect("displayOrder" in rows[0]).toBe(false);
  });

  it("appends new films once, moves rows and sends positions as order", () => {
    const start = toFilmRows([film({ filmId: 1 }), film({ filmId: 2, displayOrder: 2 })]);
    const appended = appendFilmRows(start, [
      option({ filmId: 2 }),
      option({ filmId: 11404, filmSellOnline: false })
    ]);

    expect(appended.map((row) => row.filmId)).toEqual([1, 2, 11404]);
    expect(appended[2]).toMatchObject({ isPublished: true, warnings: ["FILM_NOT_PUBLIC"] });

    const moved = moveFilmRow(appended, 2, 0);
    expect(moved.map((row) => row.filmId)).toEqual([11404, 1, 2]);
    expect(moveFilmRow(moved, 0, 5)).toBe(moved);

    moved[1] = { ...moved[1], isPublished: false };
    expect(toFilmItems(moved)).toEqual([
      { filmId: 11404, isPublished: true, displayOrder: 1 },
      { filmId: 1, isPublished: false, displayOrder: 2 },
      { filmId: 2, isPublished: true, displayOrder: 3 }
    ]);
  });

  it("builds the save body from form values", () => {
    const dto = toSaveFestivalDto(
      {
        name: "  LHP  ",
        description: "  ",
        bannerUrl: " https://x.example/b.png ",
        eventDays: [dayjs("2026-12-10"), dayjs("2026-12-20")],
        displayDays: [dayjs("2026-12-06"), dayjs("2026-12-22")],
        isPublished: true,
        displayOrder: null
      },
      toFilmRows([film({ filmId: 9 })])
    );

    expect(dto).toEqual({
      name: "LHP",
      description: null,
      bannerUrl: "https://x.example/b.png",
      startDate: "2026-12-10",
      endDate: "2026-12-20",
      displayFrom: "2026-12-06",
      displayTo: "2026-12-22",
      isPublished: true,
      displayOrder: 0,
      films: [{ filmId: 9, isPublished: true, displayOrder: 1 }]
    });
  });
});

describe("festival dates", () => {
  it("formats calendar days without timezone shifts", () => {
    expect(formatDay("2026-12-31")).toBe("31/12/2026");
    expect(formatDayRange("2026-12-10", "2026-12-10")).toBe("10/12/2026");
    expect(formatDayRange("2026-12-10", "2026-12-20")).toBe("10/12/2026 – 20/12/2026");
    expect(formatScreeningAt("2026-12-18T09:00:00+07:00")).toBe("09:00 18/12/2026");
  });

  it("previews the display status with an inclusive window", () => {
    const window = { isPublished: true, displayFrom: "2026-12-06", displayTo: "2026-12-22" };

    expect(previewDisplayStatus({ ...window, isPublished: false }, "2026-12-10")).toBe(
      "UNPUBLISHED"
    );
    expect(previewDisplayStatus(window, "2026-12-05")).toBe("SCHEDULED");
    expect(previewDisplayStatus(window, "2026-12-06")).toBe("VISIBLE");
    expect(previewDisplayStatus(window, "2026-12-22")).toBe("VISIBLE");
    expect(previewDisplayStatus(window, "2026-12-23")).toBe("EXPIRED");
    expect(previewDisplayStatus({ isPublished: true }, "2026-12-23")).toBeNull();
  });
});

describe("festival API errors", () => {
  const impactWarning = {
    kind: "HIDDEN_NOW",
    filmId: 11504,
    filmName: "BOSS",
    upcomingScreenings: 2,
    onSaleScreenings: 1,
    nextScreeningAt: "2026-12-18T09:00:00+07:00",
    lastScreeningAt: "2026-12-19T09:00:00+07:00",
    displayUntil: null
  };

  it("classifies business codes", () => {
    expect(
      classifyFestivalError(
        apiError(409, {
          code: "FESTIVAL_VISIBILITY_IMPACT",
          message: "Cần xác nhận",
          details: { warnings: [impactWarning, { bad: true }] }
        }),
        "x"
      )
    ).toEqual({ kind: "impact", warnings: [impactWarning], message: "Cần xác nhận" });
    expect(
      classifyFestivalError(
        apiError(409, {
          code: "FESTIVAL_CHANGED",
          message: "Đã đổi",
          details: { currentVersion: 4 }
        }),
        "x"
      )
    ).toEqual({ kind: "changed", currentVersion: 4, message: "Đã đổi" });
    expect(
      classifyFestivalError(
        apiError(400, {
          code: "FESTIVAL_INVALID",
          message: "Sai ngày",
          details: { field: "endDate" }
        }),
        "x"
      )
    ).toEqual({ kind: "invalid", field: "eventDays", message: "Sai ngày" });
    expect(
      classifyFestivalError(
        apiError(400, {
          code: "FESTIVAL_FILM_NOT_ELIGIBLE",
          message: "Không hợp lệ",
          details: { films: [{ filmId: 5, reason: "DELETED" }] }
        }),
        "x"
      )
    ).toMatchObject({ kind: "notEligible", films: [{ filmId: 5, reason: "DELETED" }] });
    expect(
      classifyFestivalError(
        apiError(409, { code: "FESTIVAL_NAME_DUPLICATE", details: { existingId: 3 } }),
        "x"
      )
    ).toMatchObject({ kind: "duplicate", existingId: 3 });
    expect(
      classifyFestivalError(
        apiError(503, { code: "FESTIVAL_UNAVAILABLE", message: "Chưa chạy" }),
        "x"
      )
    ).toEqual({ kind: "unavailable", message: "Chưa chạy" });
    expect(
      classifyFestivalError(
        apiError(403, { code: "FESTIVAL_PERMISSION_DENIED", message: "Không có quyền" }),
        "x"
      )
    ).toEqual({ kind: "permission", message: "Không có quyền" });
  });

  it("hides raw 5xx messages and explains network errors", () => {
    expect(
      classifyFestivalError(apiError(500, { message: "SQL Server error 208" }), "Không lưu được")
        .message
    ).toContain("Máy chủ gặp lỗi");
    expect(classifyFestivalError(new AxiosError("Network Error"), "Không lưu được").message).toBe(
      "Không lưu được. Không kết nối được máy chủ, vui lòng kiểm tra mạng rồi thử lại."
    );
  });

  it("describes an impact warning with screenings and the no-cancellation context", () => {
    const text = describeImpactWarning(impactWarning as never);

    expect(text).toContain("2 suất sắp chiếu (1 suất đang bán online)");
    expect(text).toContain("từ 09:00 18/12/2026 đến 09:00 19/12/2026");
    expect(text).toContain("không còn hiển thị trên trang Liên hoan phim");
  });
});

describe("runWithImpactConfirmation", () => {
  const impact = apiError(409, {
    code: "FESTIVAL_VISIBILITY_IMPACT",
    message: "Cần xác nhận",
    details: { warnings: [{ kind: "HIDDEN_NOW", filmId: 1, filmName: "A" }] }
  });

  it("returns the first result without asking", async () => {
    const send = vi.fn().mockResolvedValue("ok");
    const confirm = vi.fn();

    expect(await runWithImpactConfirmation(send, confirm)).toEqual({
      status: "done",
      result: "ok"
    });
    expect(send).toHaveBeenCalledWith(false);
    expect(confirm).not.toHaveBeenCalled();
  });

  it("resends the same request with acknowledgeImpact after confirmation", async () => {
    const send = vi.fn().mockRejectedValueOnce(impact).mockResolvedValueOnce("ok");
    const confirm = vi.fn().mockResolvedValue(true);

    expect(await runWithImpactConfirmation(send, confirm)).toEqual({
      status: "done",
      result: "ok"
    });
    expect(send.mock.calls).toEqual([[false], [true]]);
    expect(confirm).toHaveBeenCalledWith([expect.objectContaining({ filmId: 1 })], "Cần xác nhận");
  });

  it("stops when the user goes back, and rethrows other errors", async () => {
    const send = vi.fn().mockRejectedValue(impact);
    expect(await runWithImpactConfirmation(send, vi.fn().mockResolvedValue(false))).toEqual({
      status: "cancelled"
    });
    expect(send).toHaveBeenCalledTimes(1);

    const changed = apiError(409, { code: "FESTIVAL_CHANGED", message: "Đã đổi" });
    await expect(
      runWithImpactConfirmation(vi.fn().mockRejectedValue(changed), vi.fn())
    ).rejects.toBe(changed);
  });
});
