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

  it("highlight ghi color: inherit (Tiptap Highlight) vẫn được tô chữ tối; <mark> không style giữ nguyên", () => {
    expect(
      toContentHtml(
        '<mark data-color="#fef08a" style="background-color: #fef08a; color: inherit">x</mark>'
      )
    ).toBe(
      '<mark data-color="#fef08a" style="background-color: #fef08a; color: inherit; color: rgb(16, 20, 27)">x</mark>'
    );
    const mark = '<mark>a<span style="color: #000">b</span></mark>';
    expect(toContentHtml(mark)).toBe(mark);
  });

  it("nền viết gộp (background) và bgcolor của ô bảng: chữ đen trên nền sáng giữ nguyên", () => {
    const html =
      '<span style="background: yellow; color: black">Lưu ý</span>' +
      '<table><tbody><tr><td bgcolor="#ffffff"><span style="color:#000">90.000</span></td></tr></tbody></table>' +
      '<p style="background:#FFF2CC"><span style="color: rgb(0, 0, 0)">Word</span></p>';
    const actual = toContentHtml(html);
    expect(actual).toContain('<span style="background: yellow; color: black">Lưu ý</span>');
    expect(actual).toContain(
      '<td style="color: rgb(16, 20, 27)" bgcolor="#ffffff"><span style="color:#000">90.000</span></td>'
    );
    expect(actual).toContain(
      '<p style="background:#FFF2CC; color: rgb(16, 20, 27)"><span style="color: rgb(0, 0, 0)">Word</span></p>'
    );
  });

  it("theo nền của thẻ cha: chữ đen trong highlight giữ nguyên, ra khỏi thẻ cha thì bỏ màu", () => {
    expect(
      toContentHtml(
        '<span style="background-color: yellow"><span style="color: #000">trong</span></span><span style="color: #000">ngoài</span>'
      )
    ).toBe(
      '<span style="background-color: yellow; color: rgb(16, 20, 27)"><span style="color: #000">trong</span></span><span>ngoài</span>'
    );
  });

  it("nền không tính được (ảnh nền, gradient, biến CSS): không đụng tới màu chữ bên trong", () => {
    const html =
      '<div style="background: url(x.png) no-repeat"><span style="color:#000">a</span></div>' +
      '<div style="background-image: linear-gradient(#fff, #eee)"><p style="color: black">b</p></div>' +
      '<div style="background-color: var(--card)"><span style="color: #000">c</span></div>';
    expect(toContentHtml(html)).toBe(html);
  });

  it("tách khai báo không cắt trong ngoặc (data URL có dấu chấm phẩy)", () => {
    expect(
      toContentHtml(
        '<span style="color: #000; cursor: url(data:image/png;base64,AAA), auto">x</span>'
      )
    ).toBe('<span style="cursor: url(data:image/png;base64,AAA), auto">x</span>');
  });

  it("style có &quot; (Word, trình duyệt): giữ nguyên font-family, chỉ bỏ màu", () => {
    expect(
      toContentHtml(
        '<span style="font-family: &quot;Times New Roman&quot;, serif; color: rgb(0, 0, 0);">x</span>' +
          '<span style="font-family: &#39;Arial&#39;; color: #000">y</span>'
      )
    ).toBe(
      '<span style="font-family: &quot;Times New Roman&quot;, serif">x</span>' +
        "<span style=\"font-family: 'Arial'\">y</span>"
    );
  });

  it("comment HTML (Word) giữ nguyên và không làm sai nền của các thẻ phía sau", () => {
    expect(
      toContentHtml(
        '<!--[if gte mso]><span style="background:yellow"><![endif]--><span style="color:#000">x</span>'
      )
    ).toBe('<!--[if gte mso]><span style="background:yellow"><![endif]--><span>x</span>');
  });

  it("mô phỏng trình duyệt tự đóng thẻ: <p> trước bảng, <li>/<td>/<tr> không có thẻ đóng", () => {
    expect(
      toContentHtml(
        '<p style="background:#fff">a<table><tbody><tr><td><span style="color:#000">x</span></td></tr></tbody></table>'
      )
    ).toBe(
      '<p style="background:#fff; color: rgb(16, 20, 27)">a<table><tbody><tr><td><span>x</span></td></tr></tbody></table>'
    );
    expect(
      toContentHtml('<ul><li style="background:yellow">a<li><span style="color:#000">b</span></ul>')
    ).toBe('<ul><li style="background:yellow; color: rgb(16, 20, 27)">a<li><span>b</span></ul>');
    expect(
      toContentHtml(
        '<table><tr><td bgcolor="#ffffff">a<td><span style="color:#000">b</span></table>'
      )
    ).toBe(
      '<table><tr><td style="color: rgb(16, 20, 27)" bgcolor="#ffffff">a<td><span>b</span></table>'
    );
    expect(
      toContentHtml(
        '<table><tbody><tr style="background:#fff"><td>a<tr><td><span style="color:#000">b</span></table>'
      )
    ).toBe(
      '<table><tbody><tr style="background:#fff; color: rgb(16, 20, 27)"><td>a<tr><td><span>b</span></table>'
    );
  });

  it("bảng/danh sách lồng nhau không bị đóng nhầm: chữ đen trong ô nền trắng giữ nguyên", () => {
    const html =
      '<table><tr><td style="background:#fff; color: #000"><table><tr><td><span style="color:#000">x</span></td></tr></table></td></tr></table>' +
      '<ul><li style="background:#fff; color:#000"><ul><li><span style="color:#000">y</span></li></ul></li></ul>';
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
