# Quyền ứng dụng NCC Check-in trên màn "Phân nhóm quyền người dùng"

Nhánh `feat/checkin-app-permissions-notifications`, 21/12/2026. Backend cùng tên nhánh trong repo `anvui-org/legacy-ncc-online-api-nestjs`: kiến trúc, API Mobile và hướng dẫn triển khai ở `docs/agents/checkin-app-notifications/` của repo đó.

## Thay đổi

- `src/renderer/src/permissions/definitions.ts`: thêm hai quyền cuối `PERMISSION_CATALOG`, module **"Ứng dụng Check-in"**, chỉ action `access` ("Truy cập"), **không có `route`**:

  | Key | Nhãn | Dùng cho |
  | --- | --- | --- |
  | `checkin_app_schedule` | Lịch chiếu | Tab Lịch chiếu của app NCC Check-in, nhận và xem thông báo thêm/xóa suất chiếu |
  | `checkin_app_checkin` | Check-in | Tab Check-in (soát vé) của app |

- `CHECKIN_APP_PERMISSION_KEYS` export hai key này.
- `UserRolesPage` **không sửa**: cây quyền tự nhóm theo `module`, nên nhóm cha "Ứng dụng Check-in" có hai dòng con. Checkbox nhóm cha, checkbox từng quyền, lưu và tải lại dùng đúng cơ chế hiện có. Ô của các action khác trên hai dòng này bị vô hiệu (như mọi quyền không có action đó).
- Không có `route` và không có mục trong `navConfig`, nên không sinh menu POS, không ảnh hưởng router hay `PermissionGuard`. `canAccessRoute` không đổi với mọi route POS.

## Hành vi cần biết

- Bấm ô "Chọn tất" hoặc ô "Truy cập" của nhóm cha: bật/tắt cả hai quyền.
- Chỉ bật một trong hai quyền: ô "Truy cập" của nhóm cha hiện **indeterminate**, ô "Chọn tất" của nhóm cha để trống. Đây là cơ chế hiện có của **mọi** nhóm quyền trên màn này (giữ nguyên để không đổi giao diện các nhóm khác).
- Lưu: payload `roles/update` gửi cả ma trận như trước, có thêm `{"permissionKey":"checkin_app_schedule","actions":{"access":true|false}}` và `checkin_app_checkin` tương tự. Các quyền cũ của nhóm giữ nguyên.
- Nhóm Admin toàn quyền: hai quyền hiện đã cấp, chỉ đọc (cơ chế hiện có).
- POS chưa có màn phân quyền riêng cho từng người dùng. Backend có `POST /api/pos/permissions/users/update`, và quyền riêng được tính khi gửi thông báo.
- POS bản cũ không hiển thị và không gửi hai key mới khi lưu, nên không xóa quyền Check-in đã cấp (Backend upsert từng key).

## Kiểm thử

- `src/renderer/src/permissions/checkinAppPermissions.test.ts`: khai báo đúng 2 quyền, chỉ `access`, không route; không có trong `navConfig`; không mở route POS nào; ma trận đọc lại giá trị đã lưu.
- `src/renderer/src/features/userRoles/UserRolesPage.checkinApp.test.tsx`: nhóm cha và đúng 2 dòng con; chỉ ô Truy cập dùng được; nhóm cha bật cả hai; trạng thái indeterminate; payload lưu chỉ có `access` và giữ quyền cũ; tải lại hiển thị đúng.

- `e2e/electron/checkin-app-permissions.spec.ts` (Electron thật, cửa sổ 1024x768, backend local nhánh Backend cùng tên trỏ DB DEV, nhóm QA "QA-CHECKIN Lịch chiếu"):
  1. POS mới: nhóm "Ứng dụng Check-in" hiển thị đủ hai dòng, không tràn ngang trang, nút "Lưu thay đổi" nằm trong màn hình; cấp Check-in → lưu → backend có `checkin_app_checkin.access = true` → tải lại vẫn tích; thu hồi → lưu → `false`; `Lịch chiếu` không đổi.
  2. POS bản cũ (build không có hai key, đặt `CHECKIN_E2E_LEGACY_APP_DIR`): mở cùng nhóm, không có nhóm "Ứng dụng Check-in", bấm "Lưu thay đổi" → hai quyền Check-in đã cấp **vẫn còn** trên backend.

  Kết quả 21/12/2026: **PASS 2/2** (POS cũ = build 18/12 của nhánh `release/ncc-golive-202612`, chỉ chạy, không sửa nhánh đó). Lệnh chạy ở đầu file spec.

## Kiểm tra trên máy (1024x768)

1. `npm run dev` trên nhánh này, endpoint backend DEV (hoặc backend local có nhánh Backend cùng tên).
2. Đăng nhập tài khoản có `user_roles.update` (Admin toàn quyền).
3. Hệ thống → Phân nhóm quyền người dùng → chọn một nhóm QA (ví dụ "QA-CHECKIN Lịch chiếu" trên DEV).
4. Cuộn tới cuối bảng: nhóm "Ứng dụng Check-in" với "Lịch chiếu" và "Check-in", chỉ cột "Truy cập" bấm được.
5. Bật một quyền → ô "Truy cập" của nhóm cha indeterminate → Lưu thay đổi → bấm Làm mới (hoặc chọn nhóm khác rồi quay lại) → vẫn còn.
6. Menu trái không có mục mới.
7. Thu nhỏ cửa sổ 1024x768: bảng cuộn ngang như các nhóm khác, cột "Tính năng" không vỡ dòng bất thường.
