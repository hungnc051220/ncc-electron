import { server } from "@renderer/test/msw/server";
import { fireEvent, screen, waitFor, within } from "@testing-library/react";
import { http, HttpResponse } from "msw";
import { useLocation, useNavigate, useParams } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import CustomersPage from "./CustomersPage";
import {
  ALL_GRANTS,
  BASE,
  clickButton,
  customerDetail,
  findModal,
  grant,
  listItem,
  openRowMenu,
  page,
  recordRequests,
  renderCustomerRoutes,
  Route,
  slow,
  startCustomerApi,
  type RecordedRequest
} from "./customerTestUtils";

vi.mock("@renderer/socket/socket", () => ({ connectSocket: vi.fn(), disconnectSocket: vi.fn() }));

/** Trang chi tiết giả: quay lại bằng đúng `state` mà danh sách đưa sang. */
const DetailProbe = () => {
  const { id } = useParams();
  const { state } = useLocation();
  const navigate = useNavigate();
  return (
    <button
      type="button"
      onClick={() => navigate(state.returnTo, { state: { keyword: state.keyword } })}
    >
      Chi tiết {id}
    </button>
  );
};

const renderPage = (entry = "/customers") =>
  renderCustomerRoutes(
    entry,
    <>
      <Route path="/customers" element={<CustomersPage />} />
      <Route path="/customers/:id" element={<DetailProbe />} />
    </>
  );

let requests: RecordedRequest[];
const listRequests = () =>
  requests.filter(({ method, url }) => method === "GET" && url.pathname === "/api/pos/customers");
const lastQuery = () => Object.fromEntries(listRequests().at(-1)!.url.searchParams);
const getLocation = () => screen.getByTestId("location").textContent;

beforeEach(async () => {
  await startCustomerApi();
  requests = recordRequests();
  server.use(
    http.get(BASE, () =>
      HttpResponse.json(
        page([
          listItem(),
          listItem({
            id: 102,
            fullName: "Trần Thị Bình",
            phone: null,
            email: null,
            idCardMasked: null,
            cardCode: null,
            cardIssuedOn: null,
            tier: null,
            tierName: null,
            points: null,
            active: false,
            sync: { ...listItem().sync, status: "INCOMPLETE", errorCode: "MISSING_PHONE" }
          }),
          listItem({
            id: 103,
            fullName: "Lê Cường",
            tier: "VIP",
            tierName: "VIP",
            u22: { status: "ACTIVE", validUntil: "2027-06-15" },
            sync: { ...listItem().sync, status: "NEEDS_ATTENTION", errorCode: "PHONE_IN_USE" }
          })
        ])
      )
    ),
    http.get(`${BASE}/duplicates`, () => HttpResponse.json([]))
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("CustomersPage", { timeout: 60_000 }, () => {
  it("shows the customer code, contact, masked identity, card, tier with the U22 right, points and sync state", async () => {
    grant(ALL_GRANTS);
    renderPage();

    expect(await screen.findByText("Nguyễn Văn An", undefined, slow)).toBeInTheDocument();
    const rowOf = (name: string) => within(screen.getByText(name).closest("tr")!);
    const an = rowOf("Nguyễn Văn An");
    const headers = screen.getAllByRole("columnheader").map((header) => header.textContent);
    expect(headers.slice(0, 5)).toEqual([
      "STT",
      "Mã khách hàng",
      "Thẻ thành viên",
      "Khách hàng",
      "Số điện thoại"
    ]);
    expect(an.getByRole("cell", { name: String(listItem().id) })).toBeInTheDocument();
    expect(an.getByRole("cell", { name: "0912000001" })).toBeInTheDocument();
    expect(an.getByText("an@example.com")).toBeInTheDocument();
    expect(an.getByText("0792••••1234")).toBeInTheDocument();
    expect(an.getByText("Cấp 01/12/2026")).toBeInTheDocument();
    expect(an.getByText("1,200")).toBeInTheDocument();
    expect(an.getByText("Đã đồng bộ")).toBeInTheDocument();
    expect(an.queryByText(/Hết hạn/)).not.toBeInTheDocument();

    const binh = rowOf("Trần Thị Bình");
    expect(binh.getByText("Chưa có hạng")).toBeInTheDocument();
    // `active: false` của dữ liệu cũ không chặn khách nên không phải một trạng thái riêng
    expect(binh.getByText("Hoạt động")).toBeInTheDocument();
    expect(binh.getByText("Thiếu thông tin")).toBeInTheDocument();

    const cuong = rowOf("Lê Cường");
    expect(cuong.getByText("VIP")).toBeInTheDocument();
    expect(cuong.getByText("+ U22")).toBeInTheDocument();
    expect(cuong.getByText("Hết hạn 15/06/2027")).toBeInTheDocument();
    expect(screen.getByText("Tổng 3 khách hàng")).toBeInTheDocument();
  });

  it("tells a member never sent from a customer the CRM is not owed, and reads the older backend", async () => {
    grant(ALL_GRANTS);
    const never = { ...listItem().sync, status: "NOT_SYNCED" as const, lastSyncedAt: null };
    server.use(
      http.get(BASE, () =>
        HttpResponse.json(
          page([
            listItem({ id: 201, fullName: "Thành Viên", sync: { ...never, state: "NOT_SYNCED" } }),
            listItem({
              id: 202,
              fullName: "Chưa Hạng",
              tier: null,
              tierName: null,
              sync: { ...never, state: "NOT_APPLICABLE" }
            }),
            listItem({ id: 203, fullName: "Backend Cũ", sync: never })
          ])
        )
      )
    );
    renderPage("/customers?sync=NOT_APPLICABLE");

    await screen.findByText("Chưa Hạng", undefined, slow);
    const rowOf = (name: string) => within(screen.getByText(name).closest("tr")!);
    expect(rowOf("Thành Viên").getByText("Chưa đồng bộ")).toBeInTheDocument();
    expect(rowOf("Chưa Hạng").getByText("Không thuộc diện đồng bộ")).toBeInTheDocument();
    expect(rowOf("Chưa Hạng").getByText("Chưa có hạng")).toBeInTheDocument();
    expect(rowOf("Backend Cũ").getByText("Chưa đồng bộ")).toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ syncStatus: "NOT_APPLICABLE" });
  });

  it("filters, sorts and pages on the server; filters stay in the address, the keyword does not", async () => {
    grant(ALL_GRANTS);
    server.use(http.get(BASE, () => HttpResponse.json(page([listItem()], 45))));
    renderPage("/customers?tier=VIP&status=active&sync=NEEDS_ATTENTION");

    await screen.findByText("Nguyễn Văn An", undefined, slow);
    expect(lastQuery()).toMatchObject({
      tier: "VIP",
      locked: "false",
      syncStatus: "NEEDS_ATTENTION",
      current: "1",
      pageSize: "20"
    });

    clickButton(document.body, "Page 2");
    await waitFor(() => expect(lastQuery()).toMatchObject({ current: "2" }), slow);
    expect(getLocation()).toContain("current=2");

    fireEvent.change(screen.getByLabelText("Tìm khách hàng"), { target: { value: "0912000001" } });
    await waitFor(
      () => expect(lastQuery()).toMatchObject({ keyword: "0912000001", current: "1", tier: "VIP" }),
      slow
    );
    expect(getLocation()).not.toContain("0912000001");

    const [header] = screen.getAllByText("Khách hàng", { selector: ".ant-table-column-title" });
    fireEvent.click(header);
    await waitFor(() => expect(lastQuery()).toMatchObject({ sort: "fullName.asc" }), slow);
  });

  it("searches by customer code", async () => {
    grant(ALL_GRANTS);
    renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);

    expect(screen.getByLabelText("Tìm khách hàng")).toHaveAttribute(
      "placeholder",
      expect.stringContaining("mã khách hàng")
    );
    fireEvent.change(screen.getByLabelText("Tìm khách hàng"), { target: { value: " 28901234 " } });

    await waitFor(
      () => expect(lastQuery()).toMatchObject({ keyword: "28901234", current: "1" }),
      slow
    );
  });

  it("finds the accounts staff locked", async () => {
    grant(ALL_GRANTS);
    server.use(http.get(BASE, () => HttpResponse.json(page([listItem({ locked: true })]))));
    renderPage("/customers?status=locked");

    const row = within((await screen.findByText("Nguyễn Văn An", undefined, slow)).closest("tr")!);
    expect(row.getByText("Đã khóa")).toBeInTheDocument();
    expect(row.queryByText("Hoạt động")).not.toBeInTheDocument();
    expect(lastQuery()).toMatchObject({ locked: "true" });
    expect(lastQuery()).not.toHaveProperty("active");
  });

  it("offers two statuses, and calls a customer without a tier Chưa có hạng", async () => {
    grant(ALL_GRANTS);
    renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    const optionsOf = (label: string) => {
      fireEvent.mouseDown(screen.getByLabelText(label));
      return [...document.querySelectorAll(".ant-select-item-option-content")].map(
        (option) => option.textContent
      );
    };

    expect(optionsOf("Lọc theo trạng thái")).toEqual(["Hoạt động", "Đã khóa"]);
    expect(optionsOf("Lọc theo hạng")).toContain("Chưa có hạng");
  });

  it.each(["101", "Nguyễn Văn An"])(
    "opens the detail from the customer code or the name: %s",
    async (name) => {
      grant(ALL_GRANTS);
      renderPage();

      fireEvent.click(await screen.findByRole("button", { name }, slow));

      expect(await screen.findByText("Chi tiết 101", undefined, slow)).toBeInTheDocument();
    }
  );

  it("comes back from the detail with the same filters and keyword", async () => {
    grant(ALL_GRANTS);
    renderPage("/customers?tier=MEMBER");
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    fireEvent.change(screen.getByLabelText("Tìm khách hàng"), { target: { value: "0912" } });

    fireEvent.click(screen.getByRole("button", { name: "Nguyễn Văn An" }));
    fireEvent.click(await screen.findByText("Chi tiết 101", undefined, slow));

    expect(await screen.findByLabelText("Tìm khách hàng", undefined, slow)).toHaveValue("0912");
    expect(getLocation()).toBe("/customers?tier=MEMBER");
    await waitFor(
      () => expect(lastQuery()).toMatchObject({ keyword: "0912", tier: "MEMBER" }),
      slow
    );
  });

  it("asks for nothing without the list permission", async () => {
    grant({ customers: ["access"] });
    renderPage();

    expect(
      await screen.findByText("Bạn chưa được cấp quyền xem danh sách khách hàng", undefined, slow)
    ).toBeInTheDocument();
    expect(screen.queryByText("Thêm khách hàng")).not.toBeInTheDocument();
    expect(requests).toHaveLength(0);
  });

  it("shows only the actions staff may do", async () => {
    grant({ customers: ["access", "list"] });
    const { unmount } = renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    expect(screen.queryByLabelText("Thao tác Nguyễn Văn An")).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Nguyễn Văn An" })).not.toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "101" })).not.toBeInTheDocument();
    expect(screen.queryByText("Thêm khách hàng")).not.toBeInTheDocument();
    unmount();

    grant({ customers: ["access", "list", "view"] });
    renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);
    const menu = await openRowMenu("Nguyễn Văn An");
    expect(within(menu).getByText("Xem chi tiết")).toBeInTheDocument();
    expect(within(menu).queryByText("Sửa hồ sơ")).not.toBeInTheDocument();
    expect(within(menu).queryByText("Đồng bộ lại")).not.toBeInTheDocument();
  });

  it("tells staff when the connected server does not have the feature", async () => {
    grant(ALL_GRANTS);
    server.use(http.get(BASE, () => HttpResponse.json({ message: "Cannot GET" }, { status: 404 })));
    renderPage();

    expect(
      await screen.findByText(
        "Máy chủ đang kết nối chưa có chức năng Quản lý khách hàng.",
        undefined,
        slow
      )
    ).toBeInTheDocument();
  });

  it("sends one customer to the CRM again and shows the result without a manual refresh", async () => {
    grant(ALL_GRANTS);
    let readsAfterResync = -1;
    server.use(
      http.post(`${BASE}/101/resync`, () => {
        readsAfterResync = 0;
        // Another backend is still sending it: not a success yet
        return HttpResponse.json({
          ...customerDetail(),
          resync: {
            profile: "IN_PROGRESS",
            profileErrorCode: null,
            loyalty: "BUSY",
            crmTierCode: null,
            completed: false
          }
        });
      }),
      // Lần đọc ngay sau khi bấm còn chờ gửi, lần sau đã gửi xong
      http.get(BASE, () => {
        const isWaiting = readsAfterResync === 0;
        if (readsAfterResync >= 0) readsAfterResync += 1;
        const sync = { ...listItem().sync, status: isWaiting ? "WAITING" : "SYNCED" } as const;
        return HttpResponse.json(page([listItem({ sync })]));
      })
    );
    renderPage();
    await screen.findByText("Nguyễn Văn An", undefined, slow);

    const menu = await openRowMenu("Nguyễn Văn An");
    fireEvent.click(within(menu).getByText("Đồng bộ lại"));

    expect(
      await screen.findByText("Nguyễn Văn An: Đang đồng bộ dữ liệu khách hàng.", undefined, slow)
    ).toBeInTheDocument();
    expect(await screen.findByText("Chờ đồng bộ", undefined, slow)).toBeInTheDocument();
    expect(await screen.findByText("Đã đồng bộ", undefined, slow)).toBeInTheDocument();
    // Gửi xong thì thôi đọc lại, sau đúng một lần đọc lại vì lúc bấm còn việc đang chạy
    await new Promise((resolve) => setTimeout(resolve, 5_500));
    const reads = listRequests().length;
    await new Promise((resolve) => setTimeout(resolve, 3_500));
    expect(listRequests()).toHaveLength(reads);
  });

  it("shows an old phone in the standard way and sends it when the profile is saved", async () => {
    grant(ALL_GRANTS);
    const old = customerDetail({ id: 104, fullName: "Nhung Thử", phone: "912000104" });
    server.use(
      http.get(BASE, () =>
        HttpResponse.json(page([listItem({ id: 104, fullName: old.fullName, phone: old.phone })]))
      ),
      http.get(`${BASE}/104`, () => HttpResponse.json(old)),
      http.patch(`${BASE}/104`, () => HttpResponse.json(old))
    );
    renderPage();
    expect(await screen.findByText("0912000104", undefined, slow)).toBeInTheDocument();
    expect(screen.queryByText("912000104")).not.toBeInTheDocument();

    await openRowMenu("Nhung Thử");
    fireEvent.click(await screen.findByText("Sửa hồ sơ", undefined, slow));
    const modal = await findModal("Sửa hồ sơ Nhung Thử");
    expect(within(modal).getByLabelText("Số điện thoại")).toHaveValue("0912000104");
    clickButton(modal, "Lưu");

    await waitFor(
      () =>
        expect(requests.find(({ method }) => method === "PATCH")?.body).toEqual({
          revision: old.revision,
          phone: "0912000104"
        }),
      slow
    );
  });

  describe("adding a customer", () => {
    const openForm = async () => {
      renderPage();
      await screen.findByText("Nguyễn Văn An", undefined, slow);
      clickButton(document.body, "Thêm khách hàng");
      return findModal("Thêm khách hàng");
    };
    const type = (modal: HTMLElement, label: string, value: string) =>
      fireEvent.change(within(modal).getByLabelText(label), { target: { value } });

    it("needs a phone and a name, not an e-mail, and opens the new profile", async () => {
      grant(ALL_GRANTS);
      server.use(
        http.post(BASE, () =>
          HttpResponse.json(customerDetail({ id: 200, fullName: "Phạm Dung" }), { status: 201 })
        )
      );
      const modal = await openForm();

      clickButton(modal, "Thêm khách hàng");
      expect(
        await within(modal).findByText("Vui lòng nhập số điện thoại", undefined, slow)
      ).toBeInTheDocument();
      expect(within(modal).getByText("Vui lòng nhập họ và tên")).toBeInTheDocument();
      type(modal, "Số điện thoại", "123");
      expect(
        await within(modal).findByText("Số điện thoại không hợp lệ", undefined, slow)
      ).toBeInTheDocument();

      type(modal, "Số điện thoại", "+84 912 000 009");
      type(modal, "Họ và tên", " Phạm Dung ");
      clickButton(modal, "Thêm khách hàng");

      expect(await screen.findByText("Chi tiết 200", undefined, slow)).toBeInTheDocument();
      const sent = requests.find(({ method }) => method === "POST");
      expect(sent?.body).toEqual({
        fullName: "Phạm Dung",
        phone: "+84 912 000 009",
        email: null,
        birthDay: null,
        sex: true,
        idCard: null,
        studentIdCard: null,
        address: null
      });
    });

    it("warns while typing that the phone already belongs to someone, and opens that profile", async () => {
      grant(ALL_GRANTS);
      server.use(
        http.get(`${BASE}/duplicates`, ({ request }) =>
          HttpResponse.json(
            new URL(request.url).searchParams.get("phone") === "0912000001"
              ? [
                  {
                    field: "phone",
                    id: 101,
                    fullName: "Nguyễn Văn An",
                    cardCode: "9000000000001",
                    tier: "VIP"
                  }
                ]
              : []
          )
        )
      );
      const modal = await openForm();
      type(modal, "Số điện thoại", "0912 000 001");

      expect(
        await within(modal).findByText(
          "Số điện thoại này đang là của Nguyễn Văn An (VIP)",
          undefined,
          slow
        )
      ).toBeInTheDocument();
      clickButton(modal, "Mở hồ sơ");
      expect(await screen.findByText("Chi tiết 101", undefined, slow)).toBeInTheDocument();
    });

    it("shows a refusal of the server next to its field and keeps what was typed", async () => {
      grant(ALL_GRANTS);
      server.use(
        http.post(BASE, () =>
          HttpResponse.json(
            {
              code: "CUSTOMER_EMAIL_IN_USE",
              message: "Email này đã có khách hàng sử dụng.",
              details: { field: "email", customerId: 101 }
            },
            { status: 409 }
          )
        )
      );
      const modal = await openForm();
      type(modal, "Số điện thoại", "0912000009");
      type(modal, "Họ và tên", "Phạm Dung");
      type(modal, "Email", "an@example.com");
      clickButton(modal, "Thêm khách hàng");

      expect(
        await within(modal).findByText("Email này đã có khách hàng sử dụng.", undefined, slow)
      ).toBeInTheDocument();
      expect(within(modal).getByLabelText("Họ và tên")).toHaveValue("Phạm Dung");
      // Lần kiểm trùng khi gõ đến chậm hơn nút Thêm: chờ nó xong, đừng để sang test sau
      await waitFor(
        () => expect(requests.some(({ url }) => url.pathname.endsWith("/duplicates"))).toBe(true),
        slow
      );
    });

    it("asks before throwing typed data away", async () => {
      grant(ALL_GRANTS);
      const modal = await openForm();
      type(modal, "Họ và tên", "Phạm");
      clickButton(modal, "Hủy");

      const confirm = await findModal("Đóng mà không lưu?");
      clickButton(confirm, "Tiếp tục nhập");
      expect(within(modal).getByLabelText("Họ và tên")).toHaveValue("Phạm");
    });
  });
});
