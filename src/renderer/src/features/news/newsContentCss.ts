/**
 * CSS nội dung bài viết của Website NCC, dùng cho trang Xem trước.
 *
 * GIỮ ĐỒNG BỘ với `app/news-content.css` của repo ncc-cinema-website: website hiển thị `News.Full` trong
 * `div.news-content` với đúng các quy tắc này, nên xem trước giống website. Sửa một bên thì sửa cả bên kia.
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
