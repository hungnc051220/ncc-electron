# Giá vé đổi khi đang mở sơ đồ ghế (POS)

Trạng thái 23/12/2026: PR vào `develop`, chưa phát hành. Cần Backend có `expectedTicketAmount` (PR `fix/develop/pos-order-price-check` của `legacy-ncc-online-api-nestjs`, tài liệu `docs/agents/pos-order-price-check.md` bên Backend).

## Vấn đề

Tổng tiền màn bán vé = Σ `price` của ghế đang chọn, lấy từ sơ đồ ghế đã tải (`Actions.tsx`, `totalPrice`). Suất bị định giá lại khi sơ đồ ghế đang mở thì POS hiện và thu giá cũ, còn đơn Backend ghi giá mới. Tái hiện DEV 23/12/2026: suất 420484, 81.000 → 91.000; POS hiện 81.000, đơn tiền mặt ghi 91.000.

## Cách xử lý

- Bán tiền mặt / QR, SmartPOS, Giữ chỗ gửi `expectedTicketAmount = getTicketAmount(selectedSeats)` (giá ghế **trước** giảm). Đơn voucher giấy không gửi (đã có báo giá riêng, `QUOTE_CHANGED`).
- Backend trả 409 `PRICE_CHANGED` (`expectedTicketAmount`, `currentTicketAmount`), không tạo đơn, không giữ ghế. POS (`handlePosPriceChanged`):
  1. tải lại chi tiết suất (`planScreeningsApi.getDetail`, cùng query key nên sơ đồ ghế cũng cập nhật);
  2. gắn giá mới cho các ghế đang chọn, giữ nguyên lựa chọn (`withFreshSeatPrices`), tổng tiền và giảm giá tự tính lại;
  3. hộp thoại "Giá vé đã thay đổi": "Tổng tiền vé vừa đổi từ X thành Y. Chưa tạo đơn. …". Thu ngân xem lại rồi bấm thanh toán lại.
  - Không tải lại được chi tiết suất: báo tải lại màn hình, không đổi lựa chọn.
- Backend cũ (chưa có trường): trường bị bỏ qua, bán như trước.

Mã: `src/renderer/src/features/planScreening/components/posTicketPrice.ts`, `Actions.tsx`.

## Kiểm thử

- `posTicketPrice.test.ts`: tổng giá ghế, nhận diện 409, thông báo, cập nhật giá theo tầng + ghế.
- `Actions.test.tsx` (mục "POS ticket price check"): gửi trường khi bán tiền mặt và giữ chỗ; 409 → tải lại, giá mới, không báo lỗi chung, không tạo đơn lần 2; tải lại lỗi → yêu cầu tải lại màn hình.
- Ca "shows the correct totals for selected seats and applied discounts" của `Actions.test.tsx` lỗi sẵn trên `develop` (362cf01), không liên quan.
