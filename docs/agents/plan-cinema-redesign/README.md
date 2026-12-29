# Màn "Lập kế hoạch chiếu phim" (Bàn xếp lịch)

Trạng thái ngày 29/12/2026: chủ dự án đã chọn **phương án B "Bàn xếp lịch"** và yêu cầu triển khai. Mã nằm trên nhánh `feat/plan-cinema-scheduler` (tách từ `main` 1.0.131). PR vào `develop`: [#52](https://github.com/hungnc051220/ncc-electron/pull/52), đi từ nhánh tích hợp `integration/develop/plan-cinema-scheduler`; giữ nhánh gốc để mở PR vào `main` sau UAT.

Ngày 29/12/2026 chủ dự án yêu cầu sửa thêm backend để chặn hẳn trùng phòng: PR [#278](https://github.com/anvui-org/legacy-ncc-online-api-nestjs/pull/278) vào `develop` của `legacy-ncc-online-api-nestjs`, nhánh gốc `fix/main/plan-screening-overlap`. Không đổi database. Hai PR độc lập, lên bên nào trước cũng được.

Hai PR đã merge vào `develop` ngày 29/12/2026 (POS `c08bb95`, backend `c4ff71e6`). Các phần chỉnh sau đó cũng đã vào `develop` cùng ngày, từ nhánh tích hợp `integration/develop/plan-cinema-scheduler`: [#53](https://github.com/hungnc051220/ncc-electron/pull/53) và [#54](https://github.com/hungnc051220/ncc-electron/pull/54) (theo dữ liệu thật), [#55](https://github.com/hungnc051220/ncc-electron/pull/55) (menu chuột phải, tự thêm ngày chiếu, khung chờ). Chưa UAT.

Còn phải làm, theo thứ tự:

1. DevOps deploy backend DEV. POS bản DEV do GitHub Actions tự build khi merge.
2. UAT với nhân viên rạp trên DEV (xem [Chưa kiểm tra](#chưa-kiểm-tra)). Sửa lỗi thì commit vào nhánh gốc trước, rồi mới đưa sang `develop`.
3. UAT đạt: mở PR từ hai nhánh gốc `feat/plan-cinema-scheduler` và `fix/main/plan-screening-overlap` vào `main` của từng repo.
4. Trước khi backend lên Production: xem log `Audit log error` của `PlanScreenings`. Từ PR #278, lỗi ghi nhật ký làm hỏng cả lần thêm hoặc dời suất, trước đây bị bỏ qua.

## Màn mới có gì

Thanh trên: chọn kế hoạch (Ctrl+K, tìm theo tên, lọc ngày lập, 3 nhóm trạng thái), Thêm kế hoạch, trạng thái, thông tin, thao tác duyệt. Bốn chế độ xem:

| Chế độ         | Dùng để                                                                                          |
| -------------- | ------------------------------------------------------------------------------------------------ |
| Xếp lịch       | Lịch một ngày, phòng × giờ. Kéo phim vào phòng, kéo suất để dời, bấm chỗ trống để thêm nhanh     |
| Bảng tuần      | Theo phim hoặc theo phòng × 7 ngày. Gõ `9h30 p3, 14h p1-3` trong ô, kéo để dời, giữ Ctrl để chép |
| Danh sách suất | Bảng giá, bán online, Ưu đãi U22, chọn nhiều suất                                                |
| Danh sách phim | Thêm, xóa, sắp thứ tự phim; số suất và khoảng ngày chiếu của từng phim                           |

Thêm hàng loạt: một phim × nhiều ngày × nhiều phòng × nhiều giờ × chuỗi suất liên tiếp. Thêm và dời suất có Hoàn tác.

## Quyết định của chủ dự án (28/12/2026)

1. Hộp xác nhận **Gửi duyệt** liệt kê suất trùng (trong kế hoạch và với kế hoạch khác) và phim chưa có suất. Chỉ nhắc, không chặn.
2. Không nhập lý do khi từ chối.
3. Kế hoạch chờ duyệt, đã duyệt vẫn sửa được phim và suất.
4. Gửi duyệt cần cả quyền `plan_cinema.approve` và `plan_cinema.update`.
5. Bảng tuần "Theo phim" không giới hạn kéo suất trong cùng một phim.
6. Kế hoạch bị từ chối (`status` 2) là **Đang cập nhật**; phần thông tin có thêm "Lần duyệt trước: Không chấp nhận".
7. Bỏ Lưu trữ và Khôi phục. Kế hoạch cũ có `status` 4 hiện trong nhóm Đã duyệt, không phải sửa dữ liệu.
8. Chặn trùng giờ với suất của kế hoạch khác, cách nhau ít nhất 5 phút, ở mọi thao tác thêm, dời, sao chép.

## Chỉnh giao diện sau khi xem dữ liệu thật (29/12/2026)

- **Dải ngày:** thẻ cao 48px, padding rộng hơn, thanh cuộn nằm dưới thẻ; ngày đang chọn luôn được đưa vào vùng nhìn thấy.
- **Khay phim:** kéo vạch giữa khay và lịch để đổi bề rộng (200px đến 50% màn), bấm đúp để về 248px. Cửa sổ nhỏ hơn thì khay tự thu còn tối đa một nửa. Bề rộng lưu ở `store/planDesk.store.ts`, giữ khi đổi kế hoạch và mở lại app. Tên phim hiện đủ, không cắt. Dòng "Hiển thị 6/12 suất": 6 suất trong ngày đang xem, 12 suất cả kế hoạch. Ẩn/hiện khay có chuyển động 200ms (`TraySplit.tsx`), tắt khi đang kéo vạch và khi máy bật giảm chuyển động.
- **Tên phòng:** database chỉ lưu số ("1", "12"); `roomLabel` thêm chữ "Phòng" khi hiển thị, không đổi dữ liệu.
- **Nhiều bản của một phim** (thường, 3D, INFINITY VISION, lồng tiếng): `filmEditions` lấy nhãn trong ngoặc của tên và gắn lên ô suất, chỉ khi kế hoạch có từ hai bản. 24 phim đầu không trùng màu.
- **Bộ chọn kế hoạch:** mở đúng nhóm trạng thái của kế hoạch đang xem.
- **Ngày chiếu do người lập tự thêm:** kế hoạch mới không có ngày nào. Dải ngày chỉ gồm ngày đã có suất và ngày người dùng thêm bằng nút lịch "Thêm ngày chiếu" (chọn liền được nhiều ngày; ngày đã qua và ngày đã có bị khóa). Không còn tự lấp khoảng trống giữa hai ngày.
  - Backend không có chỗ lưu ngày chưa có suất (`StartDate`, `EndDate` không ghi được qua API), nên ngày trống lưu ở `addedDays` của `store/planDesk.store.ts`: **chỉ thấy trên máy đã thêm**, cho tới khi ngày đó có suất.
  - Xóa hoặc dời hết suất thì ngày vẫn còn. "Xóa ngày" (chuột phải hoặc nút ⋮) mới bỏ ngày: ngày trống bỏ ngay, ngày còn suất thì cảnh báo và liệt kê suất; suất nào không xóa được thì ngày vẫn còn.
- **Hộp xác nhận:** mọi `modal.confirm` / `modal.warning` của màn này đặt `className: "confirm-flush"` (`assets/css/main.css`) để nội dung thẳng lề với icon, lề trái và phải đều 24px. Hộp xác nhận mới cũng cần class này.
- **Giá vé trong form thêm suất:** thanh Giá bảng / Nhập tay / Đồng giá cao 32px; giá ba loại ghế nằm trong một khung chia ba ô; căn cứ của giá (loại ngày, khung giờ, bảng giá, cách tính) là các dòng nhãn và giá trị do `getPlanPriceFacts` trả về. Lý do không áp U22 chỉ còn ở ô chọn Ưu đãi U22.
- **Khung chờ khi tải kế hoạch:** `components/PlanSkeleton.tsx` vẽ đúng vị trí thanh trạng thái, dải ngày, khay phim (theo bề rộng đã lưu) và lịch phòng của tab Xếp lịch, vì màn luôn mở lại ở tab này khi đổi kế hoạch. Đổi kích thước các phần đó thì sửa cả khung chờ.

## Menu chuột phải (29/12/2026)

`components/useContextMenu.tsx` là menu dùng chung (mở tại con trỏ, phím Menu hoặc Shift+F10, đóng bằng Esc, cuộn, bấm ra ngoài). `components/schedule/usePlanMenus.tsx` dựng menu của màn này; mọi mục gọi lại thao tác, quyền và hộp xác nhận đã có.

| Bấm vào                                          | Thao tác                                                                                                                              |
| ------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Suất chiếu (Xếp lịch, Bảng tuần, Danh sách suất) | Chi tiết, mở trong Xếp lịch, chuyển phòng, sao chép, thêm suất kế tiếp (sau 10 phút), bán online, chọn suất cùng phim trong ngày, xóa |
| Suất trong nhóm đang chọn                        | Sao chép, bán online, bỏ chọn, xóa cả nhóm                                                                                            |
| Chỗ trống, tên phòng, ô của Bảng tuần            | Thêm suất, thêm hàng loạt, chọn, sao chép, xóa các suất của phòng hoặc ô                                                              |
| Thẻ ngày, đầu cột ngày của Bảng tuần             | Mở ngày, thêm hàng loạt, chọn, sao chép, xóa ngày (có cảnh báo khi còn suất)                                                          |
| Phim (khay, Bảng tuần, Danh sách phim)           | Làm nổi, mở trong Xếp lịch, thêm suất, chọn, đưa lên đầu, xóa khỏi kế hoạch khi phim không còn suất                                   |

- Mục không dùng được thì mờ và ghi lý do ("Vướng suất 08:30", "Không có phòng trống", "Còn suất"). Suất đã qua ngày không sửa, xóa được; người chỉ xem chỉ có "Xem chi tiết" và "Mở trong Xếp lịch".
- Trong ô nhập và khi đang bôi đen chữ, menu Sao chép / Dán của ứng dụng (`configureContextMenu` ở main process) vẫn được dùng.
- Không có menu ở danh sách của bộ chọn kế hoạch và ở chỗ kế hoạch khác giữ phòng.
- Đã thử với backend giả: mọi menu trong Chrome; trong app Electron thật thì mở menu suất, xóa suất và menu gốc của ô nhập. Test: `usePlanMenus.test.tsx`.

Dữ liệu DEV: 5 kế hoạch Production từ 04/12/2026 đến 07/01/2027 đã chép vào `CinemaTicketDev` với Id 12138–12142 (`CreatedUser = prod_import_20261229`), kèm 31 phim còn thiếu. 7 phim có sẵn trên DEV bị lệch đã được sửa tên và thời lượng theo Production; giờ kết thúc của các suất cũ không tính lại.

## Quy tắc chống trùng

- Trước mỗi lần thêm hoặc dời, màn hình đọc lại lịch phòng rồi mới lưu; không đọc được thì không lưu. Các lượt thêm, dời chạy lần lượt.
- Backend kiểm lại khi lưu, với khóa theo phòng và ngày. Hai người thêm hoặc dời vào cùng một chỗ cùng lúc thì chỉ một người lưu được; người kia thấy "Trùng giờ với … của …" và suất ở nguyên vị trí cũ.
- Màn hình và backend dùng chung quy tắc: hai suất cùng phòng cách nhau ít nhất 5 phút; kế hoạch lưu trữ hoặc đã xóa không giữ phòng; kế hoạch **bị từ chối vẫn giữ phòng** vì nó đang ở Đang cập nhật. Muốn dùng lại chỗ đó thì xóa suất hoặc xóa kế hoạch bị từ chối.
- Suất cũ có `deleted = true` bị bỏ qua, giống backend. API hiện xóa hẳn suất nên cờ này chỉ còn ở dữ liệu cũ.
- Khi backend chưa có PR #278: thêm suất chỉ được backend kiểm một phần, dời suất thì không, nên hai người dời cùng lúc vẫn có thể trùng.

## Đối chiếu backend (`ncc-online-be-nestjs`)

- `GET /plan-cinema`, `GET /plan-screenings` lọc được `ne, in, like, between, or`; không giới hạn trên của `pageSize`. Danh sách suất không trả `versionCode` và tên kế hoạch nên màn hình tra thêm.
- `POST` và `PATCH /plan-screenings` (khi đổi ngày, giờ, phòng, phim) trả 400 `PLAN_SCREENING_TIME_CONFLICT` kèm `details.conflicts`, hoặc 409 `PLAN_SCREENING_SLOT_BUSY` khi chờ người khác lưu quá 10 giây. Chi tiết: `docs/agents/plan-screening-room-slot.md` của backend.
- `PATCH /plan-screenings/:id` từ chối suất đã có giao dịch (`PLAN_SCREENING_HAS_TRANSACTIONS`). Đổi lịch hoặc giá phải gửi `priceMode`; giá bảng phải kèm `pricingVersion`. Không gửi `u22Enabled` thì backend giữ thiết lập cũ, riêng ngày bị chặn thì tự tắt.
- Dời suất: giá bảng tra lại theo vị trí mới, giá nhập tay và Đồng giá giữ nguyên. Suất cũ chưa ghi nguồn giá: khớp giá bảng thì coi là giá bảng, lệch thì coi là nhập tay để không âm thầm đổi giá.
- Xóa kế hoạch còn suất và xóa phim còn suất đều bị từ chối. Màn hình tách sẵn phim còn suất trước khi gửi.
- Thêm nhiều suất là nhiều `POST`, 6 request mỗi lượt, không có transaction: suất lỗi được báo riêng, suất đã thêm vẫn giữ.

## Mã nguồn

Trong `src/renderer/src/features/planCinema/`:

- `PlanCinemaPage.tsx`, `components/PlanDesk.tsx`: khung màn và bốn chế độ xem.
- `hooks/usePlanWorkspace.ts`: dữ liệu của kế hoạch đang mở. `hooks/usePlanScheduler.tsx`: mọi thao tác ghi suất. `hooks/useComposer.ts`: form thêm suất. `hooks/useFilmActions.tsx`: phim.
- `components/plans`, `films`, `schedule`, `composer`: giao diện từng phần. `components/repricing`, `components/tabScheduling`: phần cũ còn dùng (đối chiếu giá, phụ thu, U22).
- `lib/`: hàm thuần (giờ, trùng giờ, giá, trạng thái, đọc ô Bảng tuần).

API thêm bộ lọc `statusGroup`, `name`, `ids` (`planCinemas.api.ts`) và `excludePlanCinemaId` (`planScreenings.api.ts`). `activeKey` giữ nguyên vì màn Lịch chiếu còn dùng.

## Chạy thử không cần backend

Thư mục `preview/` render đúng `PlanCinemaPage` thật; chỉ `api/client` và socket được thay bằng bản giả trong bộ nhớ. `preview/dist` nằm trong `.gitignore`:

```bash
cd docs/agents/plan-cinema-redesign/preview
node ../../../../node_modules/typescript/bin/tsc -p tsconfig.json
node ../../../../node_modules/vite/bin/vite.js build   # rồi mở dist/index.html bằng Chrome hoặc Edge
```

Thanh trên cùng đổi được cỡ màn hình, vai trò, tình huống (giá vừa đổi, mạng chậm, lỗi tải), sáng/tối.

Chạy app Electron thật với cùng backend giả (không đụng DEV): `node docs/agents/plan-cinema-redesign/preview/server.mjs 5199`, rồi đặt `apiBaseUrl` là `http://127.0.0.1:5199` trong `config.json` của một `--user-data-dir` riêng. Tài khoản nào cũng đăng nhập được.

## Đã kiểm tra (29/12/2026)

- **App Electron thật, backend thật (nhánh của PR #278) và SQL Server cục bộ, dữ liệu tự tạo:** 12/12 bước đạt: đăng nhập, kéo dời, hoàn tác, sửa giờ, thêm hàng loạt, danh sách suất, bảng tuần, gửi duyệt, và hai lần người khác chen vào đúng chỗ ngay trước khi POS lưu (dời, thêm). Sau mỗi thao tác ghi đều đọc lại database.
- **Màn thật trong Chrome, backend giả:** 85/85 bước đạt, gồm thêm, dời, hoàn tác, xóa, bảng tuần, phím tắt, giá đổi giữa chừng, lỗi tải, vai trò chỉ xem.
- **App Electron thật, backend giả:** `e2e/electron/plan-screening-mutation.spec.ts` 9/9 đạt, popup đóng sau 0,3–1,6 giây.
- **Vitest:** mọi test của màn này đạt (12 file trong `features/planCinema`, thêm `planCinema.api.test.ts` và `planScreeningMutations.test.tsx`).
- `npm run build` (gồm typecheck node và web) đạt; ESLint toàn repo 0 lỗi.

Test hỏng ở chỗ khác, nhánh này không sửa các file đó:

- `orders.api.test.ts`: 3 ca, hỏng cả khi chạy riêng.
- `PrintOnlineTicketsPage.test.tsx`: 1 ca ô tìm kiếm, vẫn quá giờ khi chạy riêng.
- `AccessHistoryPage`, `SmartPosTerminalsPage`: quá giờ khi chạy chung, đạt khi chạy riêng.
- `priceTables.test.tsx`: ca "edits and deletes go to the table shown…" hỏng cả khi chạy riêng, trên cả code chưa có menu chuột phải.
- `planScreening/components/Actions.test.tsx`: 93 đạt, 5 ca "Lấy hóa đơn" hỏng vì còn chờ form xuất hóa đơn khi bán, đã gỡ ở 1.0.131.

## Chưa kiểm tra

- Backend DEV hoặc Production và dữ liệu thật của rạp. Bản kiểm với backend thật ở trên chạy cục bộ, vài phim, sáu phòng, suất ngày 30/12/2026 (giá cũ).
- Suất từ 01/01/2027 (bảng giá theo ngày hiệu lực, phụ thu) trên backend thật.
- `e2e/electron/holiday-pricing-v32.spec.ts` đã sửa theo giao diện mới nhưng chưa chạy, vì cần backend nối database DEV và dữ liệu QA.
- Máy POS thật và thao tác của nhân viên rạp.
- Suất bắt đầu sau 00:00: chưa xử lý riêng, vẫn tính theo ngày chiếu như màn cũ.

## Số đo khi so sánh

Đo tự động bằng Chrome trên cùng kế hoạch 268 suất. Bài đo thao tác: thêm 6 suất của một phim trong một ngày (3 phòng × 2 giờ), tính từ khi đã mở kế hoạch; B đã mở đúng ngày.

| Phương án    | Suất thấy ở 1366×768 | Suất thấy ở 1920×1080 | Lần bấm chuột | Phím gõ |
| ------------ | -------------------- | --------------------- | ------------- | ------- |
| Màn cũ       | 5                    | 11                    | 42            | 132     |
| B, kéo thả   | 76 (đủ cả ngày)      | 76 (đủ cả ngày)       | 6             | 0       |
| B, hàng loạt | như trên             | như trên              | 7             | 14      |

## Khảo sát màn cũ (trước 29/12/2026)

### Vòng đời

| `status`      | Nghĩa         | Thao tác tiếp theo                                                 |
| ------------- | ------------- | ------------------------------------------------------------------ |
| 0 hoặc `null` | Đang cập nhật | Gửi duyệt: `PATCH { status: 1 }`                                   |
| 1             | Chờ duyệt     | Chấp nhận / không chấp nhận: `POST approve-reject`                 |
| 2             | Bị từ chối    | Nằm lẫn trong nhóm đang cập nhật, không có dấu hiệu; gửi duyệt lại |
| 3             | Đã duyệt      | Lưu trữ: `PATCH { status: 4 }`                                     |
| 4             | Lưu trữ       | Khôi phục: `PATCH { status: 3 }`                                   |

Quyền dùng trên màn: `plan_cinema` với `access, list, view, create, update, delete, approve`. Bật/tắt bán online của suất đã có nằm ở quyền `online_showtime_booking.update` (hoặc `plan_cinema.update`), trên màn khác.

### Bất cập

**Danh sách kế hoạch**

- Không tìm được theo tên, không thấy số lượng từng trạng thái.
- Bốn nhóm Collapse dùng chung một truy vấn: đổi nhóm sẽ thấy tạm dữ liệu nhóm cũ; đóng hết nhóm vẫn gọi API không lọc.
- Kế hoạch bị từ chối trông giống kế hoạch đang lập.

**Kế hoạch đang chọn**

- Gửi duyệt, duyệt, từ chối, lưu trữ chạy ngay khi bấm, không hỏi lại; xong thì kế hoạch bị bỏ chọn.
- Khối thông tin cao, tên rạp là chữ cố định, mô tả lặp hai lần.

**Tab phim**

- Cả dòng là vùng kéo với ngưỡng 1px, bấm chọn dễ thành kéo.
- Không chọn tất cả, không tìm, không thấy phim nào chưa có suất.
- Xóa phim còn suất chiếu bị backend từ chối, màn hình không báo trước.

**Tab giờ chiếu, phòng chiếu**

- Bảng phẳng. Ở 1366×768 chỉ thấy 5 suất trong khi một ngày có khoảng 76 suất.
- Mỗi lần thêm một suất qua popup, lưu xong popup đóng và xóa trắng.
- Trùng giờ chỉ báo khi bấm lưu, không nói trùng suất nào. Không thấy phòng đã bị kế hoạch khác giữ.
- Không sửa được giờ hay phòng, phải xóa rồi tạo lại.
- "Giá vé 1/2/3" thực tế là ghế đôi, thường, VIP.
- Cột "Kết thúc" sắp xếp theo giờ bắt đầu.
