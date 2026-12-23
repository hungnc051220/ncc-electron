import { describe, expect, it } from "vitest";
import { toContentHtml } from "./contentHtml";

/*
 * GIỮ ĐỒNG BỘ với ncc-cinema-website: lib/content-html.test.ts (cùng đầu vào, cùng kết quả).
 */
describe("toContentHtml", () => {
  it("giữ nguyên mọi style như trang Tin tức: màu, highlight, cỡ chữ, bố cục ảnh", () => {
    const html =
      '<p style="text-align: center"><span style="color:rgb(230, 0, 0);background-color:yellow"><strong>P, K, T13</strong></span></p>' +
      '<p><span style="font-size: 18px; font-family: Arial; color: #ff6600">Khuyến mãi</span></p>' +
      '<img src="a.png" style="display:block;margin-left:0px;margin-right:auto;width:25%;height:auto" />' +
      '<table><tbody><tr><td colspan="2" style="border: 1px solid #fff">2D</td></tr></tbody></table>';
    expect(toContentHtml(html)).toBe(html);
  });

  it("chữ màu quá tối trên nền tối bỏ màu (hiện chữ trắng), giữ các khai báo khác", () => {
    expect(
      toContentHtml(
        '<span style="color:rgb(0, 0, 0)">từ 22 tuổi</span><span style="color: #000000; font-size: 13pt">Hỏi đáp</span>' +
          '<span style="color:windowtext">Word</span><span style="color: rgb(8, 8, 9)">LHP</span><span style="color: #000080">navy</span>'
      )
    ).toBe(
      "<span>từ 22 tuổi</span>" +
        '<span style="font-size: 13pt">Hỏi đáp</span>' +
        "<span>Word</span><span>LHP</span><span>navy</span>"
    );
  });

  it("chữ tối trên highlight sáng thì giữ; highlight sáng không có màu chữ thì tô chữ tối", () => {
    const kept = '<span style="color: black; background-color: #ffff00">vàng</span>';
    expect(toContentHtml(kept)).toBe(kept);
    expect(toContentHtml('<span style="background-color: #ffff00">vàng</span>')).toBe(
      '<span style="background-color: #ffff00; color: rgb(16, 20, 27)">vàng</span>'
    );
  });

  it("chữ trắng trên highlight sáng bỏ màu rồi tô chữ tối", () => {
    expect(
      toContentHtml('<span style="color: #ffffff; background-color: rgb(255, 255, 0)">x</span>')
    ).toBe('<span style="background-color: rgb(255, 255, 0); color: rgb(16, 20, 27)">x</span>');
  });

  it("nền bán trong suốt được trộn với nền trang trước khi tính tương phản", () => {
    const html =
      '<span style="color: rgb(255, 255, 255); background-color: rgba(220, 220, 220, 0.5)">a</span>' +
      '<span style="background-color: transparent">b</span><span style="background-color: #000000">c</span>';
    expect(toContentHtml(html)).toBe(html);
  });

  it("màu không tính được (biến CSS, tên lạ) giữ nguyên", () => {
    const html =
      '<span style="color: hsl(var(--foreground))">a</span><span style="color: var(--accent)">b</span><span style="color: crimson">c</span>';
    expect(toContentHtml(html)).toBe(html);
  });

  it("style nháy đơn chứa nháy kép vẫn ra HTML hợp lệ; null/rỗng ra chuỗi rỗng", () => {
    expect(
      toContentHtml(`<span style='font-family: "Times New Roman"; color: #000'>x</span>`)
    ).toBe('<span style="font-family: &quot;Times New Roman&quot;">x</span>');
    expect(toContentHtml(null)).toBe("");
    expect(toContentHtml(undefined)).toBe("");
  });
});
