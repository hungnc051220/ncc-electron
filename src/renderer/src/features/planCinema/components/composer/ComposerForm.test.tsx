// Form thêm suất: lý do giá theo ngày, nguồn giá (LIST / MANUAL / UNIFORM), ưu đãi U22 theo suất, chặn lưu khi giá chưa sẵn
// sàng, 409 PRICING_STALE. Chuyển từ test của popup "Thêm ca chiếu mới" cũ.
import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { PlanPricingProps } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { delay, http, HttpResponse } from "msw";
import { describe, expect, it, vi } from "vitest";
import { usePlanScheduler } from "../../hooks/usePlanScheduler";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import { DATE, fakeWorkspace, HOLIDAY_PRICING, PRICING, RULES, screening } from "../../testUtils";
import ComposerForm from "./ComposerForm";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://composer.test";

type Options = {
  pricing?: PlanPricingProps;
  pricingResponse?: () => Response;
  pricingDelayMs?: number;
  createResponse?: () => Response;
  filmId?: number;
  times?: number[];
  ws?: Partial<PlanWorkspace>;
};
const setup = async ({
  pricing = PRICING,
  pricingResponse,
  pricingDelayMs = 0,
  createResponse,
  filmId = 1,
  times = [19 * 60],
  ws
}: Options = {}) => {
  await initApi(API);
  const state = { creates: [] as Record<string, unknown>[], pricing };
  server.use(
    http.post(`${API}/api/pos/pricing/plan-pricing`, async () => {
      if (pricingDelayMs) await delay(pricingDelayMs);
      return pricingResponse?.() ?? HttpResponse.json(state.pricing);
    }),
    http.post(`${API}/api/pos/plan-screenings`, async ({ request }) => {
      state.creates.push((await request.json()) as Record<string, unknown>);
      return createResponse?.() ?? HttpResponse.json({ id: 999 });
    })
  );
  const workspace = fakeWorkspace(ws);
  const Form = () => (
    <ComposerForm
      ws={workspace}
      scheduler={usePlanScheduler(workspace)}
      initial={{ filmId, roomIds: [1], dates: [DATE], times }}
    />
  );
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <Form />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return state;
};
const addButton = (count = 1) =>
  screen.findByRole("button", { name: `Thêm ${count} suất chiếu` }, { timeout: 5000 });
const u22 = () => screen.getByRole("checkbox", { name: "Áp dụng ưu đãi U22" });
const priceMode = (name: string) => fireEvent.click(screen.getByText(name));
const submit = async (state: { creates: unknown[] }, count = 1) => {
  fireEvent.click(await addButton(count));
  await waitFor(() => expect(state.creates).toHaveLength(count));
};

describe("ComposerForm", { timeout: 30000 }, () => {
  it("ngày thường: ghi lý do giá, U22 mặc định bật, gửi LIST kèm phiên bản giá", async () => {
    const state = await setup();
    await addButton();
    expect(screen.getByText(/Ngày thường — giá theo phân loại ngày/)).toBeInTheDocument();
    expect(u22()).toBeChecked();
    expect(u22()).toBeEnabled();
    await submit(state);
    expect(state.creates[0]).toMatchObject({
      priceOfPosition2: "T:80000",
      priceOfPosition3: "V:85000",
      priceMode: "LIST",
      pricingVersion: "aaaa",
      u22Enabled: true,
      daypartId: 7,
      isOnlineSelling: 1
    });
  });

  it("Đồng giá: U22 tắt và khóa kèm lý do; bỏ Đồng giá thì về mặc định", async () => {
    await setup();
    await addButton();
    priceMode("Đồng giá");
    expect(u22()).not.toBeChecked();
    expect(u22()).toBeDisabled();
    expect(screen.getByText("Suất chiếu Đồng giá không áp dụng ưu đãi U22.")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Nhập giá Đồng giá" })).toBeDisabled();
    priceMode("Giá bảng");
    expect(u22()).toBeChecked();
  });

  it("bỏ Đồng giá không tự bật lại U22 người dùng đã tắt; gửi UNIFORM một giá", async () => {
    const state = await setup();
    await addButton();
    fireEvent.click(u22());
    priceMode("Đồng giá");
    priceMode("Giá bảng");
    expect(u22()).not.toBeChecked();
    priceMode("Đồng giá");
    fireEvent.change(screen.getByPlaceholderText("Giá áp dụng cho mọi loại ghế"), {
      target: { value: "50000" }
    });
    await submit(state);
    expect(state.creates[0]).toMatchObject({
      priceMode: "UNIFORM",
      u22Enabled: false,
      priceOfPosition1: "D:50000",
      priceOfPosition2: "T:50000",
      priceOfPosition3: "V:50000"
    });
  });

  it("nhập tay: chỉ loại ghế đã sửa đổi giá, gửi MANUAL", async () => {
    const state = await setup();
    await addButton();
    priceMode("Nhập tay");
    fireEvent.change(screen.getByDisplayValue("80,000"), { target: { value: "75000" } });
    await submit(state);
    expect(state.creates[0]).toMatchObject({
      priceMode: "MANUAL",
      priceOfPosition2: "T:75000",
      priceOfPosition3: "V:85000",
      u22Enabled: true
    });
  });

  it("ngày lễ: giá ngày lễ, U22 tắt và khóa", async () => {
    const state = await setup({ pricing: HOLIDAY_PRICING });
    await addButton();
    expect(screen.getByText(/Ngày lễ: Ngày văn hóa — áp dụng giá ngày lễ/)).toBeInTheDocument();
    expect(u22()).toBeDisabled();
    expect(
      screen.getByText("Ngày lễ (Ngày văn hóa): không áp dụng ưu đãi U22.")
    ).toBeInTheDocument();
    await submit(state);
    expect(state.creates[0]).toMatchObject({ priceOfPosition2: "T:90000", u22Enabled: false });
  });

  it("ngày lễ tính giá theo thứ: giá ngày thường, U22 vẫn tắt", async () => {
    const state = await setup({
      pricing: {
        ...PRICING,
        isHoliday: true,
        holidayName: "Phụ nữ Việt Nam",
        applyHolidayPrice: false
      }
    });
    await addButton();
    expect(screen.getByText(/Ngày lễ: Phụ nữ Việt Nam — theo giá ngày thường/)).toBeInTheDocument();
    await submit(state);
    expect(state.creates[0]).toMatchObject({ priceOfPosition2: "T:80000", u22Enabled: false });
  });

  it("ngày không áp ưu đãi: U22 tắt và khóa", async () => {
    await setup({ pricing: { ...PRICING, isPromotionExcluded: true } });
    await addButton();
    expect(u22()).toBeDisabled();
    expect(screen.getByText(/Ngày không áp ưu đãi theo chính sách NCC/)).toBeInTheDocument();
  });

  it("phim 3D: bảng giá mới được U22, bảng giá cũ thì không", async () => {
    const state = await setup({ filmId: 2, pricing: { ...PRICING, surchargeMode: "CONFIG" } });
    await submit(state);
    expect(state.creates[0]).toMatchObject({ u22Enabled: true });
  });
  it("phim 3D với bảng giá cũ: U22 tắt và khóa", async () => {
    await setup({ filmId: 2 });
    await addButton();
    expect(u22()).toBeDisabled();
    expect(u22()).not.toBeChecked();
  });

  it("DB chưa có bảng chính sách U22: báo rõ và không gửi u22Enabled", async () => {
    const rules = {
      ...RULES,
      schema: { ...RULES.schema, screeningPolicy: false },
      ready: false
    };
    const state = await setup({ ws: { rules } });
    await addButton();
    expect(u22()).toBeDisabled();
    expect(screen.getByText(/chưa được cập nhật cấu trúc V3\.2/)).toBeInTheDocument();
    await submit(state);
    expect(state.creates[0]).not.toHaveProperty("u22Enabled");
  });

  it("503 thiếu bảng chính sách khi lưu: báo lỗi, giữ nguyên giờ đã nhập", async () => {
    const state = await setup({
      createResponse: () =>
        HttpResponse.json(
          { statusCode: 503, code: "U22_SCREENING_POLICY_SCHEMA_MISSING", message: "missing" },
          { status: 503 }
        )
    });
    await submit(state);
    expect(
      await screen.findByText(/chưa lưu được thiết lập U22 theo suất\. Chưa lưu thay đổi\./)
    ).toBeInTheDocument();
    expect(await addButton()).toBeEnabled();
  });

  it("đang tải giá thì chưa cho lưu", async () => {
    await setup({ pricingDelayMs: 400 });
    expect(await screen.findByRole("button", { name: "Đang tải giá vé…" })).toBeDisabled();
    expect(await addButton()).toBeEnabled();
  });

  it("lỗi khung giờ chồng nhau: báo rõ lý do và không cho lưu", async () => {
    await setup({
      pricingResponse: () =>
        HttpResponse.json(
          { statusCode: 400, code: "PRICING_DAY_PART_AMBIGUOUS", message: "ambiguous" },
          { status: 400 }
        )
    });
    expect(
      await screen.findByText(/Có nhiều khung giờ cùng chứa giờ chiếu này/, undefined, {
        timeout: 6000
      })
    ).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Chưa có giá vé" })).toBeDisabled();
  });

  it("409 giá vừa đổi: so giá cũ mới, chỉ lưu khi người dùng bấm Thêm lại", async () => {
    let isStale = true;
    const state = await setup({
      createResponse: () =>
        isStale
          ? HttpResponse.json(
              {
                statusCode: 409,
                code: "PRICING_STALE",
                message: "Giá vé của ca chiếu đã thay đổi",
                details: {
                  requested: {
                    daypartId: 7,
                    priceOfPosition1: "D:95000",
                    priceOfPosition2: "T:80000",
                    priceOfPosition3: "V:85000",
                    priceOfPosition4: ""
                  },
                  current: HOLIDAY_PRICING
                }
              },
              { status: 409 }
            )
          : HttpResponse.json({ id: 999 })
    });
    await submit(state);
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByText("80,000")).toBeInTheDocument();
    expect(within(dialog).getByText("90,000")).toBeInTheDocument();
    isStale = false;
    state.pricing = HOLIDAY_PRICING;
    fireEvent.click(within(dialog).getByRole("button", { name: "Tải giá mới" }));
    await screen.findByText(/áp dụng giá ngày lễ/, undefined, { timeout: 5000 });
    expect(state.creates).toHaveLength(1);
    fireEvent.click(await addButton());
    await waitFor(() => expect(state.creates).toHaveLength(2));
    expect(state.creates[1]).toMatchObject({ pricingVersion: "bbbb", priceOfPosition2: "T:90000" });
  });

  it("tắt bán online phải xác nhận thêm một lần", async () => {
    const state = await setup();
    await addButton();
    fireEvent.click(screen.getByRole("checkbox", { name: "Bán online" }));
    fireEvent.click(await addButton());
    const confirm = await screen.findByRole("button", { name: "Xác nhận lưu" });
    expect(state.creates).toHaveLength(0);
    fireEvent.click(confirm);
    await waitFor(() => expect(state.creates).toHaveLength(1));
    expect(state.creates[0]).toMatchObject({ isOnlineSelling: 0 });
  });

  it("suất trùng giờ được nêu trước và bỏ qua khi lưu", async () => {
    const state = await setup({
      times: [9 * 60, 14 * 60],
      ws: { screenings: [screening(1, "09:30")] }
    });
    await addButton();
    expect(screen.getByText(/1 trùng giờ, sẽ bỏ qua/)).toBeInTheDocument();
    await submit(state);
    expect(state.creates[0].projectTime).toContain("T14:00:00");
  });
});
