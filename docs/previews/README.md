# VNPay SmartPOS – UI preview

Bản xem trước giao diện để PO duyệt, **không phải mã ứng dụng** (không import vào `src/`, không thêm dependency).

## Mở

- Mở trực tiếp trong trình duyệt: `file:///D:/Projects/ncc-admin-app-new/docs/previews/vnpay-smartpos-preview.html`
- Cột trái chọn trạng thái; nút trong màn hình (chọn QR/Thẻ, In vé, Kiểm tra lại, Hủy yêu cầu, Sửa liên kết, Xem chi tiết…) chuyển sang bước kế tiếp.
- `?state=<id>` mở thẳng một trạng thái, `&bare=1` ẩn cột trái và hiển thị khung 1366×768 đúng kích thước.
- Không cần mạng: CSS viết tay, font Inter lấy từ `src/renderer/src/assets/fonts` (thiếu thì dùng font hệ thống).

## Chụp lại ảnh

```sh
# từ gốc repo Electron; Windows/VS Code terminal có thể cần bỏ ELECTRON_RUN_AS_NODE
env -u ELECTRON_RUN_AS_NODE node docs/previews/capture.mjs
```

Ảnh ghi vào `docs/previews/screenshots/<nn>-<state>.png` (1366×768, Playwright có sẵn trong `node_modules`). Xóa ảnh cũ trước khi chụp nếu danh sách trạng thái thay đổi.

## Quy tắc chính (theo hướng dẫn PO)

- Chọn "VNPay SmartPOS" ở màn bán vé → thu ngân **bắt buộc** chọn "Quét mã QR" hoặc "Thanh toán thẻ" trên Electron (mặc định chưa chọn, In vé khóa). Chỉ hiện hình thức mà liên kết/máy hỗ trợ.
- Màn chờ luôn hiện: tổng tiền, mã đơn, máy SmartPOS (mã + tên), trạng thái giao dịch và hình thức đã chọn (Thẻ/QR) ngay từ đầu.
- Cài đặt "Cấu hình máy POS" có thẻ "Liên kết SmartPOS" dùng lại Payment Terminal (mã máy POS + phương thức): thu ngân chỉ xem; quản trị viên có nút "Sửa liên kết".
- Không có mã QR ở bất kỳ màn nào trên Electron.

## Trạng thái

| # | id | Nội dung |
|---|----|----------|
| 01 | `settings-enabled` | Liên kết SmartPOS đang bật (thu ngân, chỉ đọc, Merchant/Terminal ID che một phần) |
| 02 | `settings-unassigned` | Chưa có liên kết + cảnh báo mã máy mặc định M11 |
| 03 | `settings-disabled` | Liên kết đang tắt |
| 04 | `settings-admin` | Quản trị viên: nút "Sửa liên kết" |
| 05 | `settings-admin-edit` | Form sửa liên kết (thiết bị, Merchant/Terminal ID, hình thức, Bật/Tắt) |
| 06 | `checkout-select-method` | Đã chọn SmartPOS, chưa chọn QR/Thẻ → In vé khóa + tooltip |
| 07 | `checkout-available` | Đã chọn SmartPOS · Thanh toán thẻ |
| 08 | `checkout-qr-selected` | Đã chọn SmartPOS · Quét mã QR |
| 09 | `checkout-qr-only` | Máy chỉ hỗ trợ QR |
| 10 | `checkout-unavailable` | SmartPOS bị khóa + tooltip lý do |
| 11 | `sending` | In vé đang gửi yêu cầu |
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
