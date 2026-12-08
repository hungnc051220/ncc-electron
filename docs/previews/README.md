# VNPay SmartPOS – UI preview

Bản xem trước giao diện để PO duyệt, **không phải mã ứng dụng** (không import vào `src/`, không thêm dependency).

## Mở

- Mở trực tiếp trong trình duyệt: `file:///D:/Projects/ncc-admin-app-new/docs/previews/vnpay-smartpos-preview.html`
- Cột trái chọn trạng thái; nút trong màn hình (radio SmartPOS, In vé, chọn QR/Thẻ, Kiểm tra lại, Hủy yêu cầu, Sửa liên kết, Xem chi tiết…) chuyển sang bước kế tiếp.
- `?state=<id>` mở thẳng một trạng thái, `&bare=1` ẩn cột trái và hiển thị khung đúng kích thước.
- `&w=1024` dùng khung 1024×768 (màn POS chuẩn); mặc định 1366×768. `&theme=dark` xem giao diện tối. Cột trái có liên kết đổi khung và giao diện.
- Không cần mạng: CSS viết tay, font Inter lấy từ `src/renderer/src/assets/fonts` (thiếu thì dùng font hệ thống).

## Chụp lại ảnh

```sh
# từ gốc repo Electron; Windows/VS Code terminal có thể cần bỏ ELECTRON_RUN_AS_NODE
env -u ELECTRON_RUN_AS_NODE node docs/previews/capture.mjs                    # sáng 1366 + 1024, tối 1024
env -u ELECTRON_RUN_AS_NODE node docs/previews/capture.mjs --channel=msedge   # máy chưa cài Chromium của Playwright
```

Ảnh ghi vào `docs/previews/screenshots/<nn>-<state>.png` (1366×768), `docs/previews/screenshots/1024/<nn>-<state>.png` (1024×768) và `docs/previews/screenshots/1024-dark/<nn>-<state>.png` (1024×768, tối). Lọc bằng `--w=1024` / `--theme=dark`. Playwright có sẵn trong `node_modules`. Xóa ảnh cũ trước khi chụp nếu danh sách trạng thái thay đổi.

## Quy tắc chính (theo hướng dẫn PO)

- Thanh dưới màn bán vé giữ **thiết kế hiện hành của develop** (Bottom Action Bar, commit b625e080: mọi box cao 80px, vừa một hàng ở 1024×768). SmartPOS là radio thứ ba trong box phương thức thanh toán, cùng kiểu với "Quét VNPayQR" (develop đang hiện sẵn radio này ở trạng thái khóa).
- Bấm In vé khi đã chọn SmartPOS → hộp thoại **bắt buộc** chọn "Quét mã QR" hoặc "Thanh toán thẻ" (mặc định chưa chọn; chỉ hiện hình thức máy hỗ trợ), nên thanh dưới không cao thêm. Hủy hộp thoại: chưa tạo đơn.
- Màn chờ luôn hiện: tổng tiền, mã đơn, máy SmartPOS (mã + tên), trạng thái giao dịch và hình thức đã chọn (Thẻ/QR) ngay từ đầu.
- Trạng thái UNKNOWN cho phép đóng màn hình ("Đóng, chờ quản lý xử lý"), giao dịch vẫn được theo dõi nền và báo bằng toast; không cho thử lại hay đổi phương thức khi chưa xác định.
- **04/12/2026: mục "Liên kết SmartPOS" trong Cài đặt đã bỏ** (PO duyệt): gán máy SmartPOS cho máy bán vé, mã VNPay, hình thức, bật/tắt chỉ quản lý ở **Hệ thống › Quản lý SmartPOS** (gợi ý "Dùng mã của máy này", cảnh báo toàn rạp chưa sẵn sàng); màn bán vé báo "Máy bán vé `<mã>` chưa được gán máy SmartPOS. Báo quản trị viên gán ở Hệ thống › Quản lý SmartPOS.". Phần mô tả bên dưới và trang Cài đặt trong preview HTML là thiết kế cũ (lịch sử).
- Cài đặt "Cấu hình máy POS": phần trên giữ nguyên `SettingPos.tsx`; mục "Liên kết SmartPOS" bên dưới dựng bằng chính `SettingHeader` / `SettingCard` / `SettingRow` / `SettingActions` (`features/settings/components/SettingLayout.tsx`). 4 trạng thái: Đã liên kết (Tag success), Chưa cấu hình (Tag mặc định), Đã vô hiệu hóa (Tag error), Chưa sẵn sàng thanh toán (Tag warning + Alert lý do). Thu ngân chỉ xem; quản trị viên có nút "Sửa liên kết" ở extra của SettingHeader và sửa ngay trong SettingCard.
- Toast dùng chung của repo: antd `App.useApp()` qua `useAntdApp()` (không Toast Provider/thư viện riêng). PAID trên màn bán vé: `message.success` + `message.open({ type: "loading", key: "plan-screening-print-<orderId>" })` giống VNPayQR. Ở màn khác: `notification.success` / `notification.warning` với `key` theo đơn và `duration: 0`; chống trùng vẫn do `markSmartPosPaidHandled` / `markSmartPosReconcileHandled`.
- Không có mã QR ở bất kỳ màn nào trên Electron: QR hiện trên máy SmartPOS (backend NCC gọi VNPay `merchantorder`, VNPay đẩy yêu cầu xuống máy — Server-to-Server từ 04/12/2026).

## Trạng thái

| #   | id                       | Nội dung                                                                               |
| --- | ------------------------ | -------------------------------------------------------------------------------------- |
| 01  | `settings-enabled`       | Đã liên kết (thu ngân, chỉ đọc, mã VNPay che một phần)                                 |
| 02  | `settings-unassigned`    | Chưa cấu hình + cảnh báo mã máy mặc định M11                                           |
| 03  | `settings-disabled`      | Liên kết bị vô hiệu hóa                                                                |
| 04  | `settings-admin`         | Quản trị viên: chưa sẵn sàng thanh toán (PROVIDER_NOT_CONFIGURED) + nút "Sửa liên kết" |
| 05  | `settings-admin-edit`    | Sửa liên kết ngay trong SettingCard (thiết bị, mã VNPay, hình thức, Kích hoạt)         |
| 06  | `checkout-available`     | Chọn radio SmartPOS trên thanh dưới (thanh không đổi chiều cao)                        |
| 07  | `checkout-select-method` | Bấm In vé → hộp chọn QR/Thẻ, chưa chọn (nút gửi khóa)                                  |
| 08  | `checkout-qr-selected`   | Hộp chọn: đã chọn Quét mã QR                                                           |
| 09  | `checkout-qr-only`       | Hộp chọn: máy chỉ hỗ trợ QR                                                            |
| 10  | `checkout-unavailable`   | Radio SmartPOS bị khóa + tooltip lý do                                                 |
| 11  | `sending`                | Đang gửi yêu cầu sang máy                                                              |
| 12  | `terminal-busy`          | Chưa gửi được: SmartPOS đang xử lý đơn khác (warning)                                  |
| 13  | `waiting-device`         | WAITING_DEVICE                                                                         |
| 14  | `waiting-payment`        | WAITING_PAYMENT (Thẻ)                                                                  |
| 15  | `waiting-payment-qr`     | WAITING_PAYMENT (QR)                                                                   |
| 16  | `processing`             | PROCESSING                                                                             |
| 17  | `checking`               | Đang kiểm tra giao dịch                                                                |
| 18  | `customer-display`       | Màn hình phụ cho khách                                                                 |
| 19  | `connection-lost`        | Mất kết nối máy chủ (Alert warning)                                                    |
| 20  | `cancel-confirm`         | Hộp xác nhận hủy                                                                       |
| 21  | `cancel-requested`       | CANCEL_REQUESTED                                                                       |
| 22  | `cancelled`              | CANCELLED                                                                              |
| 23  | `expired`                | EXPIRED                                                                                |
| 24  | `success`                | PAID + message thành công / đang in vé                                                 |
| 25  | `failed`                 | FAILED                                                                                 |
| 26  | `unknown`                | UNKNOWN (warning, không phải thất bại)                                                 |
| 27  | `reconcile-required`     | RECONCILE_REQUIRED (warning, không in vé)                                              |
| 28  | `toast-other-screen`     | Notification "đã thanh toán" khi thu ngân ở màn khác (Xem đơn / In vé)                 |
| 29  | `toast-reconcile`        | Notification cần đối soát khi ở màn khác                                               |

Màu theo semantic color của antd (light + dark), nền pastel `color*Bg`, viền `color*Border`, icon màu seed, tiêu đề bậc đậm hơn để đủ tương phản:

| Tông              | Trạng thái                                                                                                  |
| ----------------- | ----------------------------------------------------------------------------------------------------------- |
| Success (xanh lá) | Thanh toán thành công                                                                                       |
| Error (đỏ)        | Thất bại, đã hủy yêu cầu, hết hạn                                                                           |
| Warning (vàng)    | Mất kết nối máy chủ, chưa xác định (UNKNOWN), cần đối soát, đang chờ xác nhận hủy, chưa gửi được vì máy bận |
| Info (xanh dương) | Đang gửi, chờ SmartPOS nhận yêu cầu, chờ khách thanh toán, đang xử lý, đang kiểm tra giao dịch              |
| Neutral           | Cấu hình, chọn phương thức, chưa cấu hình liên kết                                                          |

Mất kết nối và UNKNOWN không bao giờ dùng màu đỏ. Chip "Đơn #…" giữ `Tag color="purple"` như QrCodeDialog (không phải trạng thái).

## Ứng dụng thật (đã tích hợp chính thức, 01/12/2026)

UI trên đã được PO duyệt và gắn vào app (`src/renderer/src/features/vnpaySpos`, `Actions.tsx`, Cài đặt › Cấu hình máy POS, chi tiết đơn). Ảnh chụp **ứng dụng Electron thật** (bản build `out/`, backend + Socket.IO giả trong tiến trình Playwright, máy in giả) nằm ở `docs/previews/app-screenshots/1024/` và `docs/previews/app-screenshots/1366/`:

| Ảnh             | Nội dung                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `01`–`02`       | Chọn radio SmartPOS, hộp chọn QR/Thẻ (chưa chọn / đã chọn)                                                       |
| `03`–`07`       | Chờ máy nhận, chờ quét QR, đã thanh toán (đã in, màn chờ tự đóng), chờ thẻ, đang xử lý                           |
| `08`–`09`, `12` | Xác nhận hủy, chờ xác nhận hủy, đã hủy                                                                           |
| `10`–`11`       | Feature flag tắt, quầy chưa gán máy (radio khóa + lý do)                                                         |
| `13`–`15`       | Máy bận (Gửi lại), thất bại (Thử lại), hết hạn                                                                   |
| `16`–`18`       | Mất kết nối, UNKNOWN, UNKNOWN chạy nền (chấm cam trên radio)                                                     |
| `19`–`20`       | Cần đối soát, khởi động lại app (khôi phục màn chờ)                                                              |
| `21`–`24`       | Cài đặt: đã liên kết (thu ngân) + notification thanh toán ở màn khác; quản trị viên: chưa sẵn sàng, sửa liên kết |
| `25`            | Màn hình phụ cho khách                                                                                           |

Chụp lại / chạy E2E (cần `npm run build` trước; Windows/VS Code: bỏ `ELECTRON_RUN_AS_NODE`):

```sh
SMARTPOS_E2E=1 SMARTPOS_E2E_WIDTH=1024 SMARTPOS_E2E_SHOTS=docs/previews/app-screenshots \
  npx playwright test e2e/electron/vnpay-smartpos.spec.ts --workers=1
```

Khác preview (có chủ đích): nhãn thương hiệu dùng chữ "VNPAY" + chip SmartPOS như preview thay cho ảnh logo VNPAY QR (tránh nhầm với VNPayQR); card chọn QR/Thẻ tăng padding (không cố định chiều cao) để chữ không sát viền; trạng thái Đã hủy / Hết hạn ghi "Bấm Đóng để trả ghế" vì ghế chỉ được trả khi thu ngân đóng (kết thúc đơn).
