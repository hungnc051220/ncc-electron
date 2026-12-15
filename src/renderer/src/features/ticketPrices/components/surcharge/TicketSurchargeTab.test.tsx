import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { TicketSurchargeConfig, UpdateTicketSurchargeConfigDto } from "@shared/types";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { beforeEach, describe, expect, it } from "vitest";
import { U22TestProviders } from "../../u22Price.testUtils";
import TicketSurchargeTab, {
  DISABLE_SURCHARGE_WARNING,
  ENABLE_SURCHARGE_WARNING
} from "./TicketSurchargeTab";

const API = "http://ticket-surcharge.test";
const CONFIG_URL = `${API}/api/pos/ticket-surcharge/config`;

const SEED: TicketSurchargeConfig = {
  isEnabled: false,
  normalSeatSurcharge: 0,
  vipSeatSurcharge: 5000,
  coupleSeatSurcharge: 20000,
  normal3DSurcharge: 15000,
  holiday3DSurcharge: 25000,
  longFilmMinDuration: 150,
  longFilmSurcharge: 10000,
  version: 1,
  updatedUser: "migration",
  updatedOnUtc: "2026-12-14T03:00:00.000Z"
};

type Reply = { status: number; body: Record<string, unknown> };

const setupServer = async (
  options: { config?: TicketSurchargeConfig; getError?: Reply; putError?: Reply } = {}
) => {
  await initApi(API);
  const state = {
    config: { ...(options.config ?? SEED) },
    getCount: 0,
    putBodies: [] as UpdateTicketSurchargeConfigDto[]
  };
  let pendingPutError = options.putError;
  server.use(
    http.get(CONFIG_URL, () => {
      state.getCount += 1;
      if (options.getError)
        return HttpResponse.json(options.getError.body, { status: options.getError.status });
      return HttpResponse.json(state.config);
    }),
    http.put(CONFIG_URL, async ({ request }) => {
      const body = (await request.json()) as UpdateTicketSurchargeConfigDto;
      state.putBodies.push(body);
      if (pendingPutError) {
        const reply = pendingPutError;
        pendingPutError = undefined;
        return HttpResponse.json(reply.body, { status: reply.status });
      }
      const { version, ...values } = body;
      state.config = {
        ...state.config,
        ...values,
        version: version + 1,
        updatedUser: "admin",
        updatedOnUtc: "2026-12-14T04:00:00.000Z"
      };
      return HttpResponse.json(state.config);
    })
  );
  return state;
};

const renderTab = (canUpdate = true) =>
  render(
    <U22TestProviders>
      <TicketSurchargeTab canUpdate={canUpdate} />
    </U22TestProviders>
  );

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: /Lưu cấu hình/ });
const confirmDialog = async (title: string) => {
  const dialog = await screen.findByRole("dialog", { name: title });
  return dialog as HTMLElement;
};

describe("TicketSurchargeTab", { timeout: 30000 }, () => {
  beforeEach(() => queryClient.clear());

  it("shows the three groups with the saved values, the switch state and the last update; nothing to save yet", async () => {
    await setupServer();
    renderTab();

    expect(await screen.findByTestId("ticket-surcharge-tab")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu loại ghế")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu phiên bản phim")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu phim dài")).toBeInTheDocument();
    expect(screen.getByText("Tự động cộng phụ thu khi tạo suất chiếu.")).toBeInTheDocument();
    expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt");
    expect(input("Phụ thu ghế VIP").value).toBe("5.000");
    expect(input("Phụ thu ghế đôi (cặp 2 vé)").value).toBe("20.000");
    expect(screen.getByText("Một cặp gồm 2 vé (10.000đ/vé)")).toBeInTheDocument();
    expect(input("Phụ thu 3D ngày thường").value).toBe("15.000");
    expect(input("Phụ thu 3D cuối tuần/ngày lễ").value).toBe("25.000");
    expect(input("2D ngày thường")).toBeDisabled();
    expect(input("Phim dài từ").value).toBe("150");
    expect(
      screen.getByText("Loại ngày được xác định tự động theo Lịch áp giá.", { exact: false })
    ).toBeInTheDocument();
    expect(screen.queryByText(/Thứ 2|Thứ 6/)).not.toBeInTheDocument();
    expect(screen.getByTestId("surcharge-last-update")).toHaveTextContent(
      "Cập nhật lần cuối: migration"
    );
    expect(saveButton()).toBeDisabled();
    expect(screen.getByRole("button", { name: "Khôi phục dữ liệu đã lưu" })).toBeDisabled();
  });

  it("saves only on Lưu cấu hình, after confirmation, with the version read (dirty → saved)", async () => {
    const state = await setupServer();
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phụ thu ghế VIP"), {
      target: { value: "10000" }
    });
    expect(await screen.findByText("Chưa lưu")).toBeInTheDocument();
    expect(state.putBodies).toHaveLength(0);
    fireEvent.click(saveButton());
    const dialog = await confirmDialog("Lưu cấu hình phụ thu vé?");
    expect(within(dialog).getByTestId("surcharge-change-list")).toHaveTextContent(
      "Phụ thu ghế VIP: 5.000đ → 10.000đ"
    );
    fireEvent.click(within(dialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(state.putBodies).toHaveLength(1));
    expect(state.putBodies[0]).toEqual({
      ...SEED,
      vipSeatSurcharge: 10000,
      version: 1,
      updatedUser: undefined,
      updatedOnUtc: undefined
    });
    await waitFor(() => expect(screen.queryByText("Chưa lưu")).not.toBeInTheDocument());
    expect(screen.getByTestId("surcharge-last-update")).toHaveTextContent("admin");
  });

  it("turning the switch on asks for confirmation with the base price warning, then saves isEnabled", async () => {
    const state = await setupServer();
    renderTab();

    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
    const dialog = await confirmDialog("Bật tự động cộng phụ thu?");
    expect(within(dialog).getByText(ENABLE_SURCHARGE_WARNING)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Bật" }));
    expect(await screen.findByTestId("surcharge-enable-warning")).toHaveTextContent(
      ENABLE_SURCHARGE_WARNING
    );
    fireEvent.click(saveButton());
    const saveDialog = await confirmDialog("Lưu cấu hình phụ thu vé?");
    fireEvent.click(within(saveDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(state.putBodies[0]).toMatchObject({ isEnabled: true, version: 1 }));
    await waitFor(() =>
      expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang bật")
    );
  });

  it("turning the switch off warns about a base-price table (missing surcharges), then saves isEnabled = false", async () => {
    const state = await setupServer({ config: { ...SEED, isEnabled: true, version: 3 } });
    renderTab();

    expect(await screen.findByTestId("surcharge-saved-state")).toHaveTextContent("Đang bật");
    expect(screen.queryByTestId("surcharge-disable-warning")).not.toBeInTheDocument();
    fireEvent.click(screen.getByTestId("surcharge-enabled-switch"));
    const dialog = await confirmDialog("Tắt tự động cộng phụ thu?");
    expect(within(dialog).getByText(DISABLE_SURCHARGE_WARNING)).toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole("button", { name: "Tắt" }));
    expect(await screen.findByTestId("surcharge-disable-warning")).toHaveTextContent(
      DISABLE_SURCHARGE_WARNING
    );
    expect(screen.queryByTestId("surcharge-enable-warning")).not.toBeInTheDocument();
    fireEvent.click(saveButton());
    const saveDialog = await confirmDialog("Lưu cấu hình phụ thu vé?");
    fireEvent.click(within(saveDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(state.putBodies[0]).toMatchObject({ isEnabled: false, version: 3 }));
    await waitFor(() =>
      expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt")
    );
    expect(screen.queryByTestId("surcharge-disable-warning")).not.toBeInTheDocument();
  });

  it("cancelling the switch confirmation changes nothing", async () => {
    await setupServer();
    renderTab();

    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
    const dialog = await confirmDialog("Bật tự động cộng phụ thu?");
    fireEvent.click(within(dialog).getByRole("button", { name: "Hủy" }));

    await waitFor(() => expect(screen.queryByText("Chưa lưu")).not.toBeInTheDocument());
    expect(saveButton()).toBeDisabled();
  });

  it("refuses an odd couple pair amount and an empty amount (save disabled, message under the field)", async () => {
    await setupServer();
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phụ thu ghế đôi (cặp 2 vé)"), {
      target: { value: "15001" }
    });
    expect(await screen.findByTestId("surcharge-coupleSeatSurcharge-error")).toHaveTextContent(
      "chia đều được cho 2 vé"
    );
    expect(saveButton()).toBeDisabled();
    fireEvent.change(input("Phụ thu ghế đôi (cặp 2 vé)"), { target: { value: "" } });
    expect(await screen.findByTestId("surcharge-coupleSeatSurcharge-error")).toHaveTextContent(
      "Nhập mức phụ thu"
    );
  });

  it("accepts 0 for an amount", async () => {
    const state = await setupServer();
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phụ thu 3D ngày thường"), {
      target: { value: "0" }
    });
    fireEvent.click(saveButton());
    fireEvent.click(
      within(await confirmDialog("Lưu cấu hình phụ thu vé?")).getByRole("button", { name: "Lưu" })
    );

    await waitFor(() => expect(state.putBodies[0]).toMatchObject({ normal3DSurcharge: 0 }));
  });

  it("Khôi phục dữ liệu đã lưu restores the saved values", async () => {
    await setupServer();
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phim dài từ"), { target: { value: "160" } });
    expect(await screen.findByText("Chưa lưu")).toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Khôi phục dữ liệu đã lưu" }));

    await waitFor(() => expect(input("Phim dài từ").value).toBe("150"));
    expect(screen.queryByText("Chưa lưu")).not.toBeInTheDocument();
  });

  it("409: someone else saved meanwhile → reloads the new configuration instead of overwriting it", async () => {
    const state = await setupServer({
      putError: {
        status: 409,
        body: { statusCode: 409, code: "TICKET_SURCHARGE_CONFIG_CHANGED", message: "changed" }
      }
    });
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phụ thu ghế VIP"), {
      target: { value: "8000" }
    });
    state.config = { ...state.config, vipSeatSurcharge: 7000, version: 5, updatedUser: "ketoan" };
    fireEvent.click(saveButton());
    fireEvent.click(
      within(await confirmDialog("Lưu cấu hình phụ thu vé?")).getByRole("button", { name: "Lưu" })
    );

    await waitFor(() => expect(input("Phụ thu ghế VIP").value).toBe("7.000"));
    expect(screen.getByTestId("surcharge-last-update")).toHaveTextContent("ketoan");
    expect(state.putBodies).toHaveLength(1);
  });

  it("read-only without ticket_prices.update", async () => {
    await setupServer();
    renderTab(false);

    expect(await screen.findByText("Bạn chỉ có quyền xem cấu hình này.")).toBeInTheDocument();
    expect(input("Phụ thu ghế VIP")).toBeDisabled();
    expect(screen.getByTestId("surcharge-enabled-switch")).toBeDisabled();
    expect(saveButton()).toBeDisabled();
  });

  it("503: explains the missing configuration and retries, never shows default amounts", async () => {
    const state = await setupServer({
      getError: {
        status: 503,
        body: { statusCode: 503, code: "TICKET_SURCHARGE_CONFIG_UNAVAILABLE", message: "x" }
      }
    });
    renderTab();

    expect(await screen.findByText("Không đọc được cấu hình phụ thu vé")).toBeInTheDocument();
    expect(screen.queryByLabelText("Phụ thu ghế VIP")).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole("button", { name: "Thử lại" }));
    await waitFor(() => expect(state.getCount).toBe(2));
  });
});
