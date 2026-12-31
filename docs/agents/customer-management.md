# Quản lý khách hàng

Module quản lý khách hàng thành viên, thay màn "Danh sách thẻ thành viên" của Website Admin. Quyết định nghiệp vụ, thiết kế và kế hoạch triển khai nằm ở repo backend `legacy-ncc-online-api-nestjs`, thư mục `docs/agents/customer-management/`.

Nguyên tắc: NCC giữ hồ sơ, mã thẻ và quyền U22. CRM giữ hạng, điểm, chi tiêu và voucher. POS không có chỗ nào đổi hạng VIP/VVIP hay sửa điểm.

## Vị trí trong app

| Màn hình                                   | Route                     | Cần quyền      |
| ------------------------------------------ | ------------------------- | -------------- |
| Danh sách khách hàng                       | `/customers`              | `customers`    |
| Chi tiết khách hàng, tab nằm trong `?tab=` | `/customers/:id`          | `customers`    |
| Chờ duyệt U22                              | `/customers/u22-requests` | `customer_u22` |

Mã nguồn: `features/customers/`, `hooks/customers/`, `api/customers.api.ts`, `shared/types/customer.types.ts`. API: `/api/pos/customers`.

Nhóm menu "Quản lý khách hàng" có chấm đỏ khi còn yêu cầu U22 chờ duyệt. Nhãn menu là component tự hỏi số lượng, nên trang truyền thẳng `items` cho breadcrumb.

## Phân quyền

| Khoá            | Thao tác                                                                                                         |
| --------------- | ---------------------------------------------------------------------------------------------------------------- |
| `customers`     | `list` xem danh sách · `view` xem chi tiết và các lịch sử · `create` thêm khách · `update` sửa hồ sơ, cấp mã thẻ |
| `customer_u22`  | `list` xem yêu cầu · `approve` duyệt hoặc từ chối                                                                |
| `customer_sync` | `view` xem tab Đồng bộ CRM · `update` đồng bộ lại                                                                |
| `customer_lock` | `update` khóa, mở khóa tài khoản                                                                                 |

Thiếu quyền thì ẩn nút và không gọi API. Backend kiểm lại toàn bộ.

## Quy tắc cần giữ

- **Hạng và quyền U22 là hai thứ.** Khách VIP được duyệt hiện `VIP` và `+ U22`. Màn bán vé xét `u22Eligible` của backend, không xét hạng (`VipCardDialog`). Backend cũ chưa trả trường này thì dùng cách cũ `currentCardId === 12`.
- **Ngày hết hạn chỉ hiện cho U22**, là ngày sinh nhật 22 tuổi. Thẻ thành viên không có hạn.
- **Chưa có hạng không phải MEMBER.** Hiện "Chưa có hạng"; phần lớn khách này vẫn có mã thẻ.
- **Form sửa chỉ gửi ô đã sửa**, kèm `revision`. Hồ sơ bị người khác sửa trước thì backend trả 409 và form yêu cầu tải lại.
- **Danh sách che CCCD và mã HSSV.** Mở form sửa thì đọc chi tiết trước.
- **Duyệt U22 phải tích "Đã đối chiếu…"** và gửi `revision` đang xem. Nút duyệt bị khoá khi thiếu ngày sinh, thiếu CCCD, đủ 22 tuổi, hoặc CCCD đã có thẻ U22 ở khách khác. Từ chối phải có lý do, chỉ lưu nội bộ.
- **Hạng hai bên khác nhau** thì báo "Hạng trên CRM là …, chưa khớp với NCC" và không hiện tiến độ lên hạng. Chỉ đối soát mới đổi được.
- **Khóa tài khoản** (`AccountLockModal`) bắt buộc lý do. Khách đang khóa hiện nhãn "Đã khóa", dòng báo ai khóa, vì sao, và tab Lịch sử khóa. Trạng thái chỉ có "Hoạt động" và "Đã khóa": cột `active` của dữ liệu cũ không hiện, vì khách có `false` vẫn mua vé và tích điểm.
- **Màn bán vé không nhận thẻ của tài khoản bị khóa** (`accountLocked`). Backend cũ không trả trường này; backend mới vẫn từ chối lúc tạo đơn kèm câu giải thích.
- **Bảo lưu hạng** chỉ hiện ("Hạng được bảo lưu đến hết ngày …"), đặt ở CRM Admin.
- **Từ khoá tìm kiếm không nằm trong URL** vì có thể là SĐT hoặc CCCD. Bộ lọc, trang và tab thì có.
- Mã lỗi `CUSTOMER_*` của backend đã có câu tiếng Việt. Mã kỹ thuật của CRM được dịch ở `customer.utils.ts`, không hiện nguyên văn.

## Tự làm mới

Số yêu cầu U22 và màn chờ duyệt: mỗi phút. Chi tiết khách đang chờ gửi sang CRM: 3 giây một lần, tối đa 20 lần. Gửi xong thì hạng, điểm và lịch sử đồng bộ được đọc lại (`syncMarkOf`).

## Kiểm thử

```bash
npx vitest run src/renderer/src/features/customers
```

E2E với backend và CRM thật trên máy này: `e2e/electron/customer-management.spec.ts`. Lệnh chạy ghi ở đầu file. Bài này ghi dữ liệu nên mỗi lần chạy cần `uat.js reset` trước.

Chạy thật với backend và CRM trên máy này: xem `docs/agents/customer-management/04-moi-truong-local.md` của repo backend. Mở POS với hồ sơ cấu hình riêng để không đổi cấu hình đang dùng:

```bash
npx electron-vite dev -- --user-data-dir=<thư mục có config.json trỏ tới backend local>
```

Kết quả UAT local nằm ở `docs/agents/customer-management/tien-do.md` của repo backend.
