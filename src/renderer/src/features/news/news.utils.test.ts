import type { NewsDetail, PermissionAction } from "@shared/types";
import { AxiosError, AxiosHeaders } from "axios";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import { NEWS_CONTENT_CSS } from "./newsContentCss";
import {
  checkNewsPayloadSize,
  classifyNewsError,
  formatNewsDateTime,
  hasUpdateChanges,
  hasVisibleContent,
  resolveNewsPermissions,
  toCreateNewsDto,
  toFormValues,
  toPreviewDocument,
  toUpdateNewsDto,
  validateNewsImageFile
} from "./news.utils";

const DETAIL: NewsDetail = {
  id: 9618,
  title: "Ưu đãi tháng 12 ",
  zoneId: 7,
  zoneName: "Khuyến mãi",
  zoneDeleted: false,
  tab: "promotion",
  published: true,
  startDate: "2026-12-01T00:00:00.1234567",
  endDate: "2026-12-31T00:00:00",
  createdOn: "2026-11-30T09:00:00",
  orderNo: null,
  isHot: false,
  isFocus: true,
  coverUrl: "http://old.example/Content/Images/Thumbs/0012.jpeg",
  coverSource: "LEGACY_PICTURE",
  publicList: "DATED",
  websiteStatus: "VISIBLE",
  hideEffective: true,
  short: "Mô tả",
  full: '<table><tr><td style="font-family:Arial">Bảng giá</td></tr></table>',
  allowComments: false,
  metaKeywords: null,
  metaDescription: "",
  metaTitle: null,
  galleryUrls: [],
  languageId: 2,
  viewCount: 120,
  commentCount: 3,
  revision: "A".repeat(64)
};

const axiosError = (status: number, data: unknown) =>
  new AxiosError("Request failed", String(status), undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data
  });

describe("resolveNewsPermissions", () => {
  it("reads only the `news` key and fails closed", () => {
    // Arrange
    const inputActions = new Set<PermissionAction>(["list", "approve"]);
    const can = (key: string, action: PermissionAction) =>
      key === "news" && inputActions.has(action);

    // Act
    const actual = resolveNewsPermissions(can);

    // Assert
    expect(actual).toEqual({ canRead: true, canCreate: false, canUpdate: false, canApprove: true });
    expect(resolveNewsPermissions(() => false).canRead).toBe(false);
  });
});

describe("formatNewsDateTime", () => {
  it("formats the Vietnam wall clock without shifting the zone", () => {
    expect(formatNewsDateTime("2026-12-10T09:30:00.1234567")).toBe("09:30 10/12/2026");
    expect(formatNewsDateTime(null)).toBe("—");
  });
});

describe("hasVisibleContent", () => {
  it.each([
    ["<p><br></p>", false],
    ["<p>&nbsp;</p>", false],
    ["<p>a</p>", true],
    ['<p><img src="https://res.anvui.vn/a.png"></p>', true]
  ])("%s → %s", (inputHtml, expected) => {
    expect(hasVisibleContent(inputHtml)).toBe(expected);
  });
});

describe("toUpdateNewsDto", () => {
  const images = { coverImageUrl: undefined, galleryUrls: [] };

  it("sends only the revision when nothing changed (legacy spaces, dates, HTML kept)", () => {
    // Arrange
    const inputValues = toFormValues(DETAIL);

    // Act
    const actual = toUpdateNewsDto(DETAIL, inputValues, { images, galleryZoneId: 1 });

    // Assert
    expect(actual).toEqual({ revision: DETAIL.revision });
    expect(hasUpdateChanges(actual)).toBe(false);
  });

  it("sends the changed fields, the edited content and the removed cover", () => {
    // Arrange
    const inputValues = {
      ...toFormValues(DETAIL),
      title: "Ưu đãi mới",
      startDate: dayjs("2027-01-15T23:59:00")
    };

    // Act
    const actual = toUpdateNewsDto(DETAIL, inputValues, {
      full: "<p>Nội dung mới</p>",
      images: { coverImageUrl: null, galleryUrls: [] },
      galleryZoneId: 1
    });

    // Assert
    expect(actual).toEqual({
      revision: DETAIL.revision,
      title: "Ưu đãi mới",
      startDate: "2027-01-15T23:59:00",
      full: "<p>Nội dung mới</p>",
      coverImageUrl: null
    });
  });

  it("sends the gallery only for the gallery zone", () => {
    const inputImages = { coverImageUrl: undefined, galleryUrls: ["https://res.anvui.vn/1.png"] };
    expect(
      toUpdateNewsDto(DETAIL, toFormValues(DETAIL), { images: inputImages, galleryZoneId: 1 })
        .galleryUrls
    ).toBeUndefined();
    expect(
      toUpdateNewsDto(
        DETAIL,
        { ...toFormValues(DETAIL), zoneId: 1 },
        { images: inputImages, galleryZoneId: 1 }
      ).galleryUrls
    ).toEqual(["https://res.anvui.vn/1.png"]);
  });
});

describe("toCreateNewsDto", () => {
  it("trims, keeps the display time as Vietnam wall clock and sends no removed field", () => {
    const actual = toCreateNewsDto(
      {
        ...toFormValues(DETAIL),
        title: "  Bài mới ",
        zoneId: 3,
        startDate: dayjs("2026-12-08T08:00:00"),
        published: false
      },
      "<p>a</p>",
      { coverImageUrl: "https://res.anvui.vn/c.png", galleryUrls: ["x"] },
      1
    );
    expect(actual).toMatchObject({
      title: "Bài mới",
      zoneId: 3,
      startDate: "2026-12-08T08:00:00",
      published: false,
      coverImageUrl: "https://res.anvui.vn/c.png"
    });
    expect(actual).not.toHaveProperty("galleryUrls");
    for (const removed of ["endDate", "orderNo", "isFocus", "allowComments", "metaTitle"]) {
      expect(actual).not.toHaveProperty(removed);
    }
  });
});

describe("checkNewsPayloadSize", () => {
  it("refuses content over the column limit and bodies over 20 MB before sending", () => {
    expect(
      checkNewsPayloadSize({ revision: "x", full: "a".repeat(11) }, { fullMaxChars: 10 })
    ).toMatch(/quá dài/);
    expect(
      checkNewsPayloadSize(
        { revision: "x", full: "ả".repeat(7_000_000) },
        { fullMaxChars: 8_000_000 }
      )
    ).toMatch(/20 MB/);
    expect(
      checkNewsPayloadSize({ revision: "x", full: "<p>a</p>" }, { fullMaxChars: 10 })
    ).toBeNull();
  });
});

describe("validateNewsImageFile", () => {
  it("accepts JPG/PNG/WebP/GIF up to the limit", () => {
    expect(validateNewsImageFile({ type: "image/gif", size: 10 })).toBeNull();
    expect(validateNewsImageFile({ type: "image/svg+xml", size: 10 })).toMatch(/JPG/);
    expect(validateNewsImageFile({ type: "image/png", size: 5 * 1024 * 1024 + 1 })).toMatch(/5 MB/);
  });
});

describe("classifyNewsError", () => {
  it("maps the backend codes", () => {
    expect(
      classifyNewsError(axiosError(409, { code: "NEWS_CHANGED", message: "đổi" }), "x").kind
    ).toBe("changed");
    expect(
      classifyNewsError(
        axiosError(400, { code: "NEWS_INVALID", message: "Ngày", details: { field: "startDate" } }),
        "x"
      )
    ).toEqual({ kind: "invalid", field: "startDate", message: "Ngày" });
    expect(
      classifyNewsError(
        axiosError(409, { code: "NEWS_COVER_IMAGE_WRITE_DISABLED", message: "m" }),
        "x"
      ).kind
    ).toBe("coverDisabled");
    expect(classifyNewsError(axiosError(404, {}), "x").kind).toBe("notFound");
    expect(classifyNewsError(axiosError(403, {}), "x").message).toMatch(/không có quyền/);
  });
});

describe("toPreviewDocument", () => {
  it("shows the article in the NCC website font (embedded, preview only)", () => {
    const inputHtml = "<p>Xin chào Việt Nam</p>";

    const actual = toPreviewDocument("Tiêu đề", inputHtml);

    expect(actual).toContain('font-family:"NCC Website Montserrat"');
    expect(actual).toMatch(/@font-face\{[^}]*src:url\(data:font\/woff2;base64,/);
    expect(actual).toContain(`<div class="news-content">${inputHtml}</div>`);
  });

  it("styles the content with the website content CSS and shows the title like the website", () => {
    const actual = toPreviewDocument("Tin <mới>", "<ul><li><p>Một</p></li></ul>");

    expect(actual).toContain(NEWS_CONTENT_CSS);
    expect(actual).toContain('<h2 class="page-title">Tin &lt;mới&gt;</h2>');
    expect(actual).not.toContain("ql-editor");
  });

  it("adjusts colors for the dark website like every content page (black text shows white)", () => {
    const actual = toPreviewDocument(
      "Hỏi đáp",
      '<p><span style="color: #000000; font-size: 13pt">A</span><span style="color: #ff6600">B</span></p>'
    );

    expect(actual).toContain(
      '<div class="news-content"><p><span style="font-size: 13pt">A</span><span style="color: #ff6600">B</span></p></div>'
    );
  });
});
