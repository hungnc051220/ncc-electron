# Quản lý đại lý (Electron admin)

Màn hình **Hệ thống › Quản lý đại lý**: quản lý đại lý bán vé qua Partner API V2 (thông tin chung, bảo mật kết nối, hoạt động & trạng thái, giao dịch, hướng dẫn kết nối). Đại lý gọi API bằng **API Key + Secret Key, ký HMAC từng request** (`NCC-HMAC-SHA256`), không còn OAuth2 client credentials. Backend: module `src/modules/partner-api` của `ncc-online-be-nestjs` (prefix `/api/pos/partners`, migration `database/mssql/20261210_01_partner_management.*.sql`). Hợp đồng API lấy từ code backend (controller/DTO/service), không tự suy diễn.

> **CHẶN PHÁT HÀNH:** phần **Bảo mật kết nối** (API Key / Secret Key, IP Whitelist, giới hạn request, khoá kết nối) **không được lên production** khi lỗi "nhân viên tự cấp quyền" còn mở. Xem [Release gate](#release-gate-chặn-phát-hành).

## Vị trí trong app

- Menu **Hệ thống → Quản lý đại lý** (ngay sau "Quản lý SmartPOS"), route `#/partners` (danh sách) và `#/partners/:id?tab=info|security|status|transactions|guide` (chi tiết), cả hai bọc `withAccess("partners")` (cần `partners.access`). `?tab=` lạ hoặc cũ (`connection`, `activity`) mở tab "Thông tin chung".
- Mã nguồn:
  - `src/shared/types/partner.types.ts`: kiểu dữ liệu theo DTO backend.
  - `src/renderer/src/api/partners.api.ts`: mọi route `/api/pos/partners` (không log).
  - `src/renderer/src/hooks/partners/*`: React Query, key `["partners", ...]`; mutation ghi làm mới toàn bộ key (lỗi 404/409 cũng làm mới).
  - `features/partners/PartnersPage.tsx`: danh sách, tìm (mã, tên, người liên hệ), lọc trạng thái, phân trang server, băng môi trường máy chủ, cảnh báo khi Partner API chưa sẵn sàng.
  - `features/partners/PartnerDetailPage.tsx`: tiêu đề (tên, mã, trạng thái, tag "Đã khoá kết nối", môi trường máy chủ), băng đỏ khi đang khoá, 5 tab.
  - `features/partners/components/`: `PartnerInfoTab` + `PartnerFormModal` (thông tin chung, thêm/sửa), `PartnerSecurityTab` + `PartnerSecurityModal` (IP Whitelist, giới hạn request, danh sách API Key), `PartnerCredentialModals` (cấp, thay, thu hồi API Key), `PartnerSecretModal` (Secret Key một lần), `PartnerStatusTab` + `PartnerStatusModal` + `PartnerLockModals` (trạng thái bán vé, khoá / mở khoá kết nối), `PartnerActivityTab` (lịch sử hoạt động, nằm trong tab "Hoạt động & trạng thái"), `PartnerTransactionsTab`, `PartnerGuideTab`, `TypedCodeField` (gõ mã đại lý để xác nhận), `CopyButton`, `PartnerTags`.
  - `features/partners/partner.utils.ts`: quyền, nhãn, bảng chuyển trạng thái, kiểm tra mã / tên miền / IP / hạn API Key, câu xác nhận khoá, thông báo "chưa sẵn sàng", cửa sổ ngày giao dịch, phân loại lỗi (`classifyPartnerError`).
- `lib/utils.ts`: `formatPaymentMethod("Payments.Partner.<MÃ>")` → "Đại lý <MÃ>" (`partnerCodeOfPaymentMethod`, cùng quy tắc mã với backend); nhãn cũ giữ nguyên.
- Lịch sử truy cập: model `Partner` ("Đại lý") và `PartnerCredential` ("API Key đại lý") trong `features/accessHistory/accessHistory.registry.ts` (xem [Lịch sử hoạt động](../access-history.md)).

## Hợp đồng API (admin, `/api/pos/partners`)

| Route                                        | Quyền backend (`PartnerAdminAccessService`) | Dùng ở                                                   |
| -------------------------------------------- | ------------------------------------------- | -------------------------------------------------------- |
| `GET /`                                      | `partners` `access` / `list` / `view`       | Danh sách                                                |
| `GET /connection-info`                       | `partners` `access` / `list` / `view`       | Băng môi trường, Hướng dẫn kết nối, Base URL trong modal |
| `GET /:id`                                   | `partners` `access` / `list` / `view`       | Chi tiết (kèm cài đặt bảo mật, khoá, truy cập gần nhất)  |
| `POST /`, `PUT /:id`                         | `partners.create`, `partners.update`        | Thêm / sửa thông tin chung                               |
| `PATCH /:id/status`                          | `partners.approve`                          | Kích hoạt, Tạm dừng / Tiếp tục bán vé mới                |
| `GET /:id/transactions`, `GET /:id/activity` | `partners.view`                             | Giao dịch, Lịch sử hoạt động                             |
| `PUT /:id/security`                          | `partner_credentials.update`                | IP Whitelist + giới hạn request/phút (thay toàn bộ)      |
| `POST /:id/lock`, `POST /:id/unlock`         | `partner_credentials.update`                | Khoá / mở khoá kết nối                                   |
| `GET /:id/credentials`                       | `partner_credentials.view`                  | Danh sách API Key                                        |
| `POST /:id/credentials`                      | `partner_credentials.create`                | Cấp API Key                                              |
| `POST /:id/credentials/:credentialId/rotate` | `partner_credentials.update`                | Thay API Key                                             |
| `POST /:id/credentials/:credentialId/revoke` | `partner_credentials.delete`                | Thu hồi API Key                                          |

Sửa thông tin chung, đổi trạng thái, sửa bảo mật, khoá / mở khoá gửi `version` của bản đang mở (khoá lạc quan): `409 PARTNER_VERSION_CONFLICT` → báo "người khác vừa thay đổi", nạp lại bản mới nhất. Cấp / thay / thu hồi API Key không có `version`. Các route cũ "dừng khẩn cấp" (thu hồi mọi credential) và "sửa IP theo từng credential" không còn: IP thuộc đại lý, khẩn cấp thì **Khoá kết nối**.

## Quyền

Hai key trong `permissions/definitions.ts`, trùng hai dòng `PermissionCatalog` của migration backend (migration **không** cấp cho nhóm nào). Từ bản sửa G-1 ngày 11/12/2026 của backend (#186, trần quyền), không ai cấp được qua "Phân quyền" một hành động mà chính mình chưa có, nên hai key mới phải được DBA seed bootstrap cho nhóm quản trị trên từng môi trường (mục F-2 trong `docs/agents/partner-management-v1/34-go-live-checklist.md` của backend). Sau đó quản trị cấp tiếp cho nhóm khác ở "Phân quyền", trong phạm vi hành động mình đang có (thiếu thì nhận `403 PERMISSION_ESCALATION_DENIED`). Backend kiểm tra lại mọi route; ẩn / khoá nút ở Electron chỉ là tiện dụng.

| Key (nhãn ở Phân quyền)                          | Hành động                           | Ý nghĩa trên màn hình                                                         |
| ------------------------------------------------ | ----------------------------------- | ----------------------------------------------------------------------------- |
| `partners` ("Quản lý đại lý")                    | `access`                            | Thấy menu, mở route (guard)                                                   |
|                                                  | `access` / `list` / `view` (bất kỳ) | Danh sách, chi tiết, cài đặt bảo mật (chỉ xem), hướng dẫn kết nối             |
|                                                  | `view`                              | Tab Giao dịch và Lịch sử hoạt động (backend chỉ nhận `view`)                  |
|                                                  | `create` / `update`                 | Thêm đại lý / sửa thông tin chung (mã cố định)                                |
|                                                  | `approve` ("Duyệt")                 | Kích hoạt, Tạm dừng bán vé mới, Tiếp tục bán vé mới                           |
| `partner_credentials` ("Bảo mật kết nối đại lý") | `view` ("Chi tiết")                 | Danh sách API Key (không bao giờ có Secret Key)                               |
|                                                  | `create` ("Thêm")                   | Cấp API Key                                                                   |
|                                                  | `update` ("Sửa")                    | Thay API Key, sửa IP Whitelist + giới hạn request, **khoá / mở khoá kết nối** |
|                                                  | `delete` ("Xóa")                    | Thu hồi API Key                                                               |

- Thiếu quyền: fail-closed, không gửi request (danh sách, API Key, giao dịch, lịch sử). Nút thiếu quyền ở tab "Hoạt động & trạng thái" vẫn hiện nhưng khoá, tooltip nói rõ quyền cần ("Cần quyền “Duyệt” của mục Quản lý đại lý", "Cần quyền “Sửa” của mục Bảo mật kết nối đại lý").
- Cấp / thay / thu hồi trên UI cần thêm `partner_credentials.view` (bảng là nơi đặt nút); thiếu `view` thì tab hiện thông báo xin quyền "Chi tiết". Backend cho phép cấp chỉ với `create`, UI chủ động chặt hơn.
- `partner_credentials` không có `access`: route `/partners/credentials` trong catalog chỉ là nhãn nhóm quyền, không phải trang.

## Màn hình

### Danh sách

STT, mã, tên (bấm mở chi tiết), trạng thái (+ lý do, tag "Đã khoá kết nối"), người liên hệ, "API Key / truy cập" (số API Key hiệu lực hoặc "Chưa có API Key"; "Truy cập <giờ>" hoặc "Chưa có request"), cập nhật; menu ⋯: Xem chi tiết / Sửa thông tin. `scroll.x = 960` (tổng độ rộng cột), vừa 1024×768: không cuộn ngang trang lẫn bảng. Băng môi trường máy chủ (Sandbox / Production) và cảnh báo khi `connection-info.available = false` (lý do theo `unavailableReason`: `DISABLED`, `ENVIRONMENT_NOT_SET`, `ENCRYPTION_KEYS_INVALID`, `TRUSTED_PROXIES_INVALID`).

### Thông tin chung (thêm / sửa)

- Mã: chữ in hoa A–Z, số, `_`; bắt đầu bằng chữ; 2–30 ký tự (tự bỏ khoảng trắng, viết hoa khi gõ); không đổi được sau khi tạo. Lỗi trùng / dành riêng mã, tên hiện ngay dưới ô; sau lỗi trùng mã chỉ cần sửa mã rồi bấm lại cùng nút.
- Tên ≤ 100 ký tự (hiện trước nhãn báo cáo "Đại lý <tên>"), người liên hệ, email, SĐT (`^[0-9+().\s-]{6,30}$`), ghi chú ≤ 1000.
- **Phạm vi được cấp phép**: "Tên miền / ứng dụng được cấp phép" (tối đa 20 mục, mỗi mục ≤ 150 ký tự, bỏ trùng không phân biệt hoa thường); "Cho phép phân phối lại" — bật thì bắt buộc "Căn cứ phê duyệt phân phối lại".
- Sửa gửi đủ mọi trường (trống = `null`, vì backend ghi đè) và `version` của bản đang mở. `PARTNER_VERSION_CONFLICT` → khoá nút Lưu, nút "Tải lại bản mới nhất" nạp lại form (bỏ phần đang sửa) rồi mới lưu được.

### Bảo mật kết nối

- Băng môi trường máy chủ (`serverEnvironment` / `connection-info.environment`): Sandbox (xanh) hoặc Production (đỏ, cảnh báo bán thật); chưa cấu hình → không cấp được API Key.
- **IP Whitelist + giới hạn request** (thuộc đại lý, áp cho mọi API Key; chỉ sửa với `partner_credentials.update`, `PUT :id/security` thay toàn bộ kèm `version`):
  - Mỗi dòng một IPv4 / IPv6 hoặc dải CIDR (IPv4 /16–/32, IPv6 /48–/128), tối đa 20; không nhận `0.0.0.0` / `::`; IPv4 dạng `::ffff:` đổi về IPv4, chữ thường, bỏ trùng (cùng quy tắc `auth/partner-ip.ts` của backend). Lỗi phía máy chủ (`PARTNER_IP_WHITELIST_INVALID`) hiện dưới ô nhập.
  - Bật whitelist mà danh sách trống = **mọi request bị từ chối** (cảnh báo ở tab và trong hộp sửa). Tắt whitelist bắt buộc "Lý do ngoại lệ" (`ipWhitelistNote`); danh sách IP được giữ để bật lại.
  - Giới hạn request/phút: 10–6000, để trống = mặc định máy chủ (hiện "(mặc định máy chủ)" hoặc "(riêng cho đại lý)" cạnh giá trị hiệu lực).
- **API Key** (`partner_credentials.view`; ẩn mặc định bản đã thu hồi / hết hạn, có công tắc hiện): API Key + sao chép, dòng phụ "Credential #<id>" (để đối chiếu với Lịch sử hoạt động), môi trường, trạng thái (Hiệu lực / Đang chuyển tiếp + giờ hết hạn / Hết hạn / Đã thu hồi + người, lý do), hạn dùng, lần dùng gần nhất + IP, người tạo. Không hiện `secretHint` hay bất kỳ phần nào của Secret Key.
- Giới hạn backend: tối đa 2 API Key còn dùng được mỗi môi trường (bản đang chuyển tiếp vẫn tính). Đủ 2 thì nút Cấp khoá kèm lý do; Thay chỉ cho 0 giờ chuyển tiếp.
- **Cấp**: ngày hết hạn không bắt buộc (trống = không thời hạn; chọn ngày → `<ngày>T23:59:59+07:00`, phải sau hiện tại và không quá 730 × 24 giờ, cùng phép tính với backend), ghi chú ≤ 500. Cảnh báo trước khi cấp nếu kết nối đang khoá hoặc whitelist bật mà trống.
- **Thay** tạo **API Key mới + Secret Key mới** (đại lý phải cập nhật cả hai); bản cũ dùng thêm 0–168 giờ (mặc định 24); 0 giờ = thu hồi bản cũ ngay, phải gõ mã đại lý. Chỉ thay được bản đang hiệu lực, chưa bị thay, cùng môi trường máy chủ.
- **Thu hồi**: chỉ bản cùng môi trường máy chủ (backend trả `PARTNER_CREDENTIAL_ENVIRONMENT_MISMATCH` với bản của môi trường khác, nên Electron ẩn nút; thu hồi ở máy chủ của môi trường đó); bắt buộc lý do + gõ mã đại lý; mọi server từ chối credential đã thu hồi chậm nhất sau 60 giây (thường ngay lập tức: backend giữ bản xác thực trong bộ nhớ tối đa 60 giây), không hoàn tác.

### Hoạt động & trạng thái

Thông tin: trạng thái bán vé (+ lý do), kết nối (Đang mở / Đã khoá + thời điểm, người, lý do), truy cập gần nhất (request xác thực thành công, chính xác tới 5 phút), "Đơn đang giữ ghế" (`<n> đơn chờ đại lý xác nhận`), số API Key hiệu lực (mọi môi trường). Bên dưới là hướng dẫn hai cách dừng bán và **Lịch sử hoạt động** của đại lý.

| Trạng thái / thao tác                                                      | Hệ quả (đúng hành vi backend)                                                                                                                                                                                          |
| -------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chờ tích hợp                                                               | Đã tạo hồ sơ, cấp được API Key nhưng máy chủ từ chối mọi request của đại lý cho tới khi kích hoạt                                                                                                                      |
| Hoạt động                                                                  | Gọi Partner API, tạo đơn                                                                                                                                                                                               |
| **Tạm dừng bán vé mới** (dừng có kiểm soát, `partners.approve`)            | Không nhận đơn mới; đơn đang giữ ghế vẫn xác nhận / huỷ được, tra cứu vẫn chạy. "Tiếp tục bán vé mới" bất cứ lúc nào. Bắt buộc lý do + gõ mã đại lý                                                                    |
| **Khoá kết nối** (khẩn cấp, `partner_credentials.update`, `POST :id/lock`) | Mọi server từ chối mọi request chậm nhất sau 60 giây (thường ngay lập tức), kể cả xác nhận đơn đang giữ ghế. Không huỷ vé/đơn đã thanh toán, không hoàn tiền tự động. Mở khoá được (`POST :id/unlock`, lý do tuỳ chọn) |

- Hộp khoá hiện nguyên văn `partnerLockImpactText(pendingOrderCount)` ("Mọi server từ chối request Partner API của đại lý chậm nhất sau 60 giây (thường ngay lập tức). Vé/đơn đã thanh toán KHÔNG bị huỷ, … Khuyến nghị: Tạm dừng bán vé mới trước, chờ hết thời gian giữ ghế rồi mới khoá (trừ trường hợp khẩn cấp).") với số đơn đang giữ ghế mới nhất (mở hộp là làm mới chi tiết); bắt buộc lý do + gõ mã đại lý.
- Khi đang khoá, mọi tab hiện băng đỏ "Đã khoá kết nối: mọi request Partner API của đại lý đang bị từ chối trên tất cả server." kèm lý do, thời điểm, người khoá; tag "Đã khoá kết nối" ở tiêu đề và danh sách.
- Hộp đổi trạng thái / khoá giữ `version` lúc mở (dữ liệu làm mới ngầm không "nuốt" thay đổi của người khác); xung đột → nạp lại.

### Giao dịch

Đơn đại lý theo ngày tạo, giờ Việt Nam: chọn khoảng ngày (mặc định 7 ngày gần nhất, tối đa 31 ngày, không chọn ngày tương lai) → gửi `from = <ngày đầu>T00:00:00+07:00`, `to = <ngày sau ngày cuối>T00:00:00+07:00`; lọc trạng thái; phân trang server 50 dòng. Cột: mã đơn NCC, mã đơn đại lý (sao chép), trạng thái, số tiền (cảnh báo nếu số đã trả khác), số ghế, suất chiếu, mã thanh toán, thời gian tạo/xác nhận/hủy.

### Hướng dẫn kết nối

Từ `GET connection-info`: môi trường, Base URL (sao chép), phiên bản đặc tả, thuật toán ký (`NCC-HMAC-SHA256`), lệch giờ tối đa (vd "300 giây (5 phút)"), giới hạn request/phút mặc định; các bước cho đại lý với 4 header ký `X-NCC-Api-Key`, `X-NCC-Timestamp`, `X-NCC-Nonce`, `X-NCC-Signature`; 429 `RATE_LIMITED` kèm `Retry-After`. Khi `available = false` hiện lý do như ở danh sách.

### Lịch sử hoạt động

Dùng lại `ActivityHistoryTable` + `ActivityDetailsDrawer` của Lịch sử truy cập (cột cố định, tổng 1360px như màn gốc: ở 1024px bảng cuộn ngang bên trong, trang không cuộn ngang). Dòng log không có `entityId` nên FE gán id đại lý: dòng `Partner` mang tên đại lý hiện tại; dòng `PartnerCredential` mang **"Credential #<credentialId>"** lấy từ chính bản ghi (backend không ghi API Key vào audit; API Key chỉ xem ở tab Bảo mật kết nối, nơi mỗi API Key có dòng "Credential #<id>" để đối chiếu). Thay API Key hiện "Thay thế cho: Credential #<id cũ>" và thời gian chuyển tiếp.

## Xử lý Secret Key

Backend trả `secretKey` **một lần** trong phản hồi cấp (`POST :id/credentials`) và thay (`POST .../rotate`) dạng `{ credential, secretKey }`; NCC chỉ lưu bản mã hoá.

- Secret đi thẳng từ phản hồi vào state của tab Bảo mật kết nối qua callback (`PartnerSecretSink` trong `hooks/partners/usePartnerMutations.ts`); kết quả mutation chỉ là metadata API Key, nên **MutationCache / QueryCache của React Query không bao giờ giữ Secret Key** (React Query không persist, không gắn devtools).
- `PartnerSecretModal` ("API Key mới: Secret Key CHỈ HIỂN THỊ MỘT LẦN"): cảnh báo chỉ hiển thị một lần, NCC chỉ lưu bản mã hoá; API Key + Secret Key + hạn dùng + Base URL; Secret Key mặc định che (chỉ có trong DOM khi bấm "Hiện"), tự che sau 30 giây; nút sao chép (`navigator.clipboard.writeText`, thông báo không lặp lại giá trị); không đóng bằng X / bấm nền / Esc; nút "Đóng" chỉ bật sau khi tick "Tôi đã lưu..."; khi đóng, tab xoá secret khỏi state (`destroyOnHidden`, modal bị gỡ khỏi DOM).
- Không ghi Secret Key vào console/log, `localStorage`/`sessionStorage` (store Zustand persist chỉ có auth + quyền), IndexedDB, URL/query (`?tab=` không chứa dữ liệu), history state, thông báo lỗi.
- Rà soát lớp HTTP/log (12/2026): Axios renderer (`api/client.ts`) chỉ gắn token và refresh 401, không log request/response; gọi API đại lý đi thẳng từ renderer, **không qua IPC**; main process chỉ ghi `export-ticket.log` (in vé) và `updater.log`; app không có SDK báo lỗi (Sentry…). Không cần redaction thêm.
- Lưu ý vận hành: DevTools bị tắt ở bản đóng gói trừ khi đặt `APP_ENABLE_DEVTOOLS=true`. Khi DevTools mở, tab Network thấy phản hồi cấp/thay (gồm Secret Key): **không bật `APP_ENABLE_DEVTOOLS` trên máy dùng để cấp API Key**. Secret đã sao chép nằm trong clipboard hệ điều hành: dán xong vào kênh bàn giao bảo mật thì nên xoá clipboard.
- Test: `PartnerDetailPage.test.tsx` (cấp / thay: Secret Key một lần, không còn trong DOM sau khi đóng, không có trong `sessionStorage`/`localStorage`, QueryCache, MutationCache, mọi `console.*`, location của router, `window.location`, `history.state`; tự che sau 30 giây); e2e `e2e/electron/partner-management.spec.ts` kiểm tra lại trên Electron thật với backend giả.

## Release gate (CHẶN PHÁT HÀNH)

Không đưa phần **Bảo mật kết nối** lên production khi lỗi **tự cấp quyền** còn mở: mọi nhân viên đăng nhập POS (kể cả thu ngân) gọi thẳng API là tự cấp được `partner_credentials.*` (rồi cấp / thay API Key, đọc Secret Key, tắt IP Whitelist, khoá / mở khoá kết nối), nên ma trận quyền mất tác dụng.

- Backend `ncc-online-be-nestjs`, `src/modules/permission/permission.controller.ts` (kiểm lại 10/12/2026):
  - L11, L13: cả controller `api/pos/permissions` chỉ có `@AuthStaff()`, không kiểm quyền.
  - L40: `POST /api/pos/permissions/roles/update` ghi quyền của bất kỳ nhóm nào (không kiểm `user_roles.update`).
  - L51: `POST /api/pos/permissions/users/update` ghi quyền riêng của bất kỳ người dùng nào, kể cả chính mình.
  - L32–L37: `POST /api/pos/permissions/staff` nhận `userId` từ body (đọc được quyền của người khác).
- Electron (chỉ là lớp giao diện, sửa ở đây **không** đóng được lỗi): `src/renderer/src/features/userRoles/UserRolesPage.tsx` L316 (`onUpdate` gửi toàn bộ ma trận) và L389–L392 (nút "Lưu thay đổi" không kiểm `user_roles.update`); `src/renderer/src/router.tsx` L102–L103 (route `/user-roles` chỉ cần `user_roles.access`).
- Điều kiện mở: backend kiểm quyền phía server cho các route ghi quyền (và lấy `userId` từ token) + test; sau đó mới cấp `partner_credentials` cho nhóm phụ trách trên production. Task này **không** sửa trình phân quyền.
- Bản sửa backend (Draft PR vào `develop`, **chưa merge, chưa deploy** nên gate vẫn đóng):
  - #186 `bug/permission-self-grant` (G-1). Route ghi quyền cần `user_roles.update`. Bản 11/12 thêm trần quyền: chỉ bật hoặc tắt được hành động mình đang có, trên mọi nhóm và người dùng (`403 PERMISSION_SELF_GRANT_DENIED` / `PERMISSION_ESCALATION_DENIED`), và chặn tự bỏ `user_roles.update` (`PERMISSION_SELF_LOCKOUT_DENIED`).
  - #187 `bug/permission-catalog-auth` (SEC-21).
  - #188 `bug/permission-staff-audit-log` (SEC-22: chỉ đọc quyền của chính mình).
  - #189 `bug/staff-role-assignment-guard` (API nhân viên kiểm `users.*` / `user_roles.update`).
  - #190 `bug/staff-api-partner-token` (SEC-01, phần N2).
  - #192 `bug/staff-reset-password-otp` (SEC-03).
  - #198 `bug/staff-search-sort-role-filter` (SEC-23).

  Phía Electron: #19 (nút "Lưu thay đổi" của màn Phân quyền cần `user_roles.update`) và #20 (giữ đủ nhóm khi sửa / ẩn nhân viên). Trạng thái và thứ tự merge: `docs/agents/partner-management-v1/HANDOFF.md` và `37-pr-integration-release-plan.md` của repo backend.

## Khoảng trống / quan sát backend (chưa xử lý, không tự bịa hành vi)

1. Dòng log `PartnerActivityDto` không có `entityId` (audit `EntityId` = id đại lý cho cả hai model): FE tự gán; credential nhận diện qua `credentialId` trong giá trị log.
2. Thay với 0 giờ ghi lý do thu hồi cố định "Thay thế bằng credential mới, không có thời gian chuyển tiếp" (hiện nguyên văn ở bảng và lịch sử).
3. Thiết kế yêu cầu thao tác API Key trên Production cần thêm người thứ hai duyệt; backend chỉ kiểm `partner_credentials.*`. UI chỉ thêm bước gõ mã xác nhận (thu hồi, thay 0 giờ, khoá, tạm dừng).
4. IP đem so với whitelist là IP socket, hoặc (khi socket là proxy tin cậy trong `PARTNER_TRUSTED_PROXIES`) IP đầu tiên không tin cậy đọc từ phải sang trái của `X-Forwarded-For` (`resolveClientIp`, `auth/partner-ip.ts`); cấu hình sai → `TRUSTED_PROXIES_INVALID`, Partner API từ chối mọi request. Cần xác nhận hạ tầng proxy/CDN trước khi bán thật.
5. Quy tắc IP của backend dựa trên `net.isIP` và so chuỗi: nhận IPv6 có zone ID (`fe80::1%eth0`) và dạng không rút gọn của địa chỉ "không xác định" (`0:0:0:0:0:0:0:0`, `0::`) dù chặn `0.0.0.0` / `::`. FE cố ý dùng đúng quy tắc này để không lệch với backend; nếu backend siết lại thì sửa `isValidWhitelistEntry` cùng lúc.
6. `GET :id/transactions` trả `total = 0` khi trang vượt quá số dòng (tổng tính từ chính các dòng trả về).

## Kiểm thử

- Unit (Vitest): `api/partners.api.test.ts`, `features/partners/partner.utils.test.ts`, `features/partners/PartnersPage.test.tsx`, `features/partners/PartnerDetailPage.test.tsx`, `features/partners/partnerRouting.test.ts` (router + menu + catalog khớp nhau), `features/accessHistory/accessHistory.domain.test.ts` (model Partner/PartnerCredential, "Credential #<id>"), `lib/utils.test.ts` (nhãn `Payments.Partner.<MÃ>`).
- E2E (tùy chọn, backend giả có trạng thái bằng `page.route`, không gọi mạng thật): build vào thư mục riêng để không ghi đè `out/` của phiên `electron-vite dev` đang chạy, rồi chạy và xoá kết quả:

  ```sh
  npx electron-vite build --outDir out-e2e-partners
  PARTNER_E2E=1 PARTNER_E2E_APP_DIR=out-e2e-partners npx playwright test -c playwright.electron.config.ts e2e/electron/partner-management.spec.ts --trace off
  rm -rf out-e2e-partners test-results
  ```

  Spec tự tạo `package.json` tối thiểu trong thư mục build và bỏ `ELECTRON_RUN_AS_NODE` / `ELECTRON_RENDERER_URL` khỏi môi trường Electron. Ảnh chỉ chụp khi đặt `PARTNER_E2E_SHOTS=<thư mục ngoài repo>`; không commit ảnh / `test-results` / thư mục build. Nút chính của hộp thoại tìm theo `.ant-modal-footer .ant-btn-primary`: khi cửa sổ bị ẩn / thu nhỏ, icon "loading" của antd có thể còn trong nút, làm tên truy cập thành "loading Thêm đại lý" và locator theo tên chính xác hụt.

## Checkpoint

- Nhánh `feat/partner-management-v1` (tách từ `develop`), push lên `origin` (hungnc051220/ncc-electron) và mở Draft PR vào `develop` ngày 10/12/2026; **chưa merge, chưa release**. Đã chuyển sang hợp đồng HMAC (API Key + Secret Key, IP Whitelist theo đại lý, giới hạn request, khoá kết nối, phạm vi cấp phép). Cần backend nhánh `feature/partner-management-v1` (repo backend).
- Còn lại: smoke với backend thật (DB E2E reset), cấp quyền thử cho một nhóm QA, chụp màn 1024×768 sáng/tối; chờ đóng lỗi tự cấp quyền trước khi phát hành phần Bảo mật kết nối.
