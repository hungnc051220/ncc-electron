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
  it("bỏ style inline trừ text-align và màu, giữ ô gộp và lớp ql-align", () => {
    expect(
      toTicketPriceHtml(
        '<table style="min-width: 75px"><tbody><tr><td colspan="2" rowspan="2" style="text-align: center; border: 1px solid red">2D</td></tr></tbody></table>' +
          '<h2><strong style="color: rgb(230, 0, 0);">Phụ thu</strong></h2><p class="ql-align-center">x</p>'
      )
    ).toBe(
      '<table><tbody><tr><td colspan="2" rowspan="2" style="text-align: center">2D</td></tr></tbody></table>' +
        '<h2><strong style="color: rgb(230, 0, 0)">Phụ thu</strong></h2><p class="ql-align-center">x</p>'
    );
  });

  it("giữ độ rộng và căn lề của ảnh, bỏ phần còn lại (ảnh 25% căn trái)", () => {
    expect(
      toTicketPriceHtml(
        '<img src="https://res.anvui.vn/a.png" alt="" style="display:block;margin-left:0px;margin-right:auto;width:25%;height:auto;border:2px solid red" />'
      )
    ).toBe(
      '<img src="https://res.anvui.vn/a.png" alt="" style="display: block; margin-left: 0px; margin-right: auto; width: 25%; height: auto" />'
    );
  });

  it("giữ bố cục khung ảnh có chú thích và chữ bao quanh; chú thích chỉ giữ text-align", () => {
    const html =
      '<span data-ncc-figure="" style="float: left; margin: 4px 16px 8px 0; width: 320px; max-width: 100%">' +
      '<img src="a.png" width="320" style="display: block; width: 100%; height: auto">' +
      '<span data-ncc-caption="" style="display: block; font-style: italic; text-align: center">Bảng giá</span></span>';
    expect(toTicketPriceHtml(html)).toBe(
      '<span data-ncc-figure="" style="float: left; margin: 4px 16px 8px 0; width: 320px; max-width: 100%">' +
        '<img src="a.png" width="320" style="display: block; width: 100%; height: auto">' +
        '<span data-ncc-caption="" style="text-align: center">Bảng giá</span></span>'
    );
  });

  it("chỉ ảnh mới giữ bố cục; giá trị bố cục lạ trên ảnh bị bỏ", () => {
    expect(toTicketPriceHtml('<p style="width: 25%; float: left">x</p>')).toBe("<p>x</p>");
    expect(
      toTicketPriceHtml(
        '<img src="a.png" style="width: calc(100% - 1px); margin: expression(alert(1)); float: inherit; position: fixed">'
      )
    ).toBe('<img src="a.png">');
  });

  it("giữ highlight; chữ màu quá tối bỏ màu; trên highlight sáng thì giữ", () => {
    expect(
      toTicketPriceHtml(
        '<span style="color:rgb(230, 0, 0);background-color:yellow"><strong>P, K, T13</strong></span>' +
          '<span style="color:rgb(0, 0, 0)">từ 22 tuổi</span><span style="color:rgb(2, 8, 23)">thẻ U22</span>' +
          '<span style="color: #000080">navy</span><span style="color: black; background-color: #ffff00">vàng</span>'
      )
    ).toBe(
      '<span style="color: rgb(230, 0, 0); background-color: yellow"><strong>P, K, T13</strong></span>' +
        "<span>từ 22 tuổi</span><span>thẻ U22</span><span>navy</span>" +
        '<span style="color: black; background-color: #ffff00">vàng</span>'
    );
  });

  it("highlight sáng mà chữ không có màu riêng thì tô chữ tối; nền tối hoặc trong suốt thì không", () => {
    expect(toTicketPriceHtml('<span style="background-color: #ffff00">vàng</span>')).toBe(
      '<span style="background-color: #ffff00; color: rgb(16, 20, 27)">vàng</span>'
    );
    const html =
      '<span style="background-color: rgb(230, 0, 0)">đỏ</span><span style="background-color: rgba(255, 255, 0, 0.2)">mờ</span>';
    expect(toTicketPriceHtml(html)).toBe(html);
  });

  it("vẫn bỏ cỡ chữ, phông, giãn dòng và giá trị màu lạ", () => {
    expect(
      toTicketPriceHtml(
        '<span style="font-size: 20px; font-family: Arial; line-height: 2; color: url(x); background-color: expression(alert(1))">x</span>'
      )
    ).toBe("<span>x</span>");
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
      '<div class="ticket-price-content"><p style="color: red; text-align: center">A</p></div>'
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
