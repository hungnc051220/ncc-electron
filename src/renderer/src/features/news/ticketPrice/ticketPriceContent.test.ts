import type { TicketPriceContent } from "@shared/types";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
  formatTicketPriceDate,
  hasTicketPriceChanges,
  parseTicketPriceDate,
  toTicketPriceHtml,
  toTicketPricePreviewDocument,
  toUpdateTicketPriceDto
} from "./ticketPriceContent";

const initial: TicketPriceContent = {
  title: "Giá vé",
  effectiveDate: "2023-06-01",
  effectiveDateSource: "legacyDefault",
  body: '<p class="ql-align-center"><img src="http://apiv2.chieuphimquocgia.com.vn/Content/Images/Master/0019105.png"></p>',
  bodyLength: 120,
  revision: "A".repeat(64),
  websitePath: "/ticket-price"
};

describe("formatTicketPriceDate / parseTicketPriceDate", () => {
  it("đổi chuỗi ngày, không qua múi giờ", () => {
    expect(formatTicketPriceDate("2023-06-01")).toBe("01/06/2023");
    expect(formatTicketPriceDate("2026-12-31")).toBe("31/12/2026");
    expect(formatTicketPriceDate("")).toBe("—");
    expect(formatTicketPriceDate("2026-12-31T00:00:00Z")).toBe("—");
  });

  it("ngày của DatePicker lưu lại đúng ngày đó", () => {
    expect(parseTicketPriceDate("2027-01-01")?.format("YYYY-MM-DD")).toBe("2027-01-01");
    expect(parseTicketPriceDate("2026-12-31")?.format("YYYY-MM-DD")).toBe("2026-12-31");
    expect(parseTicketPriceDate("abc")).toBeNull();
  });
});

describe("toTicketPriceHtml (giống website /ticket-price)", () => {
  it("bỏ style inline trừ text-align, giữ ô gộp và lớp ql-align", () => {
    expect(
      toTicketPriceHtml(
        '<table style="min-width: 75px"><tbody><tr><td colspan="2" rowspan="2" style="text-align: center; border: 1px solid red">2D</td></tr></tbody></table>' +
          '<h2><strong style="color: rgb(230, 0, 0);">Phụ thu</strong></h2><p class="ql-align-center">x</p>'
      )
    ).toBe(
      '<table><tbody><tr><td colspan="2" rowspan="2" style="text-align: center">2D</td></tr></tbody></table>' +
        '<h2><strong>Phụ thu</strong></h2><p class="ql-align-center">x</p>'
    );
  });
});

describe("toTicketPricePreviewDocument", () => {
  it("dựng trang như website: tiêu đề, ngày áp dụng, nội dung trong .ticket-price-content", () => {
    const html = toTicketPricePreviewDocument(
      "Giá vé <2027>",
      "2027-01-01",
      '<p style="color:red;text-align:center">A</p>'
    );

    expect(html).toContain('<h1 class="page-title">Giá vé &lt;2027&gt;</h1>');
    expect(html).toContain("<p>(Áp dụng từ ngày 01/01/2027)</p>");
    expect(html).toContain(
      '<div class="ticket-price-content"><p style="text-align: center">A</p></div>'
    );
    expect(html).toContain(".ticket-price-content td{border:1px solid");
  });
});

describe("toUpdateTicketPriceDto", () => {
  it("mở rồi lưu không đổi: chỉ có revision", () => {
    const dto = toUpdateTicketPriceDto(
      initial,
      { title: "Giá vé", effectiveDate: dayjs("2023-06-01") },
      undefined
    );
    expect(dto).toEqual({ revision: initial.revision });
    expect(hasTicketPriceChanges(dto)).toBe(false);
  });

  it("chỉ gửi trường đổi; nội dung chưa sửa thì không gửi (giữ HTML cũ)", () => {
    expect(
      toUpdateTicketPriceDto(
        initial,
        { title: " Giá vé 2027 ", effectiveDate: dayjs("2027-01-01") },
        undefined
      )
    ).toEqual({ revision: initial.revision, title: "Giá vé 2027", effectiveDate: "2027-01-01" });
    expect(
      toUpdateTicketPriceDto(
        initial,
        { title: "Giá vé", effectiveDate: dayjs("2023-06-01") },
        "<p>Mới</p>"
      )
    ).toEqual({ revision: initial.revision, body: "<p>Mới</p>" });
  });
});
