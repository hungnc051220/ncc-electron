# Quản lý phân chia doanh thu

Nghiệp vụ, API và các điểm chờ NCC quyết định: repo backend, `docs/agents/revenue-sharing-2027.md`.

- Màn `/revenue-sharing` (`src/renderer/src/features/revenueSharing`), tab "Phân chia doanh thu" đọc `POST /api/reports/revenue-sharing/by-film`. Mọi số tiền, kể cả dòng Tổng, lấy nguyên từ backend: không cộng, trừ hay nhân ở giao diện hoặc Excel.
- Cột "Số vé" và các cột tiền khai báo một nơi, `components/revenueSharingColumns.tsx`, dùng cho bảng và `ExportListExcel.tsx` (nội bộ NCC, thêm "Doanh thu thực tế"). Thêm hoặc đổi cột chỉ sửa ở đây.
- `null` = chưa xác định: hiện "—", không thay bằng 0. `issues` mức `BLOCKING` hoặc `canExport = false` khóa nút xuất tổng hợp.
- `ExportExcel.tsx` (gửi chủ phim) dựng từ `revenue-sharing-details`, dữ liệu backend đã bỏ phụ thu và số nội bộ NCC. Không thêm trường của `by-film` vào file này. Vé hủy là dòng thống kê riêng, chỉ có số lượng; công thức "Cộng" chỉ lấy các dòng giai đoạn. Giờ chiếu ghi nguyên chuỗi backend trả, không đổi múi giờ.
- Báo cáo năm, tab doanh thu đối tác: `null` hiện "—", Excel ghi "Chưa xác định".
- Test: `components/revenueSharing.test.tsx`. Mock `useAntdApp` và `refetch` phải trả cùng tham chiếu mỗi lần render, nếu không tab lặp render vô hạn.
