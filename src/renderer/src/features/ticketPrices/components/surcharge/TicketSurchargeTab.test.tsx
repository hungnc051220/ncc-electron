import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { TicketSurchargeConfig, UpdateTicketSurchargeConfigDto } from "@shared/types";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import type { MutableRefObject } from "react";
import { beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import {
  allowDataRouterNavigationInJsdom,
  type TicketPricesTestRouter,
  U22TestProviders
} from "../../u22Price.testUtils";
import TicketSurchargeTab, {
  DISABLE_SURCHARGE_WARNING,
  ENABLE_SURCHARGE_WARNING,
  LEAVE_CONFIRM_CONTENT,
  LEAVE_CONFIRM_TITLE,
  type SurchargeLeaveGuard,
  UNSAVED_CHANGES_WARNING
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

/** Tab trong data router có thêm màn hình "/films" và guard của trang cha (đổi tab / Làm mới). */
const renderGuardedTab = () => {
  const guardRef: MutableRefObject<SurchargeLeaveGuard | null> = { current: null };
  let router: TicketPricesTestRouter | undefined;
  render(
    <U22TestProviders
      otherRoutes={[{ path: "/films", element: <div>Màn hình phim</div> }]}
      onRouterReady={(created) => {
        router = created;
      }}
    >
      <TicketSurchargeTab canUpdate leaveGuardRef={guardRef} />
    </U22TestProviders>
  );
  return { guardRef, router: () => router! };
};

const input = (label: string) => screen.getByLabelText(label) as HTMLInputElement;
const saveButton = () => screen.getByRole("button", { name: /Lưu cấu hình/ });
const resetButton = () => screen.getByRole("button", { name: /Khôi phục dữ liệu đã lưu/ });
const confirmDialog = async (title: string) => {
  const dialog = await screen.findByRole("dialog", { name: title });
  return dialog as HTMLElement;
};

describe("TicketSurchargeTab", { timeout: 30000 }, () => {
  beforeAll(() => allowDataRouterNavigationInJsdom());
  beforeEach(() => queryClient.clear());

  it("shows the three groups with the saved values, the switch state and the last update; nothing to save yet", async () => {
    await setupServer();
    renderTab();

    expect(await screen.findByTestId("ticket-surcharge-tab")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu loại ghế")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu phiên bản phim")).toBeInTheDocument();
    expect(screen.getByText("Phụ thu phim dài")).toBeInTheDocument();
    expect(screen.getByText("Tự động cộng phụ thu khi tạo suất chiếu")).toBeInTheDocument();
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
    expect(resetButton()).toBeDisabled();
  });

  it("long film group has only the duration (phút) and the amount (đ/vé); no U22 switch anywhere", async () => {
    await setupServer();
    renderTab();

    await screen.findByTestId("ticket-surcharge-tab");
    const longFilmCard = screen.getByText("Phụ thu phim dài").closest(".ant-card") as HTMLElement;
    const longFilmInputs = within(longFilmCard).getAllByRole("spinbutton");
    expect(longFilmInputs).toHaveLength(2);
    expect(longFilmInputs.map((element) => element.getAttribute("aria-label"))).toEqual([
      "Phim dài từ",
      "Phụ thu phim dài"
    ]);
    expect(within(longFilmCard).getByText("phút")).toBeInTheDocument();
    expect(within(longFilmCard).getByText("đ/vé")).toBeInTheDocument();
    expect(within(longFilmCard).queryByRole("switch")).not.toBeInTheDocument();
    expect(screen.getAllByRole("switch")).toHaveLength(1);
    expect(screen.queryByText(/U22/)).not.toBeInTheDocument();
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

  it("no card title repeating the tab; actions primary Lưu + default Khôi phục with icons; footer keeps the last update only", async () => {
    await setupServer();
    const slot = document.createElement("span");
    document.body.appendChild(slot);
    render(
      <U22TestProviders>
        <TicketSurchargeTab canUpdate actionsContainer={slot} />
      </U22TestProviders>
    );

    const actions = await screen.findByTestId("surcharge-actions");
    expect(slot).toContainElement(actions);
    const mainCard = screen.getByTestId("surcharge-main-card");
    expect(mainCard.querySelector(".ant-card-head")).toBeNull();
    expect(mainCard).not.toContainElement(actions);
    expect(within(mainCard).queryByText("Cấu hình phụ thu vé")).not.toBeInTheDocument();
    expect(within(mainCard).getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt");
    expect(saveButton()).toHaveClass("ant-btn-primary");
    expect(resetButton()).not.toHaveClass("ant-btn-primary");
    expect(saveButton().querySelector(".anticon-save")).not.toBeNull();
    expect(resetButton().querySelector(".anticon-undo")).not.toBeNull();
    expect(screen.getAllByRole("button", { name: /Lưu cấu hình/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /Khôi phục dữ liệu đã lưu/ })).toHaveLength(1);
    const footer = screen.getByTestId("surcharge-last-update").parentElement as HTMLElement;
    expect(within(footer).queryByRole("button")).not.toBeInTheDocument();
    // Bottom right, no top border.
    expect(footer).toHaveClass("justify-end");
    expect(footer).not.toHaveClass("border-t");
  });

  it("switch on: draft only (no API call), badge keeps the saved state, unsaved warning + enabled buttons, then saves isEnabled", async () => {
    const state = await setupServer();
    renderTab();

    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));

    expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt");
    expect(screen.getByTestId("surcharge-unsaved-warning")).toHaveTextContent(
      UNSAVED_CHANGES_WARNING
    );
    expect(screen.getByTestId("surcharge-enable-warning")).toHaveTextContent(
      ENABLE_SURCHARGE_WARNING
    );
    expect(saveButton()).toBeEnabled();
    expect(resetButton()).toBeEnabled();
    expect(state.putBodies).toHaveLength(0);

    fireEvent.click(saveButton());
    const saveDialog = await confirmDialog("Lưu cấu hình phụ thu vé?");
    expect(within(saveDialog).getByText(ENABLE_SURCHARGE_WARNING)).toBeInTheDocument();
    // The confirm title already carries the warning icon: the inner alert has none.
    expect(
      within(saveDialog).getByTestId("surcharge-save-switch-warning").querySelector(".anticon")
    ).toBeNull();
    fireEvent.click(within(saveDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(state.putBodies[0]).toMatchObject({ isEnabled: true, version: 1 }));
    await waitFor(() =>
      expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang bật")
    );
    expect(screen.queryByTestId("surcharge-unsaved-warning")).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
  });

  it("switch off: badge stays Đang bật until saved; the save dialog repeats the base-price warning", async () => {
    const state = await setupServer({ config: { ...SEED, isEnabled: true, version: 3 } });
    renderTab();

    expect(await screen.findByTestId("surcharge-saved-state")).toHaveTextContent("Đang bật");
    fireEvent.click(screen.getByTestId("surcharge-enabled-switch"));
    expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang bật");
    expect(screen.getByTestId("surcharge-disable-warning")).toHaveTextContent(
      DISABLE_SURCHARGE_WARNING
    );
    fireEvent.click(saveButton());
    const saveDialog = await confirmDialog("Lưu cấu hình phụ thu vé?");
    expect(within(saveDialog).getByText(DISABLE_SURCHARGE_WARNING)).toBeInTheDocument();
    fireEvent.click(within(saveDialog).getByRole("button", { name: "Lưu" }));

    await waitFor(() => expect(state.putBodies[0]).toMatchObject({ isEnabled: false, version: 3 }));
    await waitFor(() =>
      expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt")
    );
    expect(screen.queryByTestId("surcharge-disable-warning")).not.toBeInTheDocument();
  });

  it("switching back to the saved value is not a change (no warning, buttons disabled)", async () => {
    await setupServer();
    renderTab();

    const toggle = await screen.findByTestId("surcharge-enabled-switch");
    fireEvent.click(toggle);
    expect(screen.getByTestId("surcharge-unsaved-warning")).toBeInTheDocument();
    fireEvent.click(toggle);

    await waitFor(() => expect(screen.queryByText("Chưa lưu")).not.toBeInTheDocument());
    expect(screen.queryByTestId("surcharge-unsaved-warning")).not.toBeInTheDocument();
    expect(saveButton()).toBeDisabled();
    expect(resetButton()).toBeDisabled();
  });

  it("any field change marks the form dirty with the warning under the switch", async () => {
    await setupServer();
    renderTab();

    fireEvent.change(await screen.findByLabelText("Phụ thu phim dài"), {
      target: { value: "15000" }
    });

    expect(await screen.findByTestId("surcharge-unsaved-warning")).toHaveTextContent(
      UNSAVED_CHANGES_WARNING
    );
    expect(saveButton()).toBeEnabled();
    expect(resetButton()).toBeEnabled();
  });

  it("a failed save keeps the draft, the badge and the unsaved warning", async () => {
    const state = await setupServer({
      putError: { status: 500, body: { statusCode: 500, message: "boom" } }
    });
    renderTab();

    fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
    fireEvent.click(saveButton());
    fireEvent.click(
      within(await confirmDialog("Lưu cấu hình phụ thu vé?")).getByRole("button", { name: "Lưu" })
    );

    await waitFor(() => expect(state.putBodies).toHaveLength(1));
    await waitFor(() => expect(saveButton()).not.toHaveClass("ant-btn-loading"));
    expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute("aria-checked", "true");
    expect(screen.getByTestId("surcharge-saved-state")).toHaveTextContent("Đang tắt");
    expect(screen.getByTestId("surcharge-unsaved-warning")).toBeInTheDocument();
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
    fireEvent.click(resetButton());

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

  describe("leaving with unsaved changes", () => {
    const leaveDialog = () => confirmDialog(LEAVE_CONFIRM_TITLE);

    it("parent guard (tab change / Làm mới) runs at once when nothing changed", async () => {
      await setupServer();
      const { guardRef } = renderGuardedTab();
      await screen.findByTestId("surcharge-enabled-switch");
      const proceed = vi.fn();

      guardRef.current!(proceed);

      expect(proceed).toHaveBeenCalledTimes(1);
      expect(screen.queryByRole("dialog")).not.toBeInTheDocument();
    });

    it("parent guard: Tiếp tục chỉnh sửa keeps the draft; Không lưu discards it and proceeds (no API call)", async () => {
      const state = await setupServer();
      const { guardRef } = renderGuardedTab();
      fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
      const proceed = vi.fn();

      guardRef.current!(proceed);
      const dialog = await leaveDialog();
      expect(within(dialog).getByText(LEAVE_CONFIRM_CONTENT)).toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole("button", { name: "Tiếp tục chỉnh sửa" }));
      await waitFor(() => expect(screen.queryByRole("dialog")).not.toBeInTheDocument());
      expect(proceed).not.toHaveBeenCalled();
      expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute(
        "aria-checked",
        "true"
      );

      guardRef.current!(proceed);
      fireEvent.click(within(await leaveDialog()).getByRole("button", { name: "Không lưu" }));
      await waitFor(() => expect(proceed).toHaveBeenCalledTimes(1));
      await waitFor(() =>
        expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute(
          "aria-checked",
          "false"
        )
      );
      expect(state.putBodies).toHaveLength(0);
    });

    it("parent guard: Lưu và tiếp tục saves (with the version) and only then proceeds", async () => {
      const state = await setupServer();
      const { guardRef } = renderGuardedTab();
      fireEvent.change(await screen.findByLabelText("Phụ thu ghế VIP"), {
        target: { value: "10000" }
      });
      const proceed = vi.fn();

      guardRef.current!(proceed);
      fireEvent.click(within(await leaveDialog()).getByRole("button", { name: /Lưu và tiếp tục/ }));

      await waitFor(() => expect(proceed).toHaveBeenCalledTimes(1));
      expect(state.putBodies[0]).toMatchObject({ vipSeatSurcharge: 10000, version: 1 });
    });

    it("parent guard: Lưu và tiếp tục that fails keeps the form and does not proceed", async () => {
      const state = await setupServer({
        putError: { status: 500, body: { statusCode: 500, message: "boom" } }
      });
      const { guardRef } = renderGuardedTab();
      fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));
      const proceed = vi.fn();

      guardRef.current!(proceed);
      fireEvent.click(within(await leaveDialog()).getByRole("button", { name: /Lưu và tiếp tục/ }));

      await waitFor(() => expect(state.putBodies).toHaveLength(1));
      await waitFor(() =>
        expect(screen.queryByRole("dialog", { name: LEAVE_CONFIRM_TITLE })).not.toBeInTheDocument()
      );
      expect(proceed).not.toHaveBeenCalled();
      expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute(
        "aria-checked",
        "true"
      );
      expect(screen.getByTestId("surcharge-unsaved-warning")).toBeInTheDocument();
    });

    it("menu / route navigation is blocked: stay, then Không lưu leaves", async () => {
      await setupServer();
      const { router } = renderGuardedTab();
      fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));

      void router().navigate("/films");
      fireEvent.click(
        within(await leaveDialog()).getByRole("button", { name: "Tiếp tục chỉnh sửa" })
      );
      await waitFor(() => expect(router().state.location.pathname).toBe("/ticket-prices"));
      expect(screen.getByTestId("surcharge-enabled-switch")).toHaveAttribute(
        "aria-checked",
        "true"
      );

      void router().navigate("/films");
      fireEvent.click(within(await leaveDialog()).getByRole("button", { name: "Không lưu" }));
      expect(await screen.findByText("Màn hình phim")).toBeInTheDocument();
    });

    it("route navigation: Lưu và tiếp tục saves then leaves; nothing is blocked once saved", async () => {
      const state = await setupServer();
      const { router } = renderGuardedTab();
      fireEvent.click(await screen.findByTestId("surcharge-enabled-switch"));

      void router().navigate("/films");
      fireEvent.click(within(await leaveDialog()).getByRole("button", { name: /Lưu và tiếp tục/ }));

      expect(await screen.findByText("Màn hình phim")).toBeInTheDocument();
      expect(state.putBodies[0]).toMatchObject({ isEnabled: true, version: 1 });
    });
  });
});
