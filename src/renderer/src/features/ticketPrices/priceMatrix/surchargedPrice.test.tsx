import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type { TicketSurchargeConfig } from "@shared/types";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import TicketPricesPage from "../TicketPricesPage";
import { U22_TEST_API, U22TestProviders } from "../u22Price.testUtils";
import { getSurchargedPrice, isSurchargeActive } from "./surchargedPrice";

configure({ asyncUtilTimeout: 5000 });

const CONFIG: TicketSurchargeConfig = {
  isEnabled: true,
  effectiveFrom: "2027-01-01",
  normalSeatSurcharge: 1000,
  vipSeatSurcharge: 5000,
  coupleSeatSurcharge: 20000,
  normal3DSurcharge: 15000,
  holiday3DSurcharge: 25000,
  longFilmMinDuration: 150,
  longFilmSurcharge: 7000,
  version: 1,
  updatedUser: "admin",
  updatedOnUtc: "2026-12-16T03:00:00.000Z"
};

describe("getSurchargedPrice: same rules as the backend, one ticket, without the long film surcharge", () => {
  const price = (overrides: Partial<Parameters<typeof getSurchargedPrice>[0]>) =>
    getSurchargedPrice({
      basePrice: 80000,
      positionCode: "T",
      versionCode: "2D",
      dateTypeId: 1,
      config: CONFIG,
      ...overrides
    });

  it.each([
    ["T", "2D", 1, 81000],
    ["V", "2D", 2, 85000],
    ["D", "2D", 1, 90000],
    ["T", "3D", 1, 96000],
    ["T", "3D", 2, 106000],
    ["V", "3D", 2, 110000],
    ["D", "3D", 1, 105000],
    [" v ", "3d", 1, 100000],
    ["T", "4D", 2, 81000]
  ])("seat %s, %s, day group %i → %i", (positionCode, versionCode, dateTypeId, expected) => {
    expect(price({ positionCode, versionCode, dateTypeId })).toBe(expected);
  });

  it("no line for other seats, no configuration, or 3D with an unknown day group", () => {
    ["DT", "NS", "NN", "PT", "-", "", undefined].forEach((positionCode) =>
      expect(price({ positionCode })).toBeNull()
    );
    expect(price({ config: null })).toBeNull();
    expect(price({ versionCode: "3D", dateTypeId: 0 })).toBeNull();
    expect(price({ versionCode: "2D", dateTypeId: 0 })).toBe(81000);
  });

  it("active only when switched on with a start date", () => {
    expect(isSurchargeActive(CONFIG)).toBe(true);
    expect(isSurchargeActive({ ...CONFIG, effectiveFrom: undefined })).toBe(true);
    expect(isSurchargeActive({ ...CONFIG, effectiveFrom: null })).toBe(false);
    expect(isSurchargeActive({ ...CONFIG, isEnabled: false })).toBe(false);
  });
});

describe("Giá vé thường → Giá mặc định: second price line", { timeout: 30000 }, () => {
  const SEATS = [
    { id: 1, name: "Ghế thường", positionCode: "T", isSeat: true, deleted: false },
    { id: 2, name: "Ghế VIP", positionCode: "V", isSeat: true, deleted: false },
    { id: 3, name: "Ghế đôi", positionCode: "D", isSeat: true, deleted: false },
    { id: 4, name: "Hạng A", positionCode: "DT", isSeat: true, deleted: false }
  ];
  const DAYPARTS = [
    { id: 1, dateTypeId: 1, name: "Sáng", fromTime: "08:00", toTime: "11:59", deleted: false },
    { id: 2, dateTypeId: 2, name: "Sáng CT", fromTime: "08:00", toTime: "11:59", deleted: false }
  ];
  const paged = <T,>(data: T[]) =>
    HttpResponse.json({ data, total: data.length, current: 1, pageSize: 100, pageCount: 1 });
  const table = (overrides: object) => ({
    id: 1,
    name: "x",
    effectiveFrom: null,
    effectiveTo: "2026-12-31",
    priceMechanism: "LEGACY",
    isBase: true,
    missingCellCount: 0,
    policyIssue: null,
    ...overrides
  });

  const setup = async (config: TicketSurchargeConfig | null) => {
    usePermissionStore.setState({
      assignments: [
        {
          permissionKey: "ticket_prices",
          actions: { access: true, list: true, create: true, update: true, delete: true }
        }
      ]
    });
    await initApi(U22_TEST_API);
    const price = (
      id: number,
      versionCode: string,
      daypartId: number,
      positionId: number,
      value: number
    ) => ({ id, versionCode, daypartId, positionId, price: value, pricingDate: null });
    const state = {
      config,
      prices: [
        price(1, "2D", 1, 1, 80000),
        price(2, "2D", 1, 3, 80000),
        price(3, "2D", 1, 4, 60000),
        price(4, "3D", 2, 2, 100000),
        { ...price(5, "2D", 1, 1, 70000), pricingDate: "2099-01-02" }
      ]
    };
    server.use(
      http.get(`${U22_TEST_API}/api/pos/ticket-surcharge/config`, () =>
        state.config
          ? HttpResponse.json(state.config)
          : HttpResponse.json({ code: "TICKET_SURCHARGE_CONFIG_UNAVAILABLE" }, { status: 503 })
      ),
      http.put(`${U22_TEST_API}/api/pos/ticket-surcharge/config`, async ({ request }) => {
        const body = (await request.json()) as TicketSurchargeConfig;
        state.config = { ...CONFIG, ...body, version: body.version + 1 };
        return HttpResponse.json(state.config);
      }),
      http.get(`${U22_TEST_API}/api/pos/pricing-versions`, () =>
        HttpResponse.json({
          today: "2026-12-16",
          versions: [
            table({}),
            table({
              id: 7,
              isBase: false,
              priceMechanism: "CONFIG",
              effectiveFrom: "2027-01-01",
              effectiveTo: null
            })
          ],
          surcharge: { isEnabled: true, effectiveFrom: "2027-01-01" }
        })
      ),
      http.get(`${U22_TEST_API}/api/pos/pricing-versions/7/prices`, () =>
        HttpResponse.json(state.prices)
      ),
      http.put(
        `${U22_TEST_API}/api/pos/pricing-versions/7/prices/:id`,
        async ({ request, params }) => {
          const body = (await request.json()) as { price: number };
          state.prices = state.prices.map((item) =>
            item.id === Number(params.id) ? { ...item, price: body.price } : item
          );
          return HttpResponse.json({});
        }
      ),
      http.get(`${U22_TEST_API}/api/pos/pricing`, () => paged([price(9, "2D", 1, 1, 75000)])),
      http.get(`${U22_TEST_API}/api/pos/day-part`, () => paged(DAYPARTS)),
      http.get(`${U22_TEST_API}/api/pos/position`, () => paged(SEATS))
    );
    render(
      <U22TestProviders>
        <TicketPricesPage />
      </U22TestProviders>
    );
    return state;
  };

  // Theo aria-label: findByRole quét cả bảng rất chậm trong jsdom.
  const getCell = (label: string) => screen.getByLabelText(`Sửa giá ${label}`);
  const cell = (label: string) => screen.findByLabelText(`Sửa giá ${label}`);
  const NORMAL = "2D · Ngày thường · Sáng · Ghế thường";
  const line = (label: string) =>
    within(getCell(label)).queryByTestId("surcharged-price")?.textContent ?? null;
  const expectLine = (label: string, text: string) =>
    waitFor(() => expect(line(label)).toContain(text));

  beforeEach(() => queryClient.clear());

  it("seats with a surcharge get the second line; Hạng A and empty cells do not", async () => {
    await setup(CONFIG);

    await expectLine(NORMAL, "81.000");
    expect(await cell(NORMAL)).toHaveTextContent("80.000");
    await expectLine("2D · Ngày thường · Sáng · Ghế đôi", "90.000");
    await expectLine("3D · Cuối tuần / Ngày lễ · Sáng CT · Ghế VIP", "130.000");
    expect(getCell(NORMAL).closest("td")).toHaveClass("tpm-seat-normal");
    expect(getCell("2D · Ngày thường · Sáng · Ghế đôi").closest("td")).toHaveClass(
      "tpm-seat-couple"
    );
    expect(getCell("3D · Cuối tuần / Ngày lễ · Sáng CT · Ghế VIP").closest("td")).toHaveClass(
      "tpm-seat-vip"
    );
    expect(screen.getByTestId("surcharge-legend")).toHaveTextContent("tô màu theo loại ghế");
    expect(line("2D · Ngày thường · Sáng · Hạng A")).toBeNull();
    expect(screen.getAllByTestId("surcharged-price")).toHaveLength(3);
    expect(screen.getByTestId("surcharge-legend")).toHaveTextContent("giá đã gồm phụ thu");
    expect(screen.getByTestId("surcharge-legend")).not.toHaveTextContent("dự kiến");

    fireEvent.mouseEnter(screen.getByLabelText("Giải thích giá đã gồm phụ thu"));
    expect(await screen.findByText("Chưa bao gồm phụ thu phim dài")).toBeInTheDocument();
  });

  it("surcharges switched off: the line is labelled as a projected price", async () => {
    await setup({ ...CONFIG, isEnabled: false });

    await expectLine(NORMAL, "81.000");
    expect(screen.getByTestId("surcharge-legend")).toHaveTextContent(
      "giá dự kiến khi bật phụ thu (đang tắt)"
    );
  });

  it("configuration unavailable: base prices only, with the reason", async () => {
    await setup(null);

    expect(await screen.findByTestId("surcharge-unavailable")).toBeInTheDocument();
    expect(await cell(NORMAL)).toHaveTextContent("80.000");
    expect(screen.queryByTestId("surcharged-price")).not.toBeInTheDocument();
    expect(screen.queryByTestId("surcharge-legend")).not.toBeInTheDocument();
  });

  it("the old table and the dated prices keep one line", async () => {
    await setup(CONFIG);
    await expectLine(NORMAL, "81.000");

    fireEvent.click(screen.getByText("Giá theo ngày cụ thể"));
    expect(await cell(`${NORMAL} · ngày 02/01/2099`)).toHaveTextContent("70.000");
    expect(screen.queryByTestId("surcharged-price")).not.toBeInTheDocument();
    expect(screen.queryByTestId("surcharge-legend")).not.toBeInTheDocument();

    fireEvent.click(screen.getByText("Giá mặc định"));
    fireEvent.click(screen.getByTestId("price-table-toggle"));
    await waitFor(() => expect(getCell(NORMAL)).toHaveTextContent("75.000"));
    expect(screen.queryByTestId("surcharged-price")).not.toBeInTheDocument();
    expect(screen.queryByTestId("surcharge-legend")).not.toBeInTheDocument();
  });

  it("editing the base price updates the second line; the form only holds the base price", async () => {
    await setup(CONFIG);
    await expectLine(NORMAL, "81.000");

    fireEvent.click(await cell(NORMAL));
    const dialog = await screen.findByRole("dialog");
    const input = within(dialog).getByPlaceholderText("Nhập giá vé");
    expect((input as HTMLInputElement).value.replace(/\D/g, "")).toBe("80000");
    fireEvent.change(input, { target: { value: "90000" } });
    fireEvent.click(within(dialog).getByRole("button", { name: /OK|Đồng ý/ }));

    await expectLine(NORMAL, "91.000");
  });

  it("saving the surcharge configuration updates the second line", async () => {
    await setup(CONFIG);
    await expectLine(NORMAL, "81.000");

    fireEvent.click(screen.getByRole("tab", { name: "Cấu hình phụ thu vé" }));
    fireEvent.change(await screen.findByRole("spinbutton", { name: /Phụ thu ghế thường/ }), {
      target: { value: "3000" }
    });
    fireEvent.click(screen.getByRole("button", { name: /Lưu cấu hình/ }));
    const dialog = await screen.findByRole("dialog", { name: "Lưu cấu hình phụ thu vé?" });
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(screen.queryByText("Chưa lưu")).not.toBeInTheDocument());

    fireEvent.click(screen.getByRole("tab", { name: "Giá vé thường" }));
    await expectLine(NORMAL, "83.000");
  });
});
