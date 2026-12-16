import { queryClient } from "@renderer/lib/queryClient";
import { server } from "@renderer/test/msw/server";
import type { U22Request } from "@shared/types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import U22RequestsPage from "./U22RequestsPage";
import {
  ALL_GRANTS,
  BASE,
  clickButton,
  customerDetail,
  findModal,
  grant,
  page,
  recordRequests,
  renderCustomerRoutes,
  requestInfo,
  Route,
  slow,
  startCustomerApi,
  u22Request,
  type RecordedRequest
} from "./customerTestUtils";

vi.mock("@renderer/socket/socket", () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));

let requests: RecordedRequest[];
let waiting: U22Request[];

const renderPage = () =>
  renderCustomerRoutes(
    "/customers/u22-requests",
    <>
      <Route path="/customers/u22-requests" element={<U22RequestsPage />} />
      <Route path="/customers/:id" element={<div>Chi tiết khách hàng</div>} />
    </>
  );
const openReview = async (name = "Nguyễn Văn An") => {
  renderPage();
  fireEvent.click(await screen.findByLabelText(`Xử lý yêu cầu của ${name}`, undefined, slow));
  return findModal("Duyệt U22");
};

beforeEach(async () => {
  await startCustomerApi();
  requests = recordRequests();
  grant(ALL_GRANTS);
  waiting = [u22Request()];
  server.use(http.get(`${BASE}/u22-requests`, () => HttpResponse.json(page(waiting))));
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("U22RequestsPage", { timeout: 60_000 }, () => {
  it("shows what has to be compared with the papers, and what stands out", async () => {
    waiting = [
      u22Request(),
      u22Request({
        id: 102,
        fullName: "Lê Cường",
        tier: "VIP",
        birthDay: null,
        u22Request: requestInfo({
          age: null,
          submittedAt: null,
          notices: ["MISSING_BIRTHDAY", "SPENDING_TIER"]
        })
      })
    ];
    renderPage();

    expect(await screen.findByText("Nguyễn Văn An", undefined, slow)).toBeInTheDocument();
    const an = within(screen.getByText("Nguyễn Văn An").closest("tr")!);
    expect(an.getByText("15/06/2005")).toBeInTheDocument();
    expect(an.getByText("21 tuổi")).toBeInTheDocument();
    expect(an.getByText("079205001234")).toBeInTheDocument();
    expect(an.getByText("SV2024A15")).toBeInTheDocument();
    expect(an.getByText("09:00 16/12/2026")).toBeInTheDocument();
    const cuong = within(screen.getByText("Lê Cường").closest("tr")!);
    expect(cuong.getByText("Chưa có ngày sinh")).toBeInTheDocument();
    expect(cuong.getByText("Giữ hạng hiện tại")).toBeInTheDocument();
    expect(screen.getByText("Tổng 2 yêu cầu")).toBeInTheDocument();
  });

  it("approves only after staff confirm the papers, and the request leaves the list", async () => {
    server.use(
      http.post(`${BASE}/101/u22/approve`, () => {
        waiting = [];
        return HttpResponse.json(customerDetail({ tier: "U22" }));
      })
    );
    const modal = await openReview();
    expect(within(modal).getByRole("button", { name: "Duyệt U22" })).toBeDisabled();

    fireEvent.click(within(modal).getByRole("checkbox"));
    clickButton(modal, "Duyệt U22");

    expect(
      await screen.findByText("Đã duyệt U22 cho Nguyễn Văn An", undefined, slow)
    ).toBeInTheDocument();
    expect(
      await screen.findByText("Không có yêu cầu U22 nào đang chờ.", undefined, slow)
    ).toBeInTheDocument();
  });

  it("refuses only with a reason, typed or picked", async () => {
    server.use(
      http.post(`${BASE}/101/u22/reject`, () => {
        waiting = [];
        return HttpResponse.json(customerDetail());
      })
    );
    const modal = await openReview();
    clickButton(modal, "Từ chối");
    expect(within(modal).getByRole("button", { name: "Từ chối yêu cầu" })).toBeDisabled();

    fireEvent.click(within(modal).getByText("Giấy tờ đã hết hạn"));
    expect(within(modal).getByLabelText("Lý do từ chối")).toHaveValue("Giấy tờ đã hết hạn");
    fireEvent.change(within(modal).getByLabelText("Lý do từ chối"), {
      target: { value: " Ảnh thẻ không rõ " }
    });
    clickButton(modal, "Từ chối yêu cầu");

    expect(
      await screen.findByText("Đã từ chối yêu cầu U22 của Nguyễn Văn An", undefined, slow)
    ).toBeInTheDocument();
    expect(requests.find(({ method }) => method === "POST")?.body).toEqual({
      reason: "Ảnh thẻ không rõ"
    });
  });

  it("cannot approve a request that misses a condition, but can refuse it", async () => {
    waiting = [
      u22Request({ u22Request: requestInfo({ age: 22, notices: ["OVER_AGE", "SAME_ID_CARD"] }) })
    ];
    const modal = await openReview();

    expect(
      within(modal).getByText("Khách đã đủ 22 tuổi nên không duyệt được.")
    ).toBeInTheDocument();
    expect(within(modal).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(modal).getByRole("button", { name: "Duyệt U22" })).toBeDisabled();
    expect(within(modal).getByRole("button", { name: "Từ chối" })).toBeEnabled();
  });

  it("warns about a CCCD another customer has, without blocking the approval", async () => {
    waiting = [
      u22Request({
        u22Request: requestInfo({ notices: ["SAME_ID_CARD"], sameIdCardCustomerId: 55 })
      })
    ];
    const modal = await openReview();

    expect(
      within(modal).getByText("Số CCCD này có ở hồ sơ của khách hàng khác.")
    ).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole("checkbox"));
    expect(within(modal).getByRole("button", { name: "Duyệt U22" })).toBeEnabled();
  });

  it("blocks the approval when the CCCD already has a U22 card, and opens that customer", async () => {
    waiting = [
      u22Request({
        u22Request: requestInfo({ notices: ["ID_CARD_IN_USE"], sameIdCardCustomerId: 55 })
      })
    ];
    const modal = await openReview();

    expect(screen.getByText("CCCD đã có thẻ U22")).toBeInTheDocument();
    expect(within(modal).queryByRole("checkbox")).not.toBeInTheDocument();
    expect(within(modal).getByRole("button", { name: "Duyệt U22" })).toBeDisabled();
    clickButton(modal, "Mở hồ sơ");

    expect(await screen.findByText("Chi tiết khách hàng", undefined, slow)).toBeInTheDocument();
    expect(screen.getByTestId("location")).toHaveTextContent("/customers/55");
  });

  it("asks to compare again when the customer changed the profile meanwhile", async () => {
    server.use(
      http.post(`${BASE}/101/u22/approve`, () => {
        waiting = [u22Request({ idCard: "079205009999", revision: "rev-2" })];
        return HttpResponse.json(
          { code: "CUSTOMER_CHANGED", message: "Thông tin khách hàng vừa được thay đổi." },
          { status: 409 }
        );
      })
    );
    const modal = await openReview();
    fireEvent.click(within(modal).getByRole("checkbox"));
    clickButton(modal, "Duyệt U22");

    await within(modal).findByText("Thông tin khách hàng vừa được thay đổi.", undefined, slow);
    expect(await within(modal).findByText("079205009999", undefined, slow)).toBeInTheDocument();
    expect(within(modal).getByRole("checkbox")).not.toBeChecked();
  });

  it("drops the confirmation when the list refreshed itself to another version of the profile", async () => {
    const modal = await openReview();
    fireEvent.click(within(modal).getByRole("checkbox"));
    expect(within(modal).getByRole("checkbox")).toBeChecked();

    // Đúng việc lần tự làm mới mỗi phút sẽ làm
    waiting = [u22Request({ idCard: "079205009999", revision: "rev-2" })];
    await queryClient.invalidateQueries({ queryKey: ["customers"] });

    expect(await within(modal).findByText("079205009999", undefined, slow)).toBeInTheDocument();
    expect(within(modal).getByRole("checkbox")).not.toBeChecked();
    expect(within(modal).getByRole("button", { name: "Duyệt U22" })).toBeDisabled();
    expect(requests.some(({ method }) => method === "POST")).toBe(false);
  });

  it("closes with a notice when someone else already handled the request", async () => {
    server.use(
      http.post(`${BASE}/101/u22/approve`, () => {
        waiting = [];
        return HttpResponse.json(
          {
            code: "CUSTOMER_U22_REQUEST_NOT_FOUND",
            message: "Yêu cầu U22 này không còn chờ duyệt."
          },
          { status: 409 }
        );
      })
    );
    const modal = await openReview();
    fireEvent.click(within(modal).getByRole("checkbox"));
    clickButton(modal, "Duyệt U22");

    expect(
      await screen.findByText("Yêu cầu U22 này không còn chờ duyệt.", undefined, slow)
    ).toBeInTheDocument();
    await waitFor(() => expect(modal).not.toBeInTheDocument(), slow);
  });

  it("only lists for staff who may not decide, and asks for nothing without the list permission", async () => {
    grant({ customer_u22: ["access", "list"] });
    const { unmount } = renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    expect(screen.queryByText("Xử lý")).not.toBeInTheDocument();
    unmount();

    requests.length = 0;
    grant({ customer_u22: ["access"] });
    renderPage();
    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem yêu cầu U22", undefined, slow)
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });
});
