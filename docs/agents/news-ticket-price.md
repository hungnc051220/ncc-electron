# Tab "Giá vé" của Danh sách bài viết

Quản lý danh sách → Danh sách bài viết → tab thứ 9 **"Giá vé"** (sau 8 tab bài viết, giữ nguyên). Thay màn "Quản lý vé bán → Giá vé" của website-admin cũ. Đây là **nội dung trang Giá vé của website** (`/ticket-price`), không phải bảng giá bán: không ảnh hưởng Danh sách giá vé, phụ thu, U22, bán vé.

Backend: NestJS V3 `GET/PUT api/pos/news/ticket-price` (dữ liệu `dbo.Topic` Id 12, ngày áp dụng trong `dbo.Setting`). Chi tiết dữ liệu, quy tắc lưu, cache website và kiểm thử Backend: repo `legacy-ncc-online-api-nestjs`, `docs/agents/news-management/ticket-price-content.md`.

## Màn hình

| Phần | Mô tả | Mã nguồn |
| --- | --- | --- |
| Tab Giá vé | Một dòng cố định: Tiêu đề, Ngày áp dụng, trang `/ticket-price`, nút Xem trước / Chỉnh sửa. Lưu ý "Nội dung chỉ dùng để công bố thông tin, không ảnh hưởng đến giá vé thực tế khi bán vé." Không có Thêm bài viết, tìm kiếm, lọc, công khai/ẩn, phân trang; khi đang ở tab này màn không gọi danh sách `api/pos/news` | `features/news/ticketPrice/TicketPriceTab.tsx`, `NewsListPage.tsx` |
| Trang sửa | Toàn trang `#/news/ticket-price/edit` (đường tĩnh, đứng trước `/news/:id`): Tiêu đề, Ngày áp dụng (`DD/MM/YYYY`), Nội dung (trình soạn Tiptap của bài viết: bảng, gộp/tách ô, ảnh tải lên/kéo thả/dán, căn lề ảnh, liên kết, tìm & thay, HTML, toàn màn hình). Nút Xem trước, Hủy, Lưu thông tin. Không có ảnh đại diện, SEO, nhóm, thứ tự, công khai | `features/news/ticketPrice/TicketPriceEditorPage.tsx` |
| Xem trước | Trang dựng như `/ticket-price` của website: tiêu đề giữa, "(Áp dụng từ ngày …)", nội dung trong `.ticket-price-content`. Bỏ style inline trừ `text-align` và dùng CSS bảng **giống hệt website** (giữ đồng bộ với `app/ticket-price-content.css` và `app/(root)/ticket-price/ticket-price-content.ts` của repo website) | `features/news/ticketPrice/ticketPriceContent.ts` |
| Lịch sử hoạt động | Model `TicketPriceContent`: "Nội dung Giá vé", tiêu đề và ngày trước → sau, "Nội dung: Đã chỉnh sửa nội dung" | `accessHistory.registry.ts` ([access-history.md](access-history.md)) |

Quy tắc lưu phía POS:

- Chỉ gửi trường đã đổi. Nội dung chỉ gửi khi người dùng đã sửa trong trình soạn (giữ nguyên HTML cũ). Mở rồi lưu không đổi: "Không có thay đổi để lưu.", không gọi API.
- Chờ ảnh tải xong mới lưu; nội dung rỗng hoặc vượt 20 MB bị chặn trước khi gửi.
- `409 NEWS_CHANGED` (người khác vừa lưu, hoặc website-admin cũ): hỏi Tải lại / Ở lại.
- Rời trang khi chưa lưu: hỏi xác nhận. Lưu xong quay về tab Giá vé.
- Quyền dùng key `news`: xem (`access`/`list`/`view`), Chỉnh sửa cần `update`. Thiếu quyền: ẩn nút, trang sửa báo 403; Backend kiểm tra lại.
- Hiển thị: từ 23/12/2026 trang Giá vé của website hiển thị như mọi trang nội dung khác (bài viết, Giới thiệu, Chính sách, U22, Hỏi đáp): giữ nguyên style của trình soạn (màu, highlight, cỡ chữ, căn lề, kích thước ảnh), chỉ chỉnh màu cho nền tối. Chữ quá tối hiện trắng; highlight sáng không có màu chữ thì tô chữ tối. Xem trước dùng chung `contentHtml.ts` + `NEWS_CONTENT_CSS` với Xem trước bài viết, đồng bộ với `lib/content-html.ts` + `app/news-content.css` của website (`docs/agents/content-html.md` bên repo website). Bộ lọc riêng `toTicketPriceHtml` và dòng ghi chú trên ô Nội dung đã bỏ.

## Kiểm thử

- Vitest: `contentHtml.test.ts` (cùng đầu vào/kết quả với website), `ticketPrice/ticketPriceContent.test.ts`, `NewsPages.test.tsx` (9 tab; tab Giá vé không gọi danh sách News; xem trước; lưu chỉ trường đổi; mở rồi lưu không gọi API; 409; quyền), `accessHistory.domain.test.ts`.
- E2E Electron thật + Backend local trên DB DEV: `e2e/electron/ticket-price-content.spec.ts` (hướng dẫn chạy ở đầu file). 23/12/2026: 7/7 PASS — 9 tab đúng thứ tự, tab Giá vé ở 1024×768 / 1366×768 / 1920×1080 không tràn ngang (sáng và tối), xem trước, mở rồi lưu không gửi PUT, sửa tiêu đề + ngày + chèn bảng 2×3 gộp ô + ảnh tải lên Cloudinary rồi lưu (Backend, `GetGiaVe`, webhook `pricing.updated` đúng), Lịch sử hoạt động, quyền chỉ xem.
- Toàn bộ `vitest run` trên máy QA (Admin-PC) có ≈85 ca timeout 5 s ở các màn khác (đơn hàng, SmartPOS, cài đặt…), danh sách khác nhau giữa các lượt và giống khi chạy trên `develop` gốc: không do thay đổi này. Các bộ news / Lịch sử hoạt động PASS.
