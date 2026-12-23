/**
 * CSS nội dung bài viết của Website NCC, dùng cho trang Xem trước.
 *
 * GIỮ ĐỒNG BỘ với `app/news-content.css` của repo ncc-cinema-website: MỌI trang nội dung của website (bài viết các tab,
 * Giới thiệu, Chính sách, U22, Hỏi đáp, Giá vé) hiển thị trong `div.news-content` với đúng các quy tắc này (HTML qua
 * `toContentHtml`), nên xem trước giống website. Sửa một bên thì sửa cả bên kia.
 * Lớp `ql-align-*`/`ql-indent-*` là dữ liệu của bài cũ soạn bằng Quill.
 */
export const NEWS_CONTENT_CSS = `
.news-content{line-height:1.42;text-align:justify;white-space:pre-wrap;overflow-wrap:break-word}
.news-content ul,.news-content ol{padding-left:1.5em}
.news-content ul{list-style:disc}
.news-content ol{list-style:decimal}
.news-content a{text-decoration:underline;text-underline-offset:2px}
.news-content img{margin:0 auto}
.news-content hr{margin:.75em 0}
.news-content::after{content:"";display:table;clear:both}
.news-content [data-ncc-caption]{display:block;margin-top:6px;font-size:.875em;font-style:italic;text-align:center;opacity:.85}
.news-content table{display:block;width:max-content;max-width:100%;margin:.75em auto;overflow-x:auto;white-space:normal}
.news-content th,.news-content td{border:1px solid hsl(217.2 32.6% 40%);padding:.5em .75em;vertical-align:middle}
.news-content th{font-weight:700}
.news-content th>p,.news-content td>p{margin:0}
.news-content .ql-align-center{text-align:center}
.news-content .ql-align-right{text-align:right}
.news-content .ql-align-justify{text-align:justify}
.news-content .ql-indent-1{padding-left:3em}
.news-content .ql-indent-2{padding-left:6em}
.news-content .ql-indent-3{padding-left:9em}
.news-content .ql-indent-4{padding-left:12em}
.news-content .ql-indent-5{padding-left:15em}
.news-content .ql-indent-6{padding-left:18em}
.news-content .ql-indent-7{padding-left:21em}
.news-content .ql-indent-8{padding-left:24em}
@media screen and (max-width:1268px){.news-content .ql-indent-8{padding-left:0}}
`;
