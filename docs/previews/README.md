# VNPay SmartPOS – UI preview

Bản xem trước giao diện để PO duyệt, **không phải mã ứng dụng** (không import vào `src/`, không thêm dependency).

## Mở

- Mở trực tiếp trong trình duyệt: `file:///D:/Projects/ncc-admin-app-new/docs/previews/vnpay-smartpos-preview.html`
- Cột trái chọn trạng thái; nút trong màn hình (radio SmartPOS, In vé, chọn QR/Thẻ, Kiểm tra lại, Hủy yêu cầu, Sửa liên kết, Xem chi tiết…) chuyển sang bước kế tiếp.
- `?state=<id>` mở thẳng một trạng thái, `&bare=1` ẩn cột trái và hiển thị khung đúng kích thước.
- `&w=1024` dùng khung 1024×768 (màn POS nhỏ nhất); mặc định 1366×768. Cột trái có liên kết đổi khung.
- Không cần mạng: CSS viết tay, font Inter lấy từ `src/renderer/src/assets/fonts` (thiếu thì dùng font hệ thống).

## Chụp lại ảnh

```sh
# từ gốc repo Electron; Windows/VS Code terminal có thể cần bỏ ELECTRON_RUN_AS_NODE
env -u ELECTRON_RUN_AS_NODE node docs/previews/capture.mjs                    # cả 1366×768 và 1024×768
env -u ELECTRON_RUN_AS_NODE node docs/previews/capture.mjs --channel=msedge   # máy chưa cài Chromium của Playwright
```

Ảnh ghi vào `docs/previews/screenshots/<nn>-<state>.png` (1366×768) và `docs/previews/screenshots/1024/<nn>-<state>.png` (1024×768). Playwright có sẵn trong `node_modules`. Xóa ảnh cũ trước khi chụp nếu danh sách trạng thái thay đổi.

## Quy tắc chính (theo hướng dẫn PO)

- Thanh dưới màn bán vé giữ **thiết kế hiện hành của develop** (Bottom Action Bar, commit b625e080: mọi box cao 80px, vừa một hàng ở 1024×768). SmartPOS là radio thứ ba trong box phương thức thanh toán, cùng kiểu với "Quét VNPayQR" (develop đang hiện sẵn radio này ở trạng thái khóa).
- Bấm In vé khi đã chọn SmartPOS → hộp thoại **bắt buộc** chọn "Quét mã QR" hoặc "Thanh toán thẻ" (mặc định chưa chọn; chỉ hiện hình thức máy hỗ trợ), nên thanh dưới không cao thêm. Hủy hộp thoại: chưa tạo đơn.
- Màn chờ luôn hiện: tổng tiền, mã đơn, máy SmartPOS (mã + tên), trạng thái giao dịch và hình thức đã chọn (Thẻ/QR) ngay từ đầu.
- Trạng thái UNKNOWN cho phép đóng màn hình ("Đóng, chờ quản lý xử lý"), giao dịch vẫn được theo dõi nền và báo bằng toast; không cho thử lại hay đổi phương thức khi chưa xác định.
- Cài đặt "Cấu hình máy POS" có thẻ "Liên kết SmartPOS" dùng lại Payment Terminal (mã máy POS + phương thức): thu ngân chỉ xem; quản trị viên có nút "Sửa liên kết".
- Không có mã QR ở bất kỳ màn nào trên Electron: QR hiện trên máy SmartPOS (VNPay App-to-App).

## Trạng thái

| # | id | Nội dung |
|---|----|----------|
| 01 | `settings-enabled` | Liên kết SmartPOS đang bật (thu ngân, chỉ đọc, Merchant/Terminal ID che một phần) |
| 02 | `settings-unassigned` | Chưa có liên kết + cảnh báo mã máy mặc định M11 |
| 03 | `settings-disabled` | Liên kết đang tắt |
| 04 | `settings-admin` | Quản trị viên: nút "Sửa liên kết" |
| 05 | `settings-admin-edit` | Form sửa liên kết (thiết bị, Merchant/Terminal ID, hình thức, Bật/Tắt) |
| 06 | `checkout-available` | Chọn radio SmartPOS trên thanh dưới (thanh không đổi chiều cao) |
| 07 | `checkout-select-method` | Bấm In vé → hộp chọn QR/Thẻ, chưa chọn (nút gửi khóa) |
| 08 | `checkout-qr-selected` | Hộp chọn: đã chọn Quét mã QR |
| 09 | `checkout-qr-only` | Hộp chọn: máy chỉ hỗ trợ QR |
| 10 | `checkout-unavailable` | Radio SmartPOS bị khóa + tooltip lý do |
| 11 | `sending` | Đang gửi yêu cầu sang máy |
| 12 | `terminal-busy` | Lỗi khi gửi: SmartPOS đang xử lý đơn khác |
| 13 | `waiting-device` | WAITING_DEVICE |
| 14 | `waiting-payment` | WAITING_PAYMENT (Thẻ) |
| 15 | `waiting-payment-qr` | WAITING_PAYMENT (QR) |
| 16 | `processing` | PROCESSING |
| 17 | `checking` | Đang "Kiểm tra lại" |
| 18 | `customer-display` | Màn hình phụ cho khách |
| 19 | `connection-lost` | Banner mất kết nối |
| 20 | `cancel-confirm` | Hộp xác nhận hủy |
| 21 | `cancel-requested` | CANCEL_REQUESTED |
| 22 | `cancelled` | CANCELLED |
| 23 | `expired` | EXPIRED |
| 24 | `success` | PAID + toast + đang in vé |
| 25 | `failed` | FAILED |
| 26 | `unknown` | UNKNOWN (cam, không phải thất bại) |
| 27 | `reconcile-required` | RECONCILE_REQUIRED (tím, không in vé) |
| 28 | `toast-other-screen` | Toast "đã thanh toán" khi thu ngân ở màn khác (Xem đơn / In vé) |
| 29 | `toast-reconcile` | Toast cần đối soát khi ở màn khác |

Màu: chờ = xanh dương, thành công = xanh lá, thất bại = đỏ, chưa xác định = cam, đối soát = tím, mất kết nối = xám đậm, đã hủy/hết hạn = xám nhạt.
