import { initApi } from "@renderer/api/client";
import { toVersionPricingDate } from "@renderer/api/pricingVersions.api";
import PlanPriceBreakdown from "@renderer/features/planCinema/components/tabScheduling/PlanPriceBreakdown";
import {
  getPlanPriceFacts,
  getPlanPricingErrorMessage
} from "@renderer/features/planCinema/components/tabScheduling/planPricing";
import { queryClient } from "@renderer/lib/queryClient";
import { usePermissionStore } from "@renderer/store/permission.store";
import { server } from "@renderer/test/msw/server";
import type {
  PlanPricingProps,
  PricingVersionList,
  PricingVersionProps,
  TicketSurchargeConfig,
  UpdateTicketSurchargeConfigDto
} from "@shared/types";
import { configure, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import dayjs from "dayjs";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import TicketPricesPage from "../../TicketPricesPage";
import { U22_TEST_API, U22TestProviders } from "../../u22Price.testUtils";
import TicketSurchargeTab, { effectiveFromMessage } from "../surcharge/TicketSurchargeTab";
import {
  legacyRangeText,
  priceTableLabel,
  priceTableNotices,
  resolvePriceTables,
  surchargeDateHint,
  surchargeDateMismatchError
} from "./priceTables";

// Giá vé chỉ tải sau khi đã xác định bảng giá (không bao giờ hiện nhầm bảng): chuỗi tải dài hơn 1 giây mặc định.
configure({ asyncUtilTimeout: 5000 });

const version = (overrides: Partial<PricingVersionProps>): PricingVersionProps => ({
  id: 1,
  name: "Bảng giá hiện hành",
  effectiveFrom: null,
  effectiveTo: "2026-12-31",
  priceMechanism: "LEGACY",
  isBase: true,
  status: "ACTIVE",
  usageCount: 120,
  defaultPriceCount: 52,
  datedPriceCount: 5,
  missingCellCount: 0,
  unusedDatedPriceCount: 0,
  policyIssue: null,
  canDelete: false,
  canChangePolicy: false,
  sourceVersionId: null,
  createdUser: "migration",
  createdOn: null,
  updatedUser: null,
  updatedOn: null,
  ...overrides
});
const BASE = version({});
const NEW_TABLE = version({
  id: 7,
  name: "Tên phiên bản bất kỳ",
  effectiveFrom: "2027-01-01",
  effectiveTo: null,
  priceMechanism: "CONFIG",
  isBase: false,
  status: "UPCOMING",
  usageCount: 0,
  defaultPriceCount: 3,
  datedPriceCount: 0,
  canDelete: true,
  canChangePolicy: true,
  sourceVersionId: 1
});
const LIST: PricingVersionList = {
  today: "2026-12-15",
  versions: [BASE, NEW_TABLE],
  surcharge: { isEnabled: true, effectiveFrom: "2027-01-01" }
};

describe("price tables: new / old table from the API metadata (never by id or name)", () => {
  it("one new table (base price + surcharges) and one old table", () => {
    expect(resolvePriceTables(LIST.versions)).toEqual({
      current: NEW_TABLE,
      legacy: BASE,
      problem: null
    });
    expect(priceTableLabel(NEW_TABLE)).toBe("Bảng giá mới");
    expect(priceTableLabel(BASE)).toBe("Bảng giá cũ");
  });

  it("no new table yet (Production before its initialisation): only the old table, no problem", () => {
    expect(resolvePriceTables([version({ effectiveTo: null })])).toMatchObject({
      current: null,
      legacy: { id: 1 },
      problem: null
    });
  });

  it("abnormal data never picks a table: two new tables, two old tables, wrong order, missing date", () => {
    const twoNew = resolvePriceTables([
      BASE,
      NEW_TABLE,
      { ...NEW_TABLE, id: 8, effectiveFrom: "2027-06-01" }
    ]);
    expect(twoNew.current).toBeNull();
    expect(twoNew.legacy?.id).toBe(1);
    expect(twoNew.problem).toContain("có 2 bảng giá mới (áp dụng từ 01/01/2027, 01/06/2027)");

    const twoOld = resolvePriceTables([
      BASE,
      NEW_TABLE,
      version({ id: 9, isBase: false, effectiveFrom: "2026-06-01" })
    ]);
    expect(twoOld.legacy).toBeNull();
    expect(twoOld.current?.id).toBe(7);
    expect(twoOld.problem).toContain("có 2 bảng giá cũ");

    const wrongOrder = resolvePriceTables([
      version({ id: 9, isBase: false, effectiveFrom: "2027-03-01" }),
      NEW_TABLE
    ]);
    expect(wrongOrder).toMatchObject({ current: null, legacy: null });
    expect(wrongOrder.problem).toContain("bảng giá cũ bắt đầu sau bảng giá mới");

    expect(resolvePriceTables([BASE, { ...NEW_TABLE, effectiveFrom: null }]).problem).toContain(
      "bảng giá mới chưa có ngày áp dụng"
    );
  });

  it("old table range comes from the data (never hard-coded)", () => {
    expect(legacyRangeText(resolvePriceTables(LIST.versions))).toBe("Áp dụng đến hết 31/12/2026");
    expect(
      legacyRangeText(
        resolvePriceTables([
          { ...BASE, effectiveTo: "2027-01-31" },
          { ...NEW_TABLE, effectiveFrom: "2027-02-01" }
        ])
      )
    ).toBe("Áp dụng đến hết 31/01/2027");
    expect(legacyRangeText(resolvePriceTables([{ ...BASE, effectiveTo: null }]))).toBe(
      "Đang áp dụng (chưa có bảng giá mới)"
    );
  });

  it("notices: surcharge mismatch of either table, missing cells of the new table only", () => {
    const tables = resolvePriceTables([
      { ...BASE, unusedDatedPriceCount: 5 },
      {
        ...NEW_TABLE,
        missingCellCount: 4,
        policyIssue: { code: "SURCHARGE_STARTS_LATER", message: "backend" }
      }
    ]);
    const surcharge = { isEnabled: true, effectiveFrom: "2027-01-05" };

    const current = priceTableNotices("current", tables, surcharge).map((notice) => notice.text);
    expect(current[0]).toBe(
      "Ngày bắt đầu áp dụng phụ thu (05/01/2027) khác ngày áp dụng bảng giá mới (01/01/2027): suất chiếu trong khoảng lệch chưa xác nhận được giá. Sửa ở tab Cấu hình phụ thu vé."
    );
    expect(current[1]).toContain("Bảng giá mới còn thiếu 4 mức giá");
    const legacy = priceTableNotices("legacy", tables, surcharge).map((notice) => notice.text);
    // Old table: only the surcharge mismatch (no notice about its dated prices, NCC 16/12/2026).
    expect(legacy).toEqual([current[0]]);
    expect(priceTableNotices("current", resolvePriceTables(LIST.versions), LIST.surcharge)).toEqual(
      []
    );
  });

  it("surcharge start date: must equal the new table's date; switching OFF with a new table is warned", () => {
    const tables = resolvePriceTables(LIST.versions);
    expect(surchargeDateHint({ isEnabled: true, effectiveFrom: "2027-01-01", tables })).toBeNull();
    expect(
      surchargeDateHint({ isEnabled: true, effectiveFrom: "2026-12-20", tables })
    ).toMatchObject({
      type: "warning",
      suggest: "2027-01-01"
    });
    expect(surchargeDateHint({ isEnabled: true, effectiveFrom: null, tables })?.suggest).toBe(
      "2027-01-01"
    );
    expect(surchargeDateHint({ isEnabled: false, effectiveFrom: null, tables })?.message).toContain(
      "không tự quay về giá cũ"
    );
    expect(
      surchargeDateHint({
        isEnabled: true,
        effectiveFrom: "2027-01-01",
        tables: resolvePriceTables([BASE])
      })?.message
    ).toContain("Chưa có bảng giá mới");
    expect(
      surchargeDateMismatchError({ isEnabled: true, effectiveFrom: "2027-01-05", tables })
    ).toBe("Phải trùng ngày áp dụng bảng giá mới (01/01/2027)");
    expect(
      surchargeDateMismatchError({ isEnabled: false, effectiveFrom: "2027-01-05", tables })
    ).toBeNull();
    expect(
      surchargeDateMismatchError({ isEnabled: true, effectiveFrom: "2027-01-01", tables })
    ).toBeNull();
  });

  it("price for one date is sent as the Vietnam calendar date, whatever the picker's UTC instant", () => {
    expect(toVersionPricingDate("2027-02-14")).toBe("2027-02-14");
    expect(toVersionPricingDate(dayjs.tz("2027-02-14 00:00", "Asia/Ho_Chi_Minh"))).toBe(
      "2027-02-14"
    );
    expect(toVersionPricingDate("2027-02-13T17:00:00.000Z")).toBe("2027-02-14");
    expect(toVersionPricingDate(null)).toBeNull();
  });
});

describe("screening preview: price table of the screening date (labels, no version name)", () => {
  const pricing = (overrides: Partial<PlanPricingProps>): PlanPricingProps => ({
    dayPartId: 7,
    pricings: { T: 80000, V: 85000, D: 90000 },
    dateValue: "2027-01-02",
    surchargeMode: "CONFIG",
    priceTable: { ...NEW_TABLE },
    priceBreakdown: {
      V: {
        seatKind: "VIP",
        surchargeApplicable: true,
        basePrice: 80000,
        seatSurcharge: 5000,
        versionSurcharge: 0,
        durationSurcharge: 0,
        totalSurcharge: 5000,
        finalPrice: 85000
      }
    },
    ...overrides
  });

  it("facts: new / old table, its range, how the price is built", () => {
    const facts = (overrides: Partial<PlanPricingProps>) =>
      getPlanPriceFacts(pricing(overrides)).map((fact) => `${fact.label}: ${fact.value}`);
    expect(facts({})).toEqual([
      "Bảng giá: Mới, áp dụng từ 01/01/2027",
      "Cách tính: Giá cơ bản + phụ thu"
    ]);
    expect(facts({ surchargeMode: "LEGACY", priceTable: { ...BASE } })).toEqual([
      "Bảng giá: Cũ, áp dụng đến hết 31/12/2026",
      "Cách tính: Giá cũ (không phụ thu)"
    ]);
    expect(
      facts({
        surchargeMode: "LEGACY",
        priceTable: { ...BASE },
        priceBreakdown: null,
        legacyFilmAddOn: 10000
      })
    ).toEqual([
      "Bảng giá: Cũ, áp dụng đến hết 31/12/2026",
      "Cách tính: Giá cũ: giá bảng + giá cộng thêm của phim 10.000đ"
    ]);
    expect(facts({ priceTable: undefined })).toEqual([]);
  });

  it("old table: the facts only; new table: the facts and the breakdown popover; manual price: neither", () => {
    const { rerender } = render(
      <PlanPriceBreakdown
        pricing={pricing({
          surchargeMode: "LEGACY",
          priceBreakdown: null,
          priceTable: { ...BASE }
        })}
      />
    );
    expect(screen.getByTestId("plan-price-table")).toHaveTextContent("Cũ, áp dụng đến hết");
    expect(screen.queryByTestId("plan-price-breakdown-trigger")).not.toBeInTheDocument();

    rerender(<PlanPriceBreakdown pricing={pricing({})} />);
    expect(screen.getByTestId("plan-price-table")).toHaveTextContent("Mới, áp dụng từ");
    expect(screen.getByTestId("plan-price-table")).not.toHaveTextContent("Tên phiên bản bất kỳ");
    expect(screen.getByTestId("plan-price-breakdown-trigger")).toBeInTheDocument();

    rerender(<PlanPriceBreakdown pricing={pricing({})} dayOnly />);
    expect(screen.queryByTestId("plan-price-table")).not.toBeInTheDocument();
  });

  it("price table refusals keep the backend message", () => {
    const error = {
      isAxiosError: true,
      response: {
        status: 400,
        data: {
          code: "PRICING_VERSION_INCOMPLETE",
          message: "Bảng giá chưa có giá V cho phiên bản phim 2D ở khung giờ này."
        }
      }
    };

    expect(getPlanPricingErrorMessage(error)).toBe(
      "Bảng giá chưa có giá V cho phiên bản phim 2D ở khung giờ này. Chưa thể lưu ca chiếu."
    );
  });
});

describe("Cấu hình phụ thu vé: start date = the new table's date", { timeout: 30000 }, () => {
  const API = "http://ticket-surcharge-date.test";
  const SEED: TicketSurchargeConfig = {
    isEnabled: false,
    normalSeatSurcharge: 0,
    vipSeatSurcharge: 5000,
    coupleSeatSurcharge: 20000,
    normal3DSurcharge: 15000,
    holiday3DSurcharge: 25000,
    longFilmMinDuration: 150,
    longFilmSurcharge: 10000,
    effectiveFrom: null,
    version: 4,
    updatedUser: "admin",
    updatedOnUtc: "2026-12-15T03:00:00.000Z"
  };

  const setup = async () => {
    await initApi(API);
    const state = { config: { ...SEED }, putBodies: [] as UpdateTicketSurchargeConfigDto[] };
    server.use(
      http.get(`${API}/api/pos/ticket-surcharge/config`, () => HttpResponse.json(state.config)),
      http.put(`${API}/api/pos/ticket-surcharge/config`, async ({ request }) => {
        const body = (await request.json()) as UpdateTicketSurchargeConfigDto;
        state.putBodies.push(body);
        state.config = { ...state.config, ...body, version: body.version + 1 };
        return HttpResponse.json(state.config);
      }),
      http.get(`${API}/api/pos/pricing-versions`, () => HttpResponse.json(LIST))
    );
    render(
      <U22TestProviders>
        <TicketSurchargeTab canUpdate />
      </U22TestProviders>
    );
    return state;
  };

  beforeEach(() => queryClient.clear());

  it("switching ON requires the date; the new table's date is offered and saved; another date is refused", async () => {
    const state = await setup();

    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
    expect(await screen.findByTestId("surcharge-effectiveFrom-error")).toHaveTextContent(
      "Chọn ngày bắt đầu áp dụng"
    );
    expect(screen.getByRole("button", { name: /Lưu cấu hình/ })).toBeDisabled();
    expect(screen.getByTestId("surcharge-version-hint")).toHaveTextContent(
      "Bảng giá mới áp dụng từ 01/01/2027"
    );
    expect(screen.getByTestId("surcharge-version-hint")).not.toHaveTextContent(
      "Tên phiên bản bất kỳ"
    );

    fireEvent.click(screen.getByRole("button", { name: "Dùng ngày 01/01/2027" }));
    expect(await screen.findByTestId("surcharge-effective-message")).toHaveTextContent(
      effectiveFromMessage("2027-01-01")
    );
    expect(screen.queryByTestId("surcharge-version-hint")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: /Lưu cấu hình/ }));
    const dialog = await screen.findByRole("dialog", { name: "Lưu cấu hình phụ thu vé?" });
    expect(within(dialog).getByTestId("surcharge-change-list")).toHaveTextContent(
      "Ngày bắt đầu áp dụng: Chưa đặt → 01/01/2027"
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));
    await waitFor(() => expect(state.putBodies).toHaveLength(1));
    expect(state.putBodies[0]).toMatchObject({
      isEnabled: true,
      effectiveFrom: "2027-01-01",
      version: 4
    });
  });

  it("a saved date different from the new table's date is shown as an error and blocks saving", async () => {
    await initApi(API);
    server.use(
      http.get(`${API}/api/pos/ticket-surcharge/config`, () =>
        HttpResponse.json({ ...SEED, isEnabled: true, effectiveFrom: "2027-01-05" })
      ),
      http.get(`${API}/api/pos/pricing-versions`, () => HttpResponse.json(LIST))
    );
    render(
      <U22TestProviders>
        <TicketSurchargeTab canUpdate />
      </U22TestProviders>
    );

    expect(await screen.findByTestId("surcharge-effectiveFrom-error")).toHaveTextContent(
      "Phải trùng ngày áp dụng bảng giá mới (01/01/2027)"
    );
    fireEvent.change(screen.getByRole("spinbutton", { name: /Phụ thu ghế VIP/ }), {
      target: { value: "6000" }
    });
    expect(screen.getByRole("button", { name: /Lưu cấu hình/ })).toBeDisabled();
  });
});

describe("Danh sách giá vé: new table by default, old table on demand", { timeout: 30000 }, () => {
  const DAYPARTS = [
    {
      id: 1,
      dateTypeId: 1,
      name: "Trước 12h",
      fromTime: "08:00:00",
      toTime: "11:59:00",
      deleted: false
    }
  ];
  const SEAT_TYPES = [
    { id: 1, name: "Ghế thường", positionCode: "T", isSeat: true, deleted: false }
  ];
  const CELL = "2D · Ngày thường · Trước 12h · Ghế thường";
  const paged = <T,>(items: T[]) =>
    HttpResponse.json({
      data: items,
      total: items.length,
      current: 1,
      pageSize: 100,
      pageCount: 1
    });

  const renderPage = async (list: PricingVersionList | null) => {
    usePermissionStore.setState({
      assignments: [
        {
          permissionKey: "ticket_prices",
          actions: { access: true, list: true, create: true, update: true, delete: true }
        }
      ]
    });
    await initApi(U22_TEST_API);
    const state = {
      versionPriceGets: 0,
      basePriceGets: 0,
      versionPuts: [] as string[],
      basePuts: [] as string[],
      versionDeletes: [] as string[],
      baseDeletes: [] as string[]
    };
    server.use(
      http.get(`${U22_TEST_API}/api/pos/pricing-versions`, () =>
        list ? HttpResponse.json(list) : new HttpResponse(null, { status: 404 })
      ),
      http.get(`${U22_TEST_API}/api/pos/pricing-versions/:id/prices`, () => {
        state.versionPriceGets += 1;
        return HttpResponse.json([
          {
            id: 501,
            pricingVersionId: 7,
            versionCode: "2D",
            daypartId: 1,
            positionId: 1,
            price: 80000,
            pricingDate: null
          }
        ]);
      }),
      http.put(`${U22_TEST_API}/api/pos/pricing-versions/:id/prices/:priceId`, ({ params }) => {
        state.versionPuts.push(`${params.id}/${params.priceId}`);
        return HttpResponse.json({});
      }),
      http.delete(`${U22_TEST_API}/api/pos/pricing-versions/:id/prices/:priceId`, ({ params }) => {
        state.versionDeletes.push(`${params.id}/${params.priceId}`);
        return new HttpResponse(null, { status: 204 });
      }),
      http.get(`${U22_TEST_API}/api/pos/pricing`, () => {
        state.basePriceGets += 1;
        return paged([
          {
            id: 11,
            versionCode: "2D",
            daypartId: 1,
            positionId: 1,
            price: 75000,
            pricingDate: null,
            daypart: DAYPARTS[0],
            position: SEAT_TYPES[0]
          }
        ]);
      }),
      http.put(`${U22_TEST_API}/api/pos/pricing/:id`, ({ params }) => {
        state.basePuts.push(String(params.id));
        return HttpResponse.json({});
      }),
      http.delete(`${U22_TEST_API}/api/pos/pricing/:id`, ({ params }) => {
        state.baseDeletes.push(String(params.id));
        return HttpResponse.json({});
      }),
      // Dòng giá đã gồm phụ thu có test riêng (surchargedPrice.test.tsx).
      http.get(`${U22_TEST_API}/api/pos/ticket-surcharge/config`, () =>
        HttpResponse.json({ code: "TICKET_SURCHARGE_CONFIG_UNAVAILABLE" }, { status: 503 })
      ),
      http.get(`${U22_TEST_API}/api/pos/day-part`, () => paged(DAYPARTS)),
      http.get(`${U22_TEST_API}/api/pos/position`, () => paged(SEAT_TYPES))
    );
    const view = render(
      <U22TestProviders>
        <TicketPricesPage />
      </U22TestProviders>
    );
    return { state, view };
  };

  const cell = () => screen.findByRole("button", { name: `Sửa giá ${CELL}` });

  beforeEach(() => queryClient.clear());

  it("opens on the new table (its prices, no title, no filters) without any version management", async () => {
    const { state } = await renderPage(LIST);

    expect(await cell()).toHaveTextContent("80.000");
    expect(state.basePriceGets).toBe(0);
    expect(screen.getByTestId("price-table-toggle")).toHaveTextContent("Hiển thị giá cũ");
    expect(screen.queryByTestId("price-table-legacy-tag")).not.toBeInTheDocument();
    expect(screen.queryByText(/Bảng giá vé|Áp dụng từ/)).not.toBeInTheDocument();
    expect(
      screen.queryByRole("combobox", { name: /Lọc phiên bản phim|Lọc loại ngày|Lọc loại ghế/ })
    ).not.toBeInTheDocument();
    expect(screen.queryByRole("combobox", { name: "Chọn bảng giá" })).not.toBeInTheDocument();
    expect(screen.queryByText("Tạo bảng giá mới")).not.toBeInTheDocument();
    expect(screen.queryByText("Sửa thông tin")).not.toBeInTheDocument();
    expect(screen.queryByText(/Đã dùng cho/)).not.toBeInTheDocument();
    expect(screen.queryByText(/LEGACY|CONFIG|Tên phiên bản bất kỳ/)).not.toBeInTheDocument();
  });

  it("Hiển thị giá cũ / Quay lại giá mới switch the shown table and its prices, never mixing them", async () => {
    await renderPage(LIST);
    expect(await cell()).toHaveTextContent("80.000");

    fireEvent.click(screen.getByTestId("price-table-toggle"));
    expect(await screen.findByTestId("price-table-legacy-tag")).toHaveTextContent("Bảng giá cũ");
    expect(screen.getByTestId("price-table-range")).toHaveTextContent("Áp dụng đến hết 31/12/2026");
    expect(screen.getByTestId("price-table-toggle")).toHaveTextContent("Quay lại giá mới");
    await waitFor(async () => expect(await cell()).toHaveTextContent("75.000"));
    expect(screen.queryByText("80.000")).not.toBeInTheDocument();

    fireEvent.click(screen.getByTestId("price-table-toggle"));
    await waitFor(() =>
      expect(screen.queryByTestId("price-table-legacy-tag")).not.toBeInTheDocument()
    );
    await waitFor(async () => expect(await cell()).toHaveTextContent("80.000"));
    expect(screen.queryByText("75.000")).not.toBeInTheDocument();
  });

  it("edits and deletes go to the table shown when the dialog was opened", async () => {
    const { state } = await renderPage(LIST);

    fireEvent.click(await cell());
    let dialog = await screen.findByRole("dialog");
    expect(dialog).toHaveTextContent("Cập nhật giá vé · Bảng giá mới");
    fireEvent.change(within(dialog).getByPlaceholderText("Nhập giá vé"), {
      target: { value: "81000" }
    });
    fireEvent.click(within(dialog).getByRole("button", { name: /OK|Đồng ý/ }));
    await waitFor(() => expect(state.versionPuts).toEqual(["7/501"]));
    await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());

    fireEvent.click(await screen.findByTestId("price-table-toggle"));
    await waitFor(async () => expect(await cell()).toHaveTextContent("75.000"));
    fireEvent.click(await screen.findByRole("button", { name: `Thao tác giá ${CELL}` }));
    fireEvent.click(await screen.findByText("Xóa"));
    dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: /OK|Đồng ý/ }));
    await waitFor(() => expect(state.baseDeletes).toEqual(["11"]));
    expect(state.versionDeletes).toEqual([]);
    expect(state.basePuts).toEqual([]);
  });

  it("reopening the page shows the new table again", async () => {
    const { view } = await renderPage(LIST);
    fireEvent.click(await screen.findByTestId("price-table-toggle"));
    expect(await screen.findByTestId("price-table-legacy-tag")).toBeInTheDocument();
    view.unmount();

    render(
      <U22TestProviders>
        <TicketPricesPage />
      </U22TestProviders>
    );
    expect(await screen.findByTestId("price-table-toggle")).toHaveTextContent("Hiển thị giá cũ");
    expect(screen.queryByTestId("price-table-legacy-tag")).not.toBeInTheDocument();
  });

  it("no new table yet: explains it, shows no prices under its name, the old table stays reachable", async () => {
    const { state } = await renderPage({ ...LIST, versions: [version({ effectiveTo: null })] });

    expect(await screen.findByTestId("price-table-empty")).toHaveTextContent(
      "Chưa có bảng giá mới"
    );
    expect(screen.queryByRole("button", { name: `Sửa giá ${CELL}` })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /Thêm giá vé/ })).not.toBeInTheDocument();
    expect(state.basePriceGets).toBe(0);

    fireEvent.click(screen.getByTestId("price-table-toggle"));
    expect(screen.getByTestId("price-table-range")).toHaveTextContent(
      "Đang áp dụng (chưa có bảng giá mới)"
    );
    expect(await cell()).toHaveTextContent("75.000");
  });

  it("abnormal data (two new tables): an error, no prices, nothing editable", async () => {
    const { state } = await renderPage({
      ...LIST,
      versions: [BASE, NEW_TABLE, { ...NEW_TABLE, id: 8, effectiveFrom: "2027-06-01" }]
    });

    expect(await screen.findByTestId("price-table-notice-problem")).toHaveTextContent(
      "có 2 bảng giá mới"
    );
    expect(screen.queryByRole("button", { name: `Sửa giá ${CELL}` })).not.toBeInTheDocument();
    expect(state.versionPriceGets).toBe(0);
  });

  it("backend without price table versions (404): the page stays as before (original table, no bar)", async () => {
    await renderPage(null);

    expect(await cell()).toHaveTextContent("75.000");
    expect(screen.queryByTestId("price-table-switch")).not.toBeInTheDocument();
    expect(screen.queryByText(/Không tải được thông tin bảng giá/)).not.toBeInTheDocument();
  });
});
