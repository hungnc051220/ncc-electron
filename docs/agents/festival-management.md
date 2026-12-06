# Quản lý Liên hoan phim (Electron admin)

Màn hình quản trị Liên hoan phim (LHP) hiển thị trên trang `/festivals` của website. Backend: module `src/modules/festival` của `ncc-online-be-nestjs` (prefix `/api/pos/festivals`, migration `20261206_01_festival`).

## Vị trí trong app

- Menu **Quản lý danh sách → Quản lý Liên hoan phim** (ngay sau "Danh sách thể loại phim"), route `#/festivals`, bọc `withAccess("festivals")` (cần quyền `access`).
- Mã nguồn:
  - `src/renderer/src/features/festivals/FestivalsPage.tsx`: danh sách, bộ lọc, công khai/ẩn, xóa.
  - `features/festivals/components/FestivalFormModal.tsx`: form thêm/sửa/xem (3 nhóm), xử lý lỗi và tải lại khi xung đột.
  - `features/festivals/components/FestivalFilmTable.tsx`: danh sách phim trong form (kéo thả dnd-kit bằng tay nắm ⠿, nút lên/xuống, ẩn/hiện, bỏ phim, cảnh báo).
  - `features/festivals/components/FestivalFilmPickerModal.tsx`: chọn nhiều phim từ `film-options` (tìm kiếm, phân trang, giữ lựa chọn qua các trang).
  - `features/festivals/festival.utils.ts`: nhãn, quyền, kiểm tra dữ liệu, phân loại lỗi, luồng xác nhận ảnh hưởng (`runWithImpactConfirmation`).
  - `features/festivals/useFestivalImpactConfirm.tsx`: hộp xác nhận 409 `FESTIVAL_VISIBILITY_IMPACT`.
  - `api/festivals.api.ts`, `hooks/festivals/*` (React Query, key `["festivals", ...]`), `src/shared/types/festival.types.ts`.
- Lịch sử hoạt động: model `Festival` trong `features/accessHistory/accessHistory.registry.ts` (nhãn tiếng Việt cho các trường của `utils/festival-audit.ts`, thao tác Công khai/Ẩn/Kéo dài/Rút ngắn hiển thị); trạng thái phim `FESTIVAL` = "Liên hoan phim".

## Nghiệp vụ hiển thị

- **Ngày diễn ra** (bắt đầu – kết thúc) chỉ là thời gian tổ chức sự kiện → trạng thái sự kiện: Sắp diễn ra / Đang diễn ra / Đã kết thúc.
- **Ngày hiển thị** + **Công khai** quyết định website: LHP hiện từ 00:00 ngày bắt đầu đến hết 23:59:59 ngày kết thúc hiển thị (giờ Việt Nam), tự động, không cần bật/tắt thủ công → Chưa công khai / Chờ đến ngày hiển thị / Đang hiển thị / Hết hạn hiển thị. Form hiện trước "Trạng thái sau khi lưu".
- Phim trong LHP hiện trên `/festivals` kể cả khi chưa có lịch chiếu (nhãn "Chưa có lịch").
- Phim đã gắn nhưng sau đó không còn trạng thái Liên hoan phim / bị xóa / ẩn hoặc tắt bán online: **chỉ cảnh báo**, không tự gỡ khỏi danh sách.
- Thứ tự phim gửi backend = vị trí trên bảng (1, 2, 3…). Danh sách phim gửi đầy đủ mỗi lần lưu (một transaction ở backend).

## Phân quyền (key `festivals`)

| Quyền                      | Nhãn ma trận                 | Giao diện                                                                                    |
| -------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------- |
| `access` / `list` / `view` | Truy cập / Xem DS / Chi tiết | Mở màn hình, xem danh sách, mở form ở chế độ chỉ xem                                         |
| `create`                   | Thêm                         | Nút "Thêm Liên hoan phim" (thêm phim cần thêm `configure`, bật Công khai cần thêm `approve`) |
| `update`                   | Sửa                          | Sửa tên, mô tả, banner, ngày diễn ra, ngày hiển thị, thứ tự                                  |
| `approve`                  | Duyệt                        | Công tắc Công khai (danh sách và form)                                                       |
| `configure`                | Cấu hình                     | Thêm/bỏ/ẩn/sắp xếp phim                                                                      |
| `delete`                   | Xóa                          | Mục "Xóa" trong menu thao tác                                                                |

Thiếu quyền thì control bị ẩn/khóa kèm gợi ý; backend vẫn kiểm tra lại (403 `FESTIVAL_PERMISSION_DENIED`).

## Xử lý lỗi

- 409 `FESTIVAL_VISIBILITY_IMPACT`: hộp xác nhận liệt kê phim, số suất sắp chiếu/đang bán, khoảng suất chiếu và nói rõ **không hủy suất chiếu, đơn hàng, ghế, thanh toán**; "Vẫn tiếp tục" gửi lại đúng request với `acknowledgeImpact: true`, "Quay lại" không đổi gì. Áp dụng cho lưu form, công khai/ẩn, xóa.
- 409 `FESTIVAL_CHANGED`: form giữ nguyên dữ liệu đang nhập, hiện cảnh báo + nút "Tải bản mới nhất" (bỏ thay đổi chưa lưu). Thao tác từ danh sách báo và tự tải lại danh sách. Mọi lần ghi gửi `version` đã đọc.
- 409 `FESTIVAL_NAME_DUPLICATE`, 400 `FESTIVAL_INVALID` (`details.field` → lỗi đúng ô; `startDate/endDate` → ô Ngày diễn ra, `displayFrom/displayTo` → ô Ngày hiển thị), 400 `FESTIVAL_FILM_NOT_ELIGIBLE` (đánh dấu từng phim + lý do), 403, 404 (đóng form), 503 `FESTIVAL_UNAVAILABLE`, 422, lỗi mạng, 5xx không mã (không hiện nguyên văn lỗi máy chủ).
- Kiểm tra phía client giống backend: tên bắt buộc ≤ 255, banner `https://` ≤ 1000, ngày kết thúc ≥ ngày bắt đầu (cả hai khoảng), thứ tự 0..1.000.000, không trùng phim, ≤ 500 phim.

## Kiểm thử

```sh
# Unit (Vitest)
npx vitest run src/renderer/src/features/festivals src/renderer/src/api/festivals.api.test.ts src/renderer/src/features/accessHistory/accessHistory.domain.test.ts
npm test                 # toàn bộ
npm run typecheck
npx eslint src/renderer/src/features/festivals src/renderer/src/api/festivals.api.ts src/renderer/src/hooks/festivals

# E2E Electron (opt-in, backend local + DB DEV). Build trước.
npx electron-vite build
E2E_FESTIVAL_API_BASE=http://127.0.0.1:4012 \
E2E_FESTIVAL_TOKEN=<access token nhân viên có đủ quyền festivals> \
E2E_FESTIVAL_USER_ID=<id nhân viên của token> \
npx playwright test -c playwright.electron.config.ts e2e/electron/festival-management.spec.ts
```

- E2E dùng profile Electron tạm (`--user-data-dir` + `config.json` trỏ backend local), không sửa `%APPDATA%\ncc-system\config.json`. Phiên đăng nhập được nạp vào `sessionStorage` (`pos-auth`, `pos-permissions`); không in token ra log.
- Kịch bản: (1) danh sách + tạo LHP 3 phim (kiểm tra dữ liệu, chọn phim, đổi thứ tự, ẩn phim) → đối chiếu API; (2) sửa (thêm/bỏ phim, đổi ngày hiển thị) + xung đột phiên bản → "Tải bản mới nhất"; (3) công khai từ danh sách; (4) quyền chỉ xem (giả lập phản hồi quyền); (5) giao diện tối; (6) 409 ảnh hưởng hiển thị (chỉ chạy khi đặt `E2E_FESTIVAL_IMPACT_FIXTURE_ID` = một LHP `[QA-LHP]` đang hiển thị có phim còn suất chiếu; ẩn rồi công khai lại ngay); (7) xóa → backend 404.
- Dữ liệu tạo ra có tên `[QA-LHP] E2E Electron <số>` và được xóa mềm khi kết thúc (kể cả khi test lỗi).
- Ảnh chụp 1024×768, 1366×768, 1920×1080 (danh sách, form, chọn phim) lưu ở `E2E_FESTIVAL_SHOTS_DIR` hoặc `test-results/festival-management/` (git-ignore); mỗi ảnh kèm kiểm tra trang/modal không tràn ngang.
