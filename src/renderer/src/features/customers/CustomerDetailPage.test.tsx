import { server } from "@renderer/test/msw/server";
import type { CustomerLoyalty, CustomerSyncLogItem, MemberCustomer } from "@shared/types";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { delay, http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CustomerDetailPage from "./CustomerDetailPage";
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
  type RecordedRequest
} from "./customerTestUtils";

vi.mock("@renderer/socket/socket", () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));
vi.mock("@renderer/features/orderHistory/components/OrderDetailDialog", () => ({
  default: ({ selectedOrderId }: { selectedOrderId: number }) => (
    <div>Chi tiết đơn {selectedOrderId}</div>
  )
}));

const LOYALTY: CustomerLoyalty = {
  source: "CRM",
  readAt: "2026-12-16T03:00:00.000Z",
  tierCode: "MEMBER",
  points: 1200,
  spendingYear: 2026,
  yearSpending: 1000000,
  nextTierName: "VIP",
  nextTierThreshold: 4000000,
  remainingToNextTier: 3000000
};

let requests: RecordedRequest[];
let current: MemberCustomer;

const renderPage = (entry = "/customers/101") =>
  renderCustomerRoutes(
    entry,
    <>
      <Route path="/customers" element={<div>Danh sách</div>} />
      <Route path="/customers/:id" element={<CustomerDetailPage />} />
    </>
  );
const open = async (change: Partial<MemberCustomer> = {}, entry?: string) => {
  current = customerDetail(change);
  renderPage(entry);
  return screen.findByRole("heading", { name: current.fullName }, slow);
};
const bodyOf = (method: string, path: string) =>
  requests.find((request) => request.method === method && request.url.pathname.endsWith(path))
    ?.body;

beforeEach(async () => {
  await startCustomerApi();
  requests = recordRequests();
  grant(ALL_GRANTS);
  server.use(
    http.get(`${BASE}/duplicates`, () => HttpResponse.json([])),
    http.get(`${BASE}/:id`, () => HttpResponse.json(current)),
    http.get(`${BASE}/:id/loyalty`, () => HttpResponse.json(LOYALTY))
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("CustomerDetailPage", { timeout: 60_000 }, () => {
  it("answers the usual questions on one screen: profile, card, tier, points and spending", async () => {
    await open({
      tier: "VIP",
      tierName: "VIP",
      u22: { status: "ACTIVE", validUntil: "2027-06-15" },
      legacyPointReward: 500,
      u22Reviews: [
        {
          id: 1,
          status: "APPROVED",
          source: "FORM",
          submittedAt: "2026-12-10T02:00:00.000Z",
          validUntil: "2027-06-15",
          reason: null,
          reviewedAt: "2026-12-11T02:00:00.000Z",
          reviewedByName: "letan01"
        }
      ]
    });

    expect(screen.getByText("079205001234")).toBeInTheDocument();
    expect(screen.getByText("15/06/2005")).toBeInTheDocument();
    expect(screen.getByText("9000000000001")).toBeInTheDocument();
    expect(screen.getAllByText("+ U22").length).toBeGreaterThan(0);
    expect(screen.getByText("Hết hạn 15/06/2027")).toBeInTheDocument();
    expect(screen.getByText("Duyệt bởi letan01 lúc 09:00 11/12/2026")).toBeInTheDocument();
    expect(screen.getByText("Điểm thưởng 500 (chưa quy đổi)")).toBeInTheDocument();
    expect(await screen.findByText("1,200", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Hạng trên CRM là MEMBER, NCC chưa cập nhật.")).toBeInTheDocument();
    // Tiến độ tính từ hạng của CRM, không có nghĩa với khách đang VIP tại NCC
    expect(screen.queryByText(/để lên VIP/)).not.toBeInTheDocument();
  });

  it("shows the customer code right above the name, and no status from the old data", async () => {
    await open({ active: false });

    const rows = screen
      .getAllByRole("row")
      .map((row) => [...row.children].map((cell) => cell.textContent));
    expect(rows.slice(0, 2)).toEqual([
      ["Mã khách hàng", "101"],
      ["Họ và tên", current.fullName]
    ]);
    expect(screen.getByText("Hoạt động")).toBeInTheDocument();
    expect(screen.queryByText("Ngừng hoạt động")).not.toBeInTheDocument();
  });

  it("holds the place of every field while loading, then fills it without moving anything", async () => {
    const labels = () => screen.getAllByRole("columnheader").map((label) => label.textContent);
    const tabs = () => screen.getAllByRole("tab").map((tab) => tab.textContent);
    let answer = () => {};
    server.use(
      http.get(`${BASE}/:id`, async () => {
        await new Promise<void>((resolve) => (answer = resolve));
        return HttpResponse.json(current);
      })
    );
    current = customerDetail();
    renderPage();

    const loading = await screen.findByRole("status", { name: "Đang tải khách hàng" }, slow);
    expect(loading.querySelector(".ant-spin")).toBeNull();
    const [loadingLabels, loadingTabs] = [labels(), tabs()];
    expect(loadingLabels).toContain("Mã khách hàng");
    expect(within(loading).getByText("Điểm hiện có")).toBeInTheDocument();

    await waitFor(() => expect(requests.length).toBeGreaterThan(0), slow);
    await delay(0);
    answer();
    await screen.findByRole("heading", { name: current.fullName }, slow);
    expect(screen.queryByRole("status", { name: "Đang tải khách hàng" })).not.toBeInTheDocument();
    expect(labels()).toEqual(loadingLabels);
    expect(tabs()).toEqual(loadingTabs);
  });

  it("lets staff go back while the customer is still loading", async () => {
    server.use(http.get(`${BASE}/:id`, () => delay("infinite")));
    renderPage();

    fireEvent.click(await screen.findByRole("button", { name: "Về danh sách" }, slow));

    expect(await screen.findByText("Danh sách", undefined, slow)).toBeInTheDocument();
  });

  it("shows how far the next tier is when NCC and the CRM agree", async () => {
    await open();

    expect(
      await screen.findByText(/Còn 3\.000\.000.*để lên VIP/, undefined, slow)
    ).toBeInTheDocument();
    expect(screen.queryByText(/Hạng trên CRM là/)).not.toBeInTheDocument();
  });

  it("shows the saved numbers with their time while the CRM is down", async () => {
    server.use(
      http.get(`${BASE}/:id/loyalty`, () =>
        HttpResponse.json({ ...LOYALTY, source: "SAVED", nextTierName: null })
      )
    );
    await open();

    expect(
      await screen.findByText("Chưa đọc được CRM. Số liệu lúc 10:00 16/12/2026.", undefined, slow)
    ).toBeInTheDocument();
  });

  it("saves only what was changed, with the revision the form was opened with", async () => {
    await open();
    server.use(
      http.patch(`${BASE}/101`, () => {
        current = { ...current, address: "Huế", revision: "rev-2" };
        return HttpResponse.json(current);
      })
    );

    clickButton(document.body, "Sửa hồ sơ");
    const modal = await findModal("Sửa hồ sơ Nguyễn Văn An");
    fireEvent.change(within(modal).getByLabelText("Địa chỉ"), { target: { value: "Huế" } });
    clickButton(modal, "Lưu");

    expect(await screen.findByText("Đã lưu hồ sơ khách hàng", undefined, slow)).toBeInTheDocument();
    expect(bodyOf("PATCH", "/101")).toEqual({ revision: "rev-1", address: "Huế" });
  });

  it("leaves the sex of an old customer empty instead of guessing it", async () => {
    await open({ sex: null });
    server.use(
      http.patch(`${BASE}/101`, () => {
        current = { ...current, address: "Huế", revision: "rev-2" };
        return HttpResponse.json(current);
      })
    );

    clickButton(document.body, "Sửa hồ sơ");
    const modal = await findModal("Sửa hồ sơ Nguyễn Văn An");
    expect(within(modal).getByRole("radio", { name: "Nam" })).not.toBeChecked();
    expect(within(modal).getByRole("radio", { name: "Nữ" })).not.toBeChecked();
    fireEvent.change(within(modal).getByLabelText("Địa chỉ"), { target: { value: "Huế" } });
    clickButton(modal, "Lưu");

    expect(await screen.findByText("Đã lưu hồ sơ khách hàng", undefined, slow)).toBeInTheDocument();
    expect(bodyOf("PATCH", "/101")).toEqual({ revision: "rev-1", address: "Huế" });
  });

  it("lets staff correct one field of an old profile whose phone is missing and e-mail is malformed", async () => {
    await open({ phone: null, email: "an.example" });
    server.use(http.patch(`${BASE}/101`, () => HttpResponse.json(current)));
    clickButton(document.body, "Sửa hồ sơ");
    const modal = await findModal(/^Sửa hồ sơ/);
    fireEvent.change(within(modal).getByLabelText("Địa chỉ"), { target: { value: "Huế" } });
    clickButton(modal, "Lưu");

    expect(await screen.findByText("Đã lưu hồ sơ khách hàng", undefined, slow)).toBeInTheDocument();
    expect(bodyOf("PATCH", "/101")).toEqual({ revision: "rev-1", address: "Huế" });
  });

  it("still refuses a phone staff typed wrong or cleared", async () => {
    await open();
    clickButton(document.body, "Sửa hồ sơ");
    const modal = await findModal(/^Sửa hồ sơ/);
    const phone = within(modal).getByLabelText("Số điện thoại");
    fireEvent.change(phone, { target: { value: "12345" } });
    clickButton(modal, "Lưu");
    expect(
      await within(modal).findByText("Số điện thoại không hợp lệ", undefined, slow)
    ).toBeInTheDocument();
    fireEvent.change(phone, { target: { value: "" } });
    expect(
      await within(modal).findByText("Vui lòng nhập số điện thoại", undefined, slow)
    ).toBeInTheDocument();
    expect(bodyOf("PATCH", "/101")).toBeUndefined();
  });

  it("does not overwrite a change of someone else: reload first", async () => {
    await open();
    server.use(
      http.patch(`${BASE}/101`, () =>
        HttpResponse.json(
          {
            code: "CUSTOMER_CHANGED",
            message: "Thông tin khách hàng vừa được thay đổi ở nơi khác."
          },
          { status: 409 }
        )
      )
    );
    clickButton(document.body, "Sửa hồ sơ");
    const modal = await findModal("Sửa hồ sơ Nguyễn Văn An");
    fireEvent.change(within(modal).getByLabelText("Địa chỉ"), { target: { value: "Huế" } });
    clickButton(modal, "Lưu");

    await within(modal).findByText(/vừa được thay đổi ở nơi khác/, undefined, slow);
    expect(within(modal).getByRole("button", { name: "Lưu" })).toBeDisabled();
    current = { ...current, address: "Đà Nẵng", revision: "rev-9" };
    clickButton(modal, "Tải lại bản mới nhất");

    await waitFor(
      () => expect(within(modal).getByLabelText("Địa chỉ")).toHaveValue("Đà Nẵng"),
      slow
    );
    expect(within(modal).getByRole("button", { name: "Lưu" })).toBeEnabled();
  });

  it("issues a card only to a customer without one", async () => {
    await open({ cardCode: null, tier: null, tierName: null, cardIssuedAt: null });
    server.use(
      http.post(`${BASE}/101/card`, () => {
        current = customerDetail();
        return HttpResponse.json(current);
      })
    );

    clickButton(document.body, "Cấp mã thẻ");

    expect(await screen.findByText("Đã cấp mã thẻ", undefined, slow)).toBeInTheDocument();
    expect(await screen.findByText("9000000000001", undefined, slow)).toBeInTheDocument();
    expect(screen.queryByText("Cấp mã thẻ")).not.toBeInTheDocument();
  });

  it("explains why a customer is not in the CRM and opens the one in the way", async () => {
    server.use(
      http.get(`${BASE}/:id/sync-logs`, () =>
        HttpResponse.json(
          page([
            {
              id: 1,
              direction: "TO_CRM",
              outcome: "CONFLICT",
              detail: "PHONE_IN_USE phone",
              attempt: 1,
              actorName: null,
              createdAt: "2026-12-16T03:00:00.000Z"
            }
          ])
        )
      )
    );
    await open(
      {
        sync: {
          status: "NEEDS_ATTENTION",
          errorCode: "PHONE_IN_USE",
          errorField: "phone",
          warning: null,
          conflictCustomerId: 55,
          lastSyncedAt: null
        }
      },
      "/customers/101?tab=sync"
    );

    expect(await screen.findByText("CRM chưa nhận", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("Lần đồng bộ gần nhất: chưa có")).toBeInTheDocument();
    expect(
      screen.getAllByText("Số điện thoại đang thuộc khách hàng khác trên CRM.").length
    ).toBeGreaterThan(0);
    clickButton(document.body, "Mở hồ sơ");
    await waitFor(
      () => expect(screen.getByTestId("location")).toHaveTextContent("/customers/55"),
      slow
    );
  });

  it("shows the answer of a resync in the open history without a click", async () => {
    const logOf = (id: number, outcome: string): CustomerSyncLogItem => ({
      id,
      direction: "TO_CRM",
      outcome,
      detail: null,
      attempt: 1,
      actorName: outcome === "REQUESTED" ? "letan01" : null,
      createdAt: "2026-12-16T03:00:00.000Z"
    });
    let isDone = false;
    const synced = customerDetail().sync;
    server.use(
      http.get(`${BASE}/:id`, () =>
        HttpResponse.json(isDone ? { ...current, sync: synced } : current)
      ),
      http.get(`${BASE}/:id/sync-logs`, () =>
        HttpResponse.json(page([...(isDone ? [logOf(2, "UNCHANGED")] : []), logOf(1, "REQUESTED")]))
      )
    );
    await open({ sync: { ...synced, status: "WAITING" } }, "/customers/101?tab=sync");
    expect(await screen.findByText("Yêu cầu đồng bộ lại", undefined, slow)).toBeInTheDocument();
    isDone = true;

    expect(await screen.findByText("CRM đã có thông tin này", undefined, slow)).toBeInTheDocument();
  });

  describe("Đồng bộ lại", () => {
    const resyncResult = (change: Record<string, unknown> = {}) => ({
      profile: "SYNCED",
      profileErrorCode: null,
      loyalty: "UPDATED",
      crmTierCode: "VVIP",
      completed: true,
      ...change
    });
    const loyaltyReads = () =>
      requests.filter(
        ({ method, url }) => method === "GET" && url.pathname.endsWith("/101/loyalty")
      ).length;

    it("sends one request whatever the clicks, then shows each way and reads the customer again", async () => {
      let release = () => {};
      const answered = new Promise<void>((resolve) => (release = resolve));
      let posts = 0;
      server.use(
        http.post(`${BASE}/:id/resync`, async () => {
          posts += 1;
          await answered;
          current = { ...current, tier: "VVIP", tierName: "VVIP" };
          return HttpResponse.json({ ...current, resync: resyncResult() });
        })
      );
      await open({ tier: "MEMBER", tierName: "Member" });
      await waitFor(() => expect(loyaltyReads()).toBeGreaterThan(0), slow);
      const readsBefore = loyaltyReads();
      const button = screen.getByRole("button", { name: /Đồng bộ lại/ });

      fireEvent.click(button);
      fireEvent.click(button);
      fireEvent.click(button);

      expect(
        await screen.findByText("Đang đồng bộ dữ liệu khách hàng.", undefined, slow)
      ).toBeInTheDocument();
      await waitFor(() => expect(button).toHaveClass("ant-btn-loading"), slow);
      fireEvent.click(button);
      release();

      expect(
        await screen.findByText(
          "Đã đồng bộ thông tin khách hàng. Đã đồng bộ hạng thành viên VVIP.",
          undefined,
          slow
        )
      ).toBeInTheDocument();
      expect(posts).toBe(1);
      await waitFor(() => expect(button).not.toHaveClass("ant-btn-loading"), slow);
      expect(screen.getAllByText("VVIP").length).toBeGreaterThan(0);
      await waitFor(() => expect(loyaltyReads()).toBeGreaterThan(readsBefore), slow);
    });

    it.each([
      [
        "shadow mode",
        resyncResult({ loyalty: "SHADOW" }),
        "Đã đồng bộ thông tin khách hàng. Hệ thống đang chạy thử đồng bộ hạng, chưa cập nhật hạng thành viên theo CRM."
      ],
      [
        "a CRM without its migration",
        resyncResult({ loyalty: "NOT_READY", crmTierCode: null }),
        "Đã đồng bộ thông tin khách hàng. CRM chưa sẵn sàng đồng bộ hạng thành viên."
      ],
      [
        "a tier that still differs",
        resyncResult({ loyalty: "MISMATCH" }),
        "Đã đồng bộ thông tin khách hàng. Chưa cập nhật được hạng thành viên vì thông tin khách trên CRM cần kiểm tra lại."
      ],
      [
        "a CRM that does not answer",
        resyncResult({
          profile: "FAILED",
          profileErrorCode: "CRM_UNREACHABLE",
          loyalty: "FAILED",
          crmTierCode: null
        }),
        "Không thể kết nối CRM. Vui lòng thử lại."
      ],
      [
        "work still running",
        resyncResult({
          profile: "IN_PROGRESS",
          loyalty: "BUSY",
          crmTierCode: null,
          completed: false
        }),
        "Đang đồng bộ dữ liệu khách hàng."
      ]
    ])("says it plainly for %s, without a success", async (_case, result, text) => {
      server.use(
        http.post(`${BASE}/:id/resync`, () => HttpResponse.json({ ...current, resync: result }))
      );
      await open({ tier: "MEMBER", tierName: "Member" });

      fireEvent.click(screen.getByRole("button", { name: /Đồng bộ lại/ }));

      const notice = await screen.findByText(text, undefined, slow);
      expect(
        notice.closest(".ant-message-notice")?.querySelector(".ant-message-success")
      ).toBeNull();
      expect(screen.queryByText(/NO_BASELINE|SHADOW|CRM_LOYALTY_SYNC_MODE|NOT_READY/)).toBeNull();
    });

    it("says so when the backend cannot be reached, and the button can be pressed again", async () => {
      server.use(http.post(`${BASE}/:id/resync`, () => HttpResponse.error()));
      await open();
      const button = screen.getByRole("button", { name: /Đồng bộ lại/ });

      fireEvent.click(button);

      expect(
        await screen.findByText(/Vui lòng thử lại|kết nối/, undefined, slow)
      ).toBeInTheDocument();
      await waitFor(() => expect(button).not.toHaveClass("ant-btn-loading"), slow);
    });
  });

  it("lists tickets and opens an order only with the permission to see orders", async () => {
    server.use(
      http.get(`${BASE}/:id/orders`, () =>
        HttpResponse.json(
          page([
            {
              id: 777,
              barCode: "A1",
              boughtAt: "2026-12-16T10:05:00",
              filmName: "Mưa Đỏ",
              roomName: "Phòng 5",
              showTime: "2026-12-16T19:30:00",
              seats: "G7,G8",
              orderTotal: 55000,
              orderDiscount: 35000,
              voucherCode: "U22Ticket",
              status: "COMPLETED",
              channel: "POS"
            }
          ])
        )
      )
    );
    grant({ ...ALL_GRANTS, order_history: ["access", "view"] });
    await open({}, "/customers/101?tab=orders");

    expect(await screen.findByText("Mưa Đỏ", undefined, slow)).toBeInTheDocument();
    expect(screen.getByText("19:30 16/12/2026 · Phòng 5")).toBeInTheDocument();
    expect(screen.getByText("Tại quầy")).toBeInTheDocument();
    expect(screen.getByText("U22")).toBeInTheDocument();
    clickButton(document.body, "777");
    expect(await screen.findByText("Chi tiết đơn 777", undefined, slow)).toBeInTheDocument();
  });

  it("says the CRM did not answer instead of showing an empty history", async () => {
    server.use(
      http.get(`${BASE}/:id/points`, () =>
        HttpResponse.json(
          {
            code: "CUSTOMER_CRM_UNAVAILABLE",
            message: "Chưa đọc được dữ liệu từ CRM. Vui lòng thử lại sau ít phút."
          },
          { status: 503 }
        )
      )
    );
    await open({}, "/customers/101?tab=points");

    expect(
      await screen.findByText(/Chưa đọc được dữ liệu từ CRM/, undefined, slow)
    ).toBeInTheDocument();
    expect(screen.queryByText("Chưa có giao dịch điểm nào")).not.toBeInTheDocument();
  });

  describe("lock", () => {
    const OPEN_LOCK = {
      id: 5,
      lockReason: "Khách báo mất tài khoản",
      lockedAt: "2026-12-17T03:20:00.000Z",
      lockedByName: "quanly01",
      unlockReason: null,
      unlockedAt: null,
      unlockedByName: null
    };

    it("locks with a reason and shows at once who locked it and why", async () => {
      await open();
      server.use(
        http.post(`${BASE}/:id/lock`, () => {
          current = customerDetail({ locked: true, locks: [OPEN_LOCK] });
          return HttpResponse.json(current);
        })
      );
      fireEvent.click(screen.getByRole("button", { name: "Khóa tài khoản" }));
      const modal = await findModal("Khóa tài khoản");
      const submit = within(modal).getByRole("button", { name: "Khóa tài khoản" });
      const reason = within(modal).getByLabelText(/Lý do/);
      expect(
        within(modal).getByText(/Mã thẻ, hạng, điểm và lịch sử giữ nguyên/)
      ).toBeInTheDocument();
      expect(submit).toBeDisabled();
      fireEvent.change(reason, { target: { value: "   " } });
      expect(submit).toBeDisabled();

      fireEvent.change(reason, { target: { value: " Khách báo mất tài khoản " } });
      fireEvent.click(submit);

      expect(
        await screen.findByText(
          "Tài khoản bị khóa lúc 10:20 17/12/2026 bởi quanly01. Lý do: Khách báo mất tài khoản",
          undefined,
          slow
        )
      ).toBeInTheDocument();
      expect(bodyOf("POST", "/101/lock")).toEqual({ reason: "Khách báo mất tài khoản" });
      // Cạnh tên và ở dòng Trạng thái
      expect(screen.getAllByText("Đã khóa")).toHaveLength(2);
      expect(screen.queryByText("Hoạt động")).not.toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Mở khóa" })).toBeInTheDocument();
    });

    it("unlocks with a reason and keeps both in the history", async () => {
      await open({ locked: true, locks: [OPEN_LOCK] });
      server.use(
        http.post(`${BASE}/:id/unlock`, () => {
          const unlocked = {
            ...OPEN_LOCK,
            unlockReason: "Đã xác minh chủ tài khoản",
            unlockedAt: "2026-12-17T05:00:00.000Z",
            unlockedByName: "quanly02"
          };
          current = customerDetail({ locks: [unlocked] });
          return HttpResponse.json(current);
        })
      );
      fireEvent.click(screen.getByRole("button", { name: "Mở khóa" }));
      const modal = await findModal("Mở khóa tài khoản");
      fireEvent.change(within(modal).getByLabelText(/Lý do/), {
        target: { value: "Đã xác minh chủ tài khoản" }
      });
      clickButton(modal, "Mở khóa tài khoản");

      expect(
        await screen.findByRole("button", { name: "Khóa tài khoản" }, slow)
      ).toBeInTheDocument();
      expect(screen.queryByText(/Tài khoản bị khóa lúc/)).not.toBeInTheDocument();
      fireEvent.click(screen.getByRole("tab", { name: "Lịch sử khóa" }));
      const rows = (await screen.findAllByRole("row", undefined, slow)).map(
        (row) => row.textContent
      );
      expect(rows).toContain("12:00 17/12/2026Mở khóaĐã xác minh chủ tài khoảnquanly02");
      expect(rows).toContain("10:20 17/12/2026KhóaKhách báo mất tài khoảnquanly01");
    });

    it("closes and reads again when somebody else locked the account first", async () => {
      await open();
      server.use(
        http.post(`${BASE}/:id/lock`, () => {
          current = customerDetail({ locked: true, locks: [OPEN_LOCK] });
          return HttpResponse.json(
            {
              code: "CUSTOMER_LOCK_UNCHANGED",
              message: "Tài khoản này đã được khóa trước đó. Vui lòng tải lại.",
              details: { locked: true }
            },
            { status: 409 }
          );
        })
      );
      fireEvent.click(screen.getByRole("button", { name: "Khóa tài khoản" }));
      const modal = await findModal("Khóa tài khoản");
      fireEvent.change(within(modal).getByLabelText(/Lý do/), { target: { value: "x" } });
      clickButton(modal, "Khóa tài khoản");

      expect(
        await screen.findByText(/Tài khoản này đã được khóa trước đó/, undefined, slow)
      ).toBeInTheDocument();
      expect(await screen.findByText(/bởi quanly01/, undefined, slow)).toBeInTheDocument();
    });

    it("shows a locked account to staff who may not unlock it", async () => {
      grant({ ...ALL_GRANTS, customer_lock: [] });
      await open({ locked: true, locks: [OPEN_LOCK] });

      expect(screen.getByText(/Lý do: Khách báo mất tài khoản/)).toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Mở khóa" })).not.toBeInTheDocument();
    });

    it("has no history tab for an account that was never locked", async () => {
      await open();
      expect(screen.queryByRole("tab", { name: "Lịch sử khóa" })).not.toBeInTheDocument();
    });
  });

  it("says until when NCC keeps the tier", async () => {
    server.use(
      http.get(`${BASE}/:id/loyalty`, () =>
        HttpResponse.json({ ...LOYALTY, tierHeldUntil: "2027-12-31" })
      )
    );
    await open();

    expect(
      await screen.findByText("Hạng được bảo lưu đến hết ngày 31/12/2027.", undefined, slow)
    ).toBeInTheDocument();
  });

  it("hides every action and the sync tab without their permissions", async () => {
    grant({ customers: ["access", "view"] });
    await open({ u22Request: requestInfo(), cardCode: null });

    for (const name of ["Sửa hồ sơ", "Đồng bộ lại", "Duyệt U22", "Cấp mã thẻ"]) {
      expect(screen.queryByRole("button", { name })).not.toBeInTheDocument();
    }
    expect(screen.queryByRole("tab", { name: "Đồng bộ CRM" })).not.toBeInTheDocument();
    expect(screen.getByRole("tab", { name: "Voucher" })).toBeInTheDocument();
  });

  it("reads nothing without the view permission, and reports a customer who does not exist", async () => {
    grant({ customers: ["access", "list"] });
    const { unmount } = renderPage();
    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem chi tiết khách hàng", undefined, slow)
    ).toBeInTheDocument();
    expect(requests).toHaveLength(0);
    unmount();

    grant(ALL_GRANTS);
    server.use(
      http.get(`${BASE}/:id`, () =>
        HttpResponse.json(
          { code: "CUSTOMER_NOT_FOUND", message: "Không tìm thấy khách hàng #404." },
          { status: 404 }
        )
      )
    );
    renderPage("/customers/404");
    expect(
      await screen.findByText("Không tìm thấy khách hàng", undefined, slow)
    ).toBeInTheDocument();
    clickButton(document.body, "Về danh sách khách hàng");
    expect(await screen.findByText("Danh sách", undefined, slow)).toBeInTheDocument();
  });

  it("approves a waiting U22 request from the profile", async () => {
    await open({ u22: { status: "PENDING", validUntil: null }, u22Request: requestInfo() });
    server.use(
      http.post(`${BASE}/101/u22/approve`, () => {
        current = customerDetail({
          tier: "U22",
          u22: { status: "ACTIVE", validUntil: "2027-06-15" }
        });
        return HttpResponse.json(current);
      })
    );

    clickButton(document.body, "Duyệt U22");
    const modal = await findModal("Duyệt U22");
    expect(within(modal).getByText("15/06/2005 (21 tuổi)")).toBeInTheDocument();
    fireEvent.click(within(modal).getByRole("checkbox"));
    clickButton(modal, "Duyệt U22");

    expect(
      await screen.findByText("Đã duyệt U22 cho Nguyễn Văn An", undefined, slow)
    ).toBeInTheDocument();
    expect(bodyOf("POST", "/u22/approve")).toEqual({ revision: "rev-1", documentsChecked: true });
  });

  describe("Đặt lại mật khẩu và Xóa khách hàng", () => {
    const ACCOUNT_GRANTS: Parameters<typeof grant>[0] = {
      ...ALL_GRANTS,
      customer_delete: ["access", "delete"],
      customer_password: ["access", "update"]
    };
    const openMenu = async () => {
      fireEvent.click(screen.getByRole("button", { name: "Thao tác khác" }));
      return screen.findByRole("menu", undefined, slow);
    };

    it("offers both in the menu, Xóa khách hàng in red at the end, only with each permission", async () => {
      grant(ACCOUNT_GRANTS);
      current = customerDetail();
      const { unmount } = renderPage();
      await screen.findByRole("heading", { name: current.fullName }, slow);
      const menu = await openMenu();
      expect(
        within(menu)
          .getAllByRole("menuitem")
          .map((item) => item.textContent)
      ).toEqual(["Đặt lại mật khẩu", "Xóa khách hàng"]);
      expect(within(menu).getByText("Xóa khách hàng").closest("li")).toHaveClass(
        "ant-dropdown-menu-item-danger"
      );
      unmount();

      grant(ALL_GRANTS);
      await open();
      expect(screen.queryByRole("button", { name: "Thao tác khác" })).not.toBeInTheDocument();
    });

    it("resets the password from the detail with the revision of the detail", async () => {
      grant(ACCOUNT_GRANTS);
      server.use(http.post(`${BASE}/101/password`, () => HttpResponse.json(customerDetail())));
      await open({ revision: "rev-open" });
      fireEvent.click(within(await openMenu()).getByText("Đặt lại mật khẩu"));
      const modal = await findModal("Đặt lại mật khẩu");
      for (const [label, value] of [
        [/Mật khẩu mới/, "MatKhau@2027"],
        [/Xác nhận mật khẩu/, "MatKhau@2027"],
        [/^Lý do/, "Khách quên mật khẩu"]
      ] as const) {
        fireEvent.change(within(modal).getByLabelText(label), { target: { value } });
      }
      const submit = within(modal).getByRole("button", { name: "Đặt lại mật khẩu" });
      await waitFor(() => expect(submit).toBeEnabled(), slow);
      fireEvent.click(submit);

      expect(
        await screen.findByText(`Đã đặt lại mật khẩu cho ${current.fullName}`, undefined, slow)
      ).toBeInTheDocument();
      expect(bodyOf("POST", "/101/password")).toMatchObject({ revision: "rev-open" });
      expect(screen.getByRole("heading", { name: current.fullName })).toBeInTheDocument();
    });

    it("deletes with the warnings shown, then goes back to the list", async () => {
      grant(ACCOUNT_GRANTS);
      server.use(
        http.get(`${BASE}/101/delete-check`, () =>
          HttpResponse.json({
            customerId: 101,
            fullName: current.fullName,
            cardCode: current.cardCode,
            revision: "rev-check",
            warnings: [{ code: "POINTS", message: "Khách còn 1.200 điểm trên CRM" }],
            checkedAt: "2026-12-22T03:00:00.000Z"
          })
        ),
        http.post(`${BASE}/101/delete`, () =>
          HttpResponse.json({ id: 101, deletedAt: "2026-12-22T03:01:00.000Z", warnings: [] })
        )
      );
      await open();
      fireEvent.click(within(await openMenu()).getByText("Xóa khách hàng"));
      const modal = await findModal("Xóa khách hàng");
      expect(
        await within(modal).findByText("Khách còn 1.200 điểm trên CRM", undefined, slow)
      ).toBeInTheDocument();
      fireEvent.change(within(modal).getByLabelText(/Lý do xóa/), {
        target: { value: "Khách yêu cầu xóa" }
      });
      fireEvent.click(within(modal).getByRole("button", { name: "Xóa khách hàng" }));

      expect(await screen.findByText("Danh sách", undefined, slow)).toBeInTheDocument();
      expect(bodyOf("POST", "/101/delete")).toEqual({
        reason: "Khách yêu cầu xóa",
        revision: "rev-check"
      });
      expect(screen.queryByText("Không tìm thấy khách hàng")).not.toBeInTheDocument();
    });
  });
});
