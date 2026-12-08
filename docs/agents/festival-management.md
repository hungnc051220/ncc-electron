# Quản lý Liên hoan phim (Electron admin)

Màn hình quản trị Liên hoan phim (LHP) hiển thị trên trang `/festivals` của website. Backend: module `src/modules/festival` của `ncc-online-be-nestjs` (prefix `/api/pos/festivals`, migration `20261206_01_festival`).

## Vị trí trong app

- Menu **Quản lý danh sách → Quản lý Liên hoan phim** (ngay sau "Danh sách thể loại phim"), route `#/festivals`, bọc `withAccess("festivals")` (cần quyền `access`).
- Mã nguồn:
  - `src/renderer/src/features/festivals/FestivalsPage.tsx`: danh sách, bộ lọc, công khai/ẩn, xóa, nút "Sắp xếp hiển thị".
  - `features/festivals/components/FestivalFormModal.tsx`: form thêm/sửa/xem (2 nhóm "Thông tin sự kiện" + "Danh sách phim"), xử lý lỗi và tải lại khi xung đột.
  - `features/festivals/components/FestivalBannerUpload.tsx`: tải banner (chỉ upload, không nhập URL).
  - `features/festivals/components/FestivalFilmTable.tsx`: danh sách phim trong form (tay nắm kéo thả dnd-kit chuột/bàn phím, poster, tên/mã, lịch chiếu, công tắc hiện, bỏ phim, cảnh báo).
  - `features/festivals/components/FestivalDisplayOrderModal.tsx`: modal "Sắp xếp hiển thị" thứ tự sự kiện trên website.
  - `features/festivals/components/festivalSortable.ts`: sensor dnd-kit dùng chung (chuột khoảng kích hoạt 4 px + bàn phím) và câu đọc màn hình tiếng Việt.
  - `features/festivals/components/FestivalFilmPickerModal.tsx`: chọn nhiều phim từ `film-options` (tìm kiếm, phân trang, giữ lựa chọn qua các trang).
  - `features/festivals/festival.utils.ts`: nhãn, quyền, kiểm tra dữ liệu, phân loại lỗi, luồng xác nhận ảnh hưởng (`runWithImpactConfirmation`).
  - `features/festivals/useFestivalImpactConfirm.tsx`: hộp xác nhận 409 `FESTIVAL_VISIBILITY_IMPACT`.
  - `api/festivals.api.ts`, `hooks/festivals/*` (React Query, key `["festivals", ...]`), `src/shared/types/festival.types.ts`.
- Lịch sử hoạt động: model `Festival` trong `features/accessHistory/accessHistory.registry.ts` (nhãn tiếng Việt cho các trường của `utils/festival-audit.ts`: `bannerUrl` = "Banner", `filmOrder`, `hiddenFilms`, ngày, `isPublished`, `festivalOrder` = "Thứ tự hiển thị sự kiện"; thao tác Công khai/Ẩn/Kéo dài/Rút ngắn hiển thị). Dòng lưu thứ tự sự kiện có `entityId` = `display-order`, hiển thị tên "Thứ tự hiển thị Liên hoan phim" (`entityIdLabels`). Trạng thái phim `FESTIVAL` = "Liên hoan phim".

## Nghiệp vụ hiển thị

- **Ngày diễn ra** (bắt đầu – kết thúc) chỉ là thời gian tổ chức sự kiện → trạng thái sự kiện: Sắp diễn ra / Đang diễn ra / Đã kết thúc.
- **Ngày hiển thị** + **Công khai** quyết định website: LHP hiện từ 00:00 ngày bắt đầu đến hết 23:59:59 ngày kết thúc hiển thị (giờ Việt Nam), tự động, không cần bật/tắt thủ công → Chưa công khai / Chờ đến ngày hiển thị / Đang hiển thị / Hết hạn hiển thị (cột trên danh sách; form chỉ có tooltip ngắn ở ô ngày).
- Phim trong LHP hiện trên `/festivals` kể cả khi chưa có lịch chiếu (nhãn "Chưa có lịch").
- Phim đã gắn nhưng sau đó không còn trạng thái Liên hoan phim / bị xóa / ẩn hoặc tắt bán online: **chỉ cảnh báo**, không tự gỡ khỏi danh sách.
- Thứ tự phim gửi backend = vị trí trên bảng (1, 2, 3…). Danh sách phim gửi đầy đủ mỗi lần lưu (một transaction ở backend); kéo thả chỉ đổi state của form, bấm Hủy/bỏ thay đổi thì thứ tự đã lưu giữ nguyên.
- **Thứ tự sự kiện** không còn nhập trên form (form không gửi `displayOrder`: tạo mới backend nối vào cuối, sửa thì giữ nguyên). Đổi bằng modal "Sắp xếp hiển thị" (xem dưới).

## Form thêm/sửa (Phase 2)

- Modal chiều cao cố định (`min(100vh - 32px, 960px)`), header/footer cố định, thân là flex column; bảng phim chiếm phần còn lại và cuộn bên trong (`AutoHeightTable`, chuỗi `min-height: 0`). Thân modal chỉ cuộn dự phòng khi các Alert lỗi làm bảng thấp hơn 240 px. Ưu tiên 1024×768, kiểm tra cả 1366×768 và 1920×1080, sáng/tối, không tràn ngang.
- Nhóm **Thông tin sự kiện**: tên; ngày diễn ra; ngày hiển thị trên website (+ nút biểu tượng "Theo ngày diễn ra"); mô tả (TextArea 2–4 dòng); cột phải: ảnh banner + "Công khai [Switch]" (nhãn chữ thường bên cạnh, không có chữ trong công tắc; thiếu quyền `approve` thì khóa kèm "Cần quyền “Duyệt” để đổi.").
- Nhóm **Danh sách phim**: nút "Thêm phim", bảng cột tay nắm ⠿ + số thứ tự, poster, tên/mã phim + cảnh báo, lịch chiếu, công tắc hiện, bỏ phim. Không còn nút lên/xuống. Kéo bằng chuột (khoảng kích hoạt 4 px, tự cuộn khi kéo tới mép bảng) hoặc bàn phím (focus tay nắm → Space/Enter nhấc, mũi tên di chuyển, Space/Enter thả, Esc hủy).
- **Banner**: chỉ tải lên qua `POST /api/pos/v1/attachments/admin/upload` (hook `useUploadImage`), chọn file JPG/PNG/WebP ≤ 5 MB (cùng giới hạn các màn upload khác). Có xem trước (ảnh đã lưu vẫn hiện), trạng thái đang tải, lỗi (giữ ảnh cũ), "Đổi ảnh", "Gỡ ảnh". Chỉ đưa vào form URL `https://` do API trả về (không bao giờ `blob:`/`data:`); nút Lưu bị khóa khi đang tải ảnh và chặn bấm lưu hai lần. Gỡ/đổi ảnh không xóa ảnh trên kho ảnh; ảnh đã tải lên mà form bị hủy trở thành ảnh mồ côi trên kho ảnh (không có API xóa phía Electron).

## Sắp xếp hiển thị (Phase 2)

- Nút "Sắp xếp hiển thị" cạnh "+ Thêm Liên hoan phim" (hiện với quyền đọc). Modal tải `GET /api/pos/festivals/display-order` (LHP đã công khai, chưa hết hạn hiển thị, chưa xóa; không phân trang, danh sách cuộn bên trong), mỗi dòng: tay nắm, số thứ tự, tên, ngày diễn ra, nhãn "Đang hiển thị" (VISIBLE) / "Chờ hiển thị" (SCHEDULED). Kéo chuột hoặc bàn phím như bảng phim.
- "Lưu thứ tự" (chỉ khi có quyền `update`; không có quyền thì chỉ xem, tay nắm khóa, nút "Đóng") gửi `PATCH /api/pos/festivals/display-order` `{ items: [{ festivalId, version }] }` theo thứ tự mới. Nút bị khóa khi thứ tự chưa đổi / đang lưu. Thành công: đóng modal, thông báo, làm mới mọi query `["festivals", ...]`.
- 409 `FESTIVAL_ORDER_CHANGED` (`details.reason` SET_CHANGED/VERSION_CHANGED): giữ nguyên thứ tự đang sắp xếp, hiện cảnh báo + nút "Tải lại" (tải lại danh sách, bỏ thứ tự chưa lưu); nút Lưu khóa tới khi tải lại. Đóng modal khi có thay đổi chưa lưu thì hỏi xác nhận.

## Phân quyền (key `festivals`)

| Quyền                      | Nhãn ma trận                 | Giao diện                                                                                    |
| -------------------------- | ---------------------------- | -------------------------------------------------------------------------------------------- |
| `access` / `list` / `view` | Truy cập / Xem DS / Chi tiết | Mở màn hình, xem danh sách, mở form ở chế độ chỉ xem                                         |
| `create`                   | Thêm                         | Nút "Thêm Liên hoan phim" (thêm phim cần thêm `configure`, bật Công khai cần thêm `approve`) |
| `update`                   | Sửa                          | Sửa tên, mô tả, banner, ngày diễn ra, ngày hiển thị; lưu "Sắp xếp hiển thị"                  |
| `approve`                  | Duyệt                        | Công tắc Công khai (danh sách và form)                                                       |
| `configure`                | Cấu hình                     | Thêm/bỏ/ẩn/sắp xếp phim                                                                      |
| `delete`                   | Xóa                          | Mục "Xóa" trong menu thao tác                                                                |

Thiếu quyền thì control bị ẩn/khóa kèm gợi ý; backend vẫn kiểm tra lại (403 `FESTIVAL_PERMISSION_DENIED`).

## Xử lý lỗi

- 409 `FESTIVAL_VISIBILITY_IMPACT`: hộp xác nhận liệt kê phim, số suất sắp chiếu/đang bán, khoảng suất chiếu và nói rõ **không hủy suất chiếu, đơn hàng, ghế, thanh toán**; "Vẫn tiếp tục" gửi lại đúng request với `acknowledgeImpact: true`, "Quay lại" không đổi gì. Áp dụng cho lưu form, công khai/ẩn, xóa.
- 409 `FESTIVAL_CHANGED`: form giữ nguyên dữ liệu đang nhập, hiện cảnh báo + nút "Tải bản mới nhất" (bỏ thay đổi chưa lưu). Thao tác từ danh sách báo và tự tải lại danh sách. Mọi lần ghi gửi `version` đã đọc.
- 409 `FESTIVAL_NAME_DUPLICATE`, 400 `FESTIVAL_INVALID` (`details.field` → lỗi đúng ô; `startDate/endDate` → ô Ngày diễn ra, `displayFrom/displayTo` → ô Ngày hiển thị), 400 `FESTIVAL_FILM_NOT_ELIGIBLE` (đánh dấu từng phim + lý do), 403, 404 (đóng form), 503 `FESTIVAL_UNAVAILABLE`, 422, lỗi mạng, 5xx không mã (không hiện nguyên văn lỗi máy chủ).
- 409 `FESTIVAL_ORDER_CHANGED`: chỉ ở modal "Sắp xếp hiển thị" (xem trên).
- Kiểm tra phía client giống backend: tên bắt buộc ≤ 255, banner `https://` ≤ 1000 (chỉ URL từ API upload), file banner JPG/PNG/WebP ≤ 5 MB, ngày kết thúc ≥ ngày bắt đầu (cả hai khoảng), không trùng phim, ≤ 500 phim.

## Kiểm thử

```sh
# Unit (Vitest)
npx vitest run src/renderer/src/features/festivals src/renderer/src/api/festivals.api.test.ts src/renderer/src/features/accessHistory/accessHistory.domain.test.ts
npm test                 # toàn bộ
npm run typecheck
npx eslint src/renderer/src/features/festivals src/renderer/src/api/festivals.api.ts src/renderer/src/hooks/festivals src/renderer/src/features/accessHistory e2e/electron/festival-management.spec.ts

# E2E Electron (opt-in, backend local + DB DEV). Build trước.
npx electron-vite build
E2E_FESTIVAL_API_BASE=http://127.0.0.1:4012 \
E2E_FESTIVAL_TOKEN=<access token nhân viên có đủ quyền festivals> \
E2E_FESTIVAL_USER_ID=<id nhân viên của token> \
E2E_FESTIVAL_BANNER_FILE=<ảnh PNG/JPG/WebP ≤ 5 MB, tùy chọn> \
E2E_FESTIVAL_SHOTS_DIR=<thư mục ảnh chụp, tùy chọn> \
npx playwright test -c playwright.electron.config.ts e2e/electron/festival-management.spec.ts
```

- E2E dùng profile Electron tạm (`--user-data-dir` + `config.json` trỏ backend local), không sửa `%APPDATA%\ncc-system\config.json`. Phiên đăng nhập được nạp vào `sessionStorage` (`pos-auth`, `pos-permissions`); không in token ra log.
- Kịch bản: (1) danh sách + tạo LHP 3 phim (kiểm tra dữ liệu, tải banner thật qua hộp chọn file, chọn phim, kéo thứ tự bằng bàn phím, ẩn phim) → đối chiếu API (không gửi `displayOrder`); (2) sửa (thêm/bỏ phim, đổi ngày hiển thị) + xung đột phiên bản → "Tải bản mới nhất"; (3) công khai từ danh sách; (4) quyền chỉ xem (giả lập phản hồi quyền); (5) giao diện tối; (6) 409 ảnh hưởng hiển thị (chỉ chạy khi đặt `E2E_FESTIVAL_IMPACT_FIXTURE_ID` = một LHP `[QA-LHP]` đang hiển thị có phim còn suất chiếu; ẩn rồi công khai lại ngay); (7) xóa → backend 404; (8) LHP 16 phim: kéo chuột thật + tự cuộn bảng, Hủy không đổi thứ tự đã lưu, Lưu gửi đúng thứ tự và đặt banner (tải thật); (9) "Sắp xếp hiển thị": kéo chuột + Lưu → đối chiếu `GET display-order` (chỉ đổi chỗ hai LHP `[QA-LHP]` vừa tạo, nằm cuối danh sách); (10) 409 `FESTIVAL_ORDER_CHANGED` (PATCH khác bằng API trước) → "Tải lại"; (11) quyền chỉ xem: modal không có nút Lưu; (12) Lịch sử hoạt động lọc "Liên hoan phim" có dòng LHP và "Thứ tự hiển thị Liên hoan phim", mở chi tiết dòng thứ tự hiển thị và dòng đổi banner (giả lập thêm quyền `access_history`; API `pos/audit-log` chỉ cần token nhân viên); (13) ảnh form bảng dài + modal sắp xếp ở 3 kích thước, sáng/tối, kiểm tra footer nằm trong màn hình.
- Dữ liệu tạo ra có tên `[QA-LHP] E2E Electron <số>` và được xóa mềm khi kết thúc (kể cả khi test lỗi).
- Ảnh chụp 1024×768, 1366×768, 1920×1080 (danh sách, form, chọn phim, form bảng dài, modal sắp xếp; sáng/tối) lưu ở `E2E_FESTIVAL_SHOTS_DIR` hoặc `test-results/festival-management/` (git-ignore); mỗi ảnh kèm kiểm tra trang/modal không tràn ngang.
