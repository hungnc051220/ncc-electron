// Thêm, dời, hoàn tác, xóa và bật tắt online: dữ liệu gửi lên backend, chặn trùng giờ và lỗi từng phần.
import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { ticketPricesApi } from "@renderer/api/ticketPrices.api";
import { queryClient } from "@renderer/lib/queryClient";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, renderHook, screen, waitFor } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { AxiosError } from "axios";
import type { PropsWithChildren } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { slotDateTime } from "../lib/schedule";
import { DATE, fakeWorkspace, HOLIDAY_PRICING, PRICING, screening } from "../testUtils";
import { usePlanScheduler } from "./usePlanScheduler";
import type { PlanWorkspace } from "./usePlanWorkspace";

const spyOnApis = () => ({
  create: vi.spyOn(planScreeningsApi, "create"),
  update: vi.spyOn(planScreeningsApi, "update").mockResolvedValue({}),
  delete: vi.spyOn(planScreeningsApi, "delete").mockResolvedValue([]),
  price: vi.spyOn(ticketPricesApi, "getByPlan").mockResolvedValue(PRICING)
});
let api: ReturnType<typeof spyOnApis>;
beforeEach(() => {
  api = spyOnApis();
  let id = 100;
  api.create.mockImplementation(async () => ({
    id: (id += 1),
    u22Policy: { source: "SCREENING_POLICY", u22Enabled: true, priceMode: "LIST" }
  }));
});

const Providers = ({ children }: PropsWithChildren) => (
  <QueryClientProvider client={queryClient}>
    <ConfigProvider theme={{ token: { motion: false } }}>
      <App>{children}</App>
    </ConfigProvider>
  </QueryClientProvider>
);
const renderScheduler = (ws: PlanWorkspace) =>
  renderHook(() => usePlanScheduler(ws), { wrapper: Providers }).result.current;
const slot = (hour: number, extra = {}) => ({
  filmId: 1,
  roomId: 1,
  date: DATE,
  start: hour * 60,
  ...extra
});
const httpError = (status: number, data: Record<string, unknown>) =>
  new AxiosError("lỗi", "ERR_BAD_RESPONSE", undefined, null, {
    status,
    data: { statusCode: status, ...data }
  } as never);

/** Suất đang giữ chỗ, đúng dạng `details.conflicts` của `PLAN_SCREENING_TIME_CONFLICT`. */
const SERVER_CONFLICT = {
  planScreenId: 77,
  planCinemaId: 2,
  planCinemaName: "Tuần phim",
  filmName: "Phim B",
  startTime: "14:00",
  endTime: "15:40"
};

describe("thêm suất", () => {
  it("gửi giá bảng, phiên bản giá, U22 và giờ chiếu kèm múi giờ", async () => {
    const { create } = renderScheduler(fakeWorkspace());
    expect(await create([slot(19)])).toBe(1);
    expect(api.create).toHaveBeenCalledWith({
      planCinemaId: 1,
      filmId: 1,
      roomId: 1,
      projectDate: DATE,
      projectTime: slotDateTime(slot(19)),
      daypartId: 7,
      priceOfPosition1: "D:95000",
      priceOfPosition2: "T:80000",
      priceOfPosition3: "V:85000",
      priceOfPosition4: "",
      priceMode: "LIST",
      pricingVersion: "aaaa",
      isOnlineSelling: 1,
      u22Enabled: true
    });
  });

  it("suất trùng giờ bị bỏ qua, kể cả trùng kế hoạch khác; trùng hết thì không gọi API", async () => {
    const held = { ...screening(9, "09:00", { planCinemaId: 2 }), planName: "Tuần phim" };
    const { create } = renderScheduler(fakeWorkspace({ others: [held] }));
    expect(await create([slot(9), slot(14)])).toBe(1);
    expect(await screen.findByText(/Đã thêm 1 suất chiếu, bỏ qua 1 suất/)).toBeInTheDocument();
    api.create.mockClear();
    expect(await create([slot(10)])).toBe(0);
    expect(api.create).not.toHaveBeenCalled();
    expect(await screen.findByText(/của Tuần phim\. Hai suất cùng phòng/)).toBeInTheDocument();
  });

  it("chưa đọc được lịch phòng thì không lưu", async () => {
    const loadBusy = async () => {
      throw new Error("mất mạng");
    };
    const { create } = renderScheduler(fakeWorkspace({ loadBusy }));
    expect(await create([slot(9)])).toBe(0);
    expect(api.create).not.toHaveBeenCalled();
    expect(await screen.findByText(/Chưa kiểm tra được lịch phòng/)).toBeInTheDocument();
  });

  it("phòng chưa có giá thì không lưu suất giá 0đ", async () => {
    api.price.mockResolvedValue({ ...PRICING, pricings: {} });
    const { create } = renderScheduler(fakeWorkspace());
    expect(await create([slot(9)])).toBe(0);
    expect(api.create).not.toHaveBeenCalled();
    expect(await screen.findByText(/chưa có giá vé/)).toBeInTheDocument();
  });

  it("một suất lỗi không làm mất các suất đã thêm; hoàn tác chỉ xóa suất đã thêm", async () => {
    api.create.mockImplementationOnce(async () => {
      throw httpError(400, { message: "Đã có lịch chiếu tồn tại" });
    });
    const { create } = renderScheduler(fakeWorkspace());
    expect(await create([slot(9), slot(14), slot(18)])).toBe(2);
    expect(await screen.findByText(/1 suất chưa thêm được: Đã có lịch chiếu/)).toBeInTheDocument();
    fireEvent.click(await screen.findByRole("button", { name: "Hoàn tác" }));
    expect(await screen.findByText("Đã hoàn tác")).toBeInTheDocument();
    expect(api.delete.mock.calls).toEqual([[[101]], [[102]]]);
  });

  it("một suất lệch giá, một suất bị người khác xếp trước: báo cả hai lỗi", async () => {
    const details = { requested: null, current: HOLIDAY_PRICING };
    api.create
      .mockRejectedValueOnce(httpError(409, { code: "PRICING_STALE", details }))
      .mockRejectedValueOnce(
        httpError(400, {
          code: "PLAN_SCREENING_TIME_CONFLICT",
          message: "Đã có lịch chiếu tồn tại: câu dài của backend",
          details: { gapMinutes: 5, conflicts: [SERVER_CONFLICT] }
        })
      );
    const { create } = renderScheduler(fakeWorkspace());
    expect(await create([slot(9), slot(14), slot(18)])).toBe(1);
    expect(await screen.findByText(/Giá vé vừa thay đổi, 1 suất chưa/)).toBeInTheDocument();
    expect(
      await screen.findByText(
        "1 suất chưa thêm được: Trùng giờ với Phim B (14:00–15:40) của Tuần phim"
      )
    ).toBeInTheDocument();
  });

  it("409 giá vừa đổi: trả chi tiết cho form, không tự lưu lại", async () => {
    const details = { requested: null, current: HOLIDAY_PRICING };
    api.create.mockRejectedValue(httpError(409, { code: "PRICING_STALE", details }));
    const onStale = vi.fn();
    const { create } = renderScheduler(fakeWorkspace());
    // Giá người dùng đang thấy trên form được gửi nguyên, không âm thầm tra lại giá mới.
    expect(await create([slot(9)], { pricingOf: () => PRICING }, onStale)).toBe(0);
    expect(api.price).not.toHaveBeenCalled();
    expect(api.create).toHaveBeenCalledTimes(1);
    expect(onStale).toHaveBeenCalledWith(expect.objectContaining({ current: HOLIDAY_PRICING }));
  });

  it("máy chủ không xác nhận U22 thì cảnh báo", async () => {
    api.create.mockResolvedValue({ id: 5 } as never);
    const { create } = renderScheduler(fakeWorkspace());
    await create([slot(9)]);
    expect(await screen.findByText(/máy chủ chưa xác nhận thiết lập U22/)).toBeInTheDocument();
  });

  it("hai lượt thêm liên tiếp chạy lần lượt, lượt sau thấy suất của lượt trước", async () => {
    const saved: ReturnType<typeof screening>[] = [];
    api.create.mockImplementation(async (dto) => {
      await new Promise((done) => setTimeout(done, 20));
      saved.push(screening(50, "09:00", { roomId: dto.roomId }));
      return { id: 50 } as never;
    });
    const { create } = renderScheduler(fakeWorkspace({ loadBusy: async () => [...saved] }));
    expect(await Promise.all([create([slot(9)]), create([slot(9)])])).toEqual([1, 0]);
    expect(api.create).toHaveBeenCalledTimes(1);
  });
});

describe("dời suất", () => {
  it("giá bảng tra lại theo vị trí mới; hoàn tác gửi lại giá và phiên bản giá của vị trí cũ", async () => {
    const item = screening(1, "09:00");
    api.price.mockImplementation(async (dto) => (dto.roomId === 2 ? HOLIDAY_PRICING : PRICING));
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item] }));
    expect(await move(item, { roomId: 2 })).toBe(true);
    const [id, dto] = api.update.mock.calls[0];
    expect(id).toBe(1);
    expect(dto).toMatchObject({
      roomId: 2,
      priceMode: "LIST",
      pricingVersion: "bbbb",
      priceOfPosition2: "T:90000"
    });
    // Không gửi U22: backend giữ thiết lập đang lưu.
    expect(dto).not.toHaveProperty("u22Enabled");
    expect(await screen.findByText(/giá ghế thường 80,000 → 90,000/)).toBeInTheDocument();

    fireEvent.click(screen.getByRole("button", { name: "Hoàn tác" }));
    await waitFor(() => expect(api.update).toHaveBeenCalledTimes(2));
    expect(api.update.mock.calls[1][1]).toMatchObject({
      roomId: 1,
      priceMode: "LIST",
      pricingVersion: "aaaa",
      priceOfPosition2: "T:80000",
      u22Enabled: true
    });
  });

  it.each(["MANUAL", "UNIFORM"] as const)("giá %s giữ nguyên, không tra giá bảng", async (mode) => {
    const item = screening(1, "09:00", {
      priceOfPosition2: "T:60000",
      u22Policy: { source: "SCREENING_POLICY", u22Enabled: false, priceMode: mode }
    });
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item] }));
    await move(item, { start: 900 });
    expect(api.price).not.toHaveBeenCalled();
    expect(api.update.mock.calls[0][1]).toMatchObject({
      priceMode: mode,
      priceOfPosition2: "T:60000"
    });
    expect(api.update.mock.calls[0][1]).not.toHaveProperty("pricingVersion");
  });

  it("suất cũ chưa ghi nguồn giá và lệch giá bảng: giữ giá đang bán", async () => {
    const item = screening(1, "09:00", { priceOfPosition2: "T:60000", u22Policy: undefined });
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item] }));
    await move(item, { start: 900 });
    expect(api.update.mock.calls[0][1]).toMatchObject({
      priceMode: "MANUAL",
      priceOfPosition2: "T:60000"
    });
  });

  it("vị trí mới trùng giờ thì không gọi API", async () => {
    const item = screening(1, "09:00");
    const other = screening(2, "14:00");
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item, other] }));
    expect(await move(item, { start: 13 * 60 })).toBe(false);
    expect(api.update).not.toHaveBeenCalled();
    expect(await screen.findByText(/Suất giữ nguyên vị trí cũ/)).toBeInTheDocument();
    // Lùi vài phút so với chính nó không bị coi là trùng.
    expect(await move(item, { start: 9 * 60 + 10 })).toBe(true);
  });

  it.each([
    ["đã có giao dịch", 409, "PLAN_SCREENING_HAS_TRANSACTIONS", null, "Câu của backend"],
    [
      "người khác vừa xếp suất vào chỗ đó",
      400,
      "PLAN_SCREENING_TIME_CONFLICT",
      { gapMinutes: 5, conflicts: [SERVER_CONFLICT] },
      "Trùng giờ với Phim B (14:00–15:40) của Tuần phim"
    ],
    ["backend cũ, trùng giờ không có mã", 400, undefined, null, "Câu của backend"]
  ])("backend từ chối (%s): báo lý do và vị trí cũ", async (_, status, code, details, text) => {
    api.update.mockRejectedValue(httpError(status, { code, details, message: "Câu của backend" }));
    const item = screening(1, "09:00");
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item] }));
    expect(await move(item, { start: 900 })).toBe(false);
    expect(
      await screen.findByText(`Không dời được, suất giữ nguyên vị trí cũ. ${text}`)
    ).toBeInTheDocument();
  });

  it("mất mạng khi dời: không khẳng định suất còn ở vị trí cũ", async () => {
    api.update.mockRejectedValue(new AxiosError("Network Error", "ERR_NETWORK"));
    const item = screening(1, "09:00");
    const { move } = renderScheduler(fakeWorkspace({ screenings: [item] }));
    expect(await move(item, { start: 900 })).toBe(false);
    expect(await screen.findByText("Network Error")).toBeInTheDocument();
    expect(screen.queryByText(/vị trí cũ/)).not.toBeInTheDocument();
  });
});

describe("xóa và bán online", () => {
  it("xóa cần xác nhận, giữ lại suất đã qua ngày, báo suất chưa xóa được", async () => {
    api.delete.mockImplementation(async ([id]) => {
      if (id === 2) throw httpError(400, { message: "Suất đã bán vé" });
      return [];
    });
    const past = { ...screening(3, "09:00", { roomId: 3 }), isPastDay: true };
    const items = [screening(1, "09:00"), screening(2, "14:00"), past];
    renderScheduler(fakeWorkspace({ screenings: items })).confirmDelete(items);
    expect(api.delete).not.toHaveBeenCalled();
    fireEvent.click(await screen.findByRole("button", { name: "Xóa 2 suất" }));
    expect(await screen.findByText("Đã xóa 1 suất chiếu")).toBeInTheDocument();
    expect(screen.getByText(/1 suất chưa xóa được: Suất đã bán vé/)).toBeInTheDocument();
    expect(api.delete.mock.calls.flat(2)).toEqual([1, 2]);
  });

  it("bật tắt online chỉ gửi isOnlineSelling của suất cần đổi", async () => {
    const items = [screening(1, "09:00"), screening(2, "14:00", { isOnlineSelling: 0 })];
    await renderScheduler(fakeWorkspace({ screenings: items })).setOnline(items, false);
    expect(api.update.mock.calls).toEqual([[1, { isOnlineSelling: 0 }]]);
  });
});

describe("xóa ngày", () => {
  const setupDay = (ws: Partial<PlanWorkspace>) => {
    const removeDay = vi.fn();
    const addDays = vi.fn();
    const onDone = vi.fn();
    renderScheduler(fakeWorkspace({ ...ws, removeDay, addDays })).confirmRemoveDay(DATE, onDone);
    return { removeDay, addDays, onDone };
  };

  it("ngày trống: bỏ ngay, không hỏi", () => {
    const { removeDay, onDone } = setupDay({});
    expect(removeDay).toHaveBeenCalledWith(DATE);
    expect(onDone).toHaveBeenCalled();
    expect(api.delete).not.toHaveBeenCalled();
  });

  it("ngày còn suất: cảnh báo trước, xác nhận mới xóa suất rồi bỏ ngày", async () => {
    const { removeDay, addDays } = setupDay({
      screenings: [screening(1, "09:00"), screening(2, "14:00")]
    });
    expect(await screen.findByText(/Ngày này đang có 2 suất chiếu/)).toBeInTheDocument();
    expect(removeDay).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole("button", { name: "Xóa ngày và 2 suất" }));
    await waitFor(() => expect(removeDay).toHaveBeenCalledWith(DATE));
    expect(api.delete).toHaveBeenCalled();
    expect(addDays).not.toHaveBeenCalled();
  });

  it("backend từ chối xóa suất: ngày vẫn còn", async () => {
    api.delete.mockRejectedValue(httpError(400, { message: "Suất đã bán vé" }));
    const { removeDay } = setupDay({ screenings: [screening(1, "09:00")] });
    fireEvent.click(await screen.findByRole("button", { name: "Xóa ngày và 1 suất" }));
    await waitFor(() => expect(api.delete).toHaveBeenCalled());
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: "Xóa ngày và 1 suất" })).not.toBeInTheDocument()
    );
    expect(removeDay).not.toHaveBeenCalled();
  });
});
