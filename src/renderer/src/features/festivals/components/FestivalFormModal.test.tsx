import { initApi } from "@renderer/api/client";
import { queryClient } from "@renderer/lib/queryClient";
import { useAuthStore } from "@renderer/store/auth.store";
import { server } from "@renderer/test/msw/server";
import type { FestivalDetail } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { App, ConfigProvider } from "antd";
import { http, HttpResponse } from "msw";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { FestivalPermissions } from "../festival.utils";
import FestivalFormModal from "./FestivalFormModal";

vi.mock("@renderer/socket/socket", () => ({
  connectSocket: vi.fn(),
  disconnectSocket: vi.fn()
}));

const API = "http://festival-form.test";
const BASE = `${API}/api/pos/festivals`;
const UPLOAD = `${API}/api/pos/v1/attachments/admin/upload`;
const STORED_BANNER =
  "https://res.anvui.vn/dwi5f2bje/image/upload/v1/attachments_ncc/admin/old.png";
const UPLOADED_BANNER =
  "https://res.anvui.vn/dwi5f2bje/image/upload/v2/attachments_ncc/admin/new.png";

const DETAIL: FestivalDetail = {
  id: 7,
  name: "LHP Châu Âu 2026",
  description: null,
  bannerUrl: STORED_BANNER,
  startDate: "2026-12-10",
  endDate: "2026-12-20",
  displayFrom: "2026-12-06",
  displayTo: "2026-12-22",
  displayStartAt: "2026-12-06T00:00:00+07:00",
  displayEndAt: "2026-12-23T00:00:00+07:00",
  isPublished: false,
  displayOrder: 2,
  version: 3,
  eventStatus: "UPCOMING",
  displayStatus: "UNPUBLISHED",
  filmCount: 0,
  publishedFilmCount: 0,
  invalidFilmCount: 0,
  createdOnUtc: "2026-12-01T03:00:00.000Z",
  createdBy: "admin",
  updatedOnUtc: null,
  updatedBy: null,
  films: []
};

const FULL: FestivalPermissions = {
  canRead: true,
  canCreate: true,
  canUpdate: true,
  canApprove: true,
  canConfigure: true,
  canDelete: true
};

let putBodies: unknown[];

const renderForm = (permissions: FestivalPermissions = FULL, festivalId: number | null = 7) => {
  const onClose = vi.fn();
  render(
    <QueryClientProvider client={queryClient}>
      <ConfigProvider theme={{ token: { motion: false } }}>
        <App>
          <FestivalFormModal
            open
            festivalId={festivalId}
            permissions={permissions}
            onClose={onClose}
          />
        </App>
      </ConfigProvider>
    </QueryClientProvider>
  );
  return { onClose };
};

const dialog = async () => {
  const title = await screen.findByText(/Liên hoan phim/, { selector: ".ant-modal-title" });
  return title.closest<HTMLElement>(".ant-modal")!;
};

const fileInput = (root: HTMLElement) =>
  within(root)
    .getByTestId("festival-banner-upload")
    .querySelector<HTMLInputElement>("input[type=file]")!;

const pick = (root: HTMLElement, file: File) =>
  fireEvent.change(fileInput(root), { target: { files: [file] } });

const png = (size = 128, name = "banner.png", type = "image/png") => {
  const file = new File([new Uint8Array(Math.min(size, 16))], name, { type });
  Object.defineProperty(file, "size", { value: size });
  return file;
};

const saveButton = (root: HTMLElement) => within(root).getByText("Lưu thay đổi").closest("button")!;

const slow = { timeout: 4000 };

beforeEach(async () => {
  await initApi(API);
  useAuthStore.getState().login("staff-token", "staff-refresh", 12);
  putBodies = [];
  server.use(
    http.get(`${BASE}/7`, () => HttpResponse.json(DETAIL)),
    http.put(`${BASE}/7`, async ({ request }) => {
      putBodies.push(await request.json());
      return HttpResponse.json({ ...DETAIL, version: 4 });
    })
  );
});

afterEach(() => {
  server.events.removeAllListeners();
});

describe("FestivalFormModal (Phase 2)", { timeout: 30_000 }, () => {
  it("has two groups, no banner URL input, no display order input and a plain Công khai label", async () => {
    renderForm();
    const root = await dialog();
    await within(root).findByDisplayValue("LHP Châu Âu 2026", {}, slow);

    const sections = root.querySelectorAll("section[aria-label]");
    expect(Array.from(sections).map((section) => section.getAttribute("aria-label"))).toEqual([
      "Thông tin sự kiện",
      "Danh sách phim (0)"
    ]);
    expect(within(root).queryByLabelText("Đường dẫn ảnh banner")).not.toBeInTheDocument();
    expect(within(root).queryByPlaceholderText("https://...")).not.toBeInTheDocument();
    expect(within(root).queryByText("Thứ tự hiển thị")).not.toBeInTheDocument();
    expect(root.querySelector(".ant-input-number")).toBeNull();
    expect(within(root).queryByText("Hiển thị trên website")).not.toBeInTheDocument();
    expect(within(root).queryByText(/Trạng thái sau khi lưu/)).not.toBeInTheDocument();

    // Upload button is named by its action (not by the "Ảnh banner" form label).
    expect(within(root).getByRole("button", { name: /Đổi ảnh/ })).toBeInTheDocument();
    const publish = within(root).getByRole("switch", { name: "Công khai" });
    expect(publish).not.toBeChecked();
    expect(publish.textContent).toBe("");
    // Existing stored banner still displays.
    expect(within(root).getByAltText("Ảnh banner Liên hoan phim")).toHaveAttribute(
      "src",
      STORED_BANNER
    );
  });

  it("rejects wrong type and oversize files without calling the upload API", async () => {
    const uploads = vi.fn();
    server.use(http.post(UPLOAD, () => uploads()));
    renderForm();
    const root = await dialog();
    await within(root).findByDisplayValue("LHP Châu Âu 2026", {}, slow);

    pick(root, png(128, "anim.gif", "image/gif"));
    expect(await within(root).findByText("Ảnh banner phải là JPG, PNG hoặc WebP")).toBeVisible();
    pick(root, png(5 * 1024 * 1024 + 1));
    expect(await within(root).findByText("Ảnh banner phải nhỏ hơn hoặc bằng 5 MB")).toBeVisible();
    expect(uploads).not.toHaveBeenCalled();
    expect(within(root).getByAltText("Ảnh banner Liên hoan phim")).toHaveAttribute(
      "src",
      STORED_BANNER
    );
  });

  it("shows loading, blocks saving while uploading and saves only the returned URL", async () => {
    let release: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    server.use(
      http.post(UPLOAD, async () => {
        await gate;
        return HttpResponse.json(UPLOADED_BANNER);
      })
    );
    renderForm();
    const root = await dialog();
    await within(root).findByDisplayValue("LHP Châu Âu 2026", {}, slow);

    pick(root, png());
    expect(await within(root).findByText("Đang tải ảnh lên…", {}, slow)).toBeVisible();
    expect(saveButton(root)).toBeDisabled();
    fireEvent.click(saveButton(root));
    release();

    await waitFor(
      () =>
        expect(within(root).getByAltText("Ảnh banner Liên hoan phim")).toHaveAttribute(
          "src",
          UPLOADED_BANNER
        ),
      slow
    );
    expect(putBodies).toHaveLength(0);
    await waitFor(() => expect(saveButton(root)).not.toBeDisabled());
    fireEvent.click(saveButton(root));
    fireEvent.click(saveButton(root));

    await waitFor(() => expect(putBodies).toHaveLength(1), slow);
    // The second click of the double submit never reaches the backend.
    await new Promise((resolve) => setTimeout(resolve, 300));
    expect(putBodies).toHaveLength(1);
    expect(putBodies[0]).toMatchObject({ bannerUrl: UPLOADED_BANNER, version: 3 });
    expect(putBodies[0]).not.toHaveProperty("displayOrder");
  });

  it("keeps the old banner on an upload error and can remove the banner", async () => {
    server.use(
      http.post(UPLOAD, () => HttpResponse.json({ message: "Upload thất bại" }, { status: 400 }))
    );
    renderForm();
    const root = await dialog();
    await within(root).findByDisplayValue("LHP Châu Âu 2026", {}, slow);

    pick(root, png());
    expect(await within(root).findByText(/^Tải ảnh banner thất bại/, {}, slow)).toBeInTheDocument();
    expect(within(root).getByAltText("Ảnh banner Liên hoan phim")).toHaveAttribute(
      "src",
      STORED_BANNER
    );

    fireEvent.click(within(root).getByText("Gỡ ảnh").closest("button")!);
    expect(within(root).queryByAltText("Ảnh banner Liên hoan phim")).not.toBeInTheDocument();
    expect(within(root).getByText("Chưa có ảnh banner")).toBeInTheDocument();
    fireEvent.click(saveButton(root));

    await waitFor(() => expect(putBodies).toHaveLength(1), slow);
    expect(putBodies[0]).toMatchObject({ bannerUrl: null });
  });

  it("locks the switch and the banner without approve/update permission", async () => {
    renderForm({ ...FULL, canUpdate: false, canApprove: false });
    const root = await dialog();
    await within(root).findByDisplayValue("LHP Châu Âu 2026", {}, slow);

    expect(within(root).getByRole("switch", { name: "Công khai" })).toBeDisabled();
    expect(within(root).getByText("Cần quyền “Duyệt” để đổi.")).toBeInTheDocument();
    expect(within(root).queryByText("Đổi ảnh")).not.toBeInTheDocument();
    expect(fileInput(root)).toBeNull();
  });
});
