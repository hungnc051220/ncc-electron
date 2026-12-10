# Quản lý đại lý (Electron admin)

Màn hình **Hệ thống › Quản lý đại lý**: quản lý đại lý bán vé qua Partner API V2 (hồ sơ, trạng thái, thông tin kết nối, giao dịch, lịch sử). Backend: module `src/modules/partner-api` của `ncc-online-be-nestjs` (prefix `/api/pos/partners`, migration `database/mssql/20261210_01_partner_management.*.sql`). Hợp đồng API lấy từ code backend (controller/DTO/service), không tự suy diễn.

> **CHẶN PHÁT HÀNH:** phần thông tin kết nối (client ID / client secret / IP) **không được lên production** khi lỗi "nhân viên tự cấp quyền" còn mở. Xem [Release gate](#release-gate-chặn-phát-hành).

## Vị trí trong app

- Menu **Hệ thống → Quản lý đại lý** (ngay sau "Quản lý SmartPOS"), route `#/partners` (danh sách) và `#/partners/:id?tab=info|connection|transactions|activity` (chi tiết), cả hai bọc `withAccess("partners")` (cần `partners.access`).
- Mã nguồn:
  - `src/shared/types/partner.types.ts`: kiểu dữ liệu theo DTO backend.
  - `src/renderer/src/api/partners.api.ts`: mọi route `/api/pos/partners` (không log).
  - `src/renderer/src/hooks/partners/*`: React Query, key `["partners", ...]`; mutation ghi làm mới toàn bộ key (lỗi 404/409 cũng làm mới).
  - `features/partners/PartnersPage.tsx`: danh sách, tìm (mã, tên, người liên hệ), lọc trạng thái, phân trang server, băng thông báo môi trường máy chủ.
  - `features/partners/PartnerDetailPage.tsx`: chi tiết 4 tab, tab đang mở nằm trong `?tab=`.
  - `features/partners/components/`: `PartnerFormModal` (thêm/sửa), `PartnerStatusModal` (đổi trạng thái), `PartnerInfoTab`, `PartnerConnectionTab`, `PartnerCredentialModals` (cấp, thay, thu hồi, dừng khẩn cấp, danh sách IP), `PartnerSecretModal` (secret một lần), `PartnerTransactionsTab`, `PartnerActivityTab`, `TypedCodeField` (gõ mã đại lý để xác nhận), `CopyButton`, `PartnerTags`.
  - `features/partners/partner.utils.ts`: quyền, nhãn, bảng chuyển trạng thái, kiểm tra mã/IP, cửa sổ ngày giao dịch, phân loại lỗi (`classifyPartnerError`).
- `lib/utils.ts`: `formatPaymentMethod("Payments.Partner.<MÃ>")` → "Đại lý <MÃ>" (`partnerCodeOfPaymentMethod`, cùng quy tắc mã với backend); nhãn cũ giữ nguyên.
- Lịch sử truy cập: model `Partner` ("Đại lý") và `PartnerCredential` ("Thông tin kết nối đại lý") trong `features/accessHistory/accessHistory.registry.ts`.

## Quyền

Hai key trong `permissions/definitions.ts`, trùng hai dòng `PermissionCatalog` của migration backend (migration **không** cấp cho nhóm nào; quản trị tự cấp ở "Phân quyền"). Backend kiểm tra lại mọi route (`PartnerAdminAccessService`); ẩn nút ở Electron chỉ là tiện dụng.

| Key                   | Hành động                           | Ý nghĩa trên màn hình                                              |
| --------------------- | ----------------------------------- | ------------------------------------------------------------------ |
| `partners`            | `access`                            | Thấy menu, mở route (guard)                                        |
|                       | `access` / `list` / `view` (bất kỳ) | Danh sách, chi tiết, hướng dẫn kết nối                             |
|                       | `view`                              | Tab Giao dịch và Lịch sử hoạt động (backend chỉ nhận `view`)       |
|                       | `create` / `update`                 | Thêm đại lý / sửa thông tin (mã cố định)                           |
|                       | `approve` ("Duyệt")                 | Kích hoạt, Tạm dừng, Cho hoạt động lại                             |
| `partner_credentials` | `view`                              | Bảng thông tin kết nối (chỉ metadata; secret chỉ còn 4 ký tự cuối) |
|                       | `create`                            | Cấp thông tin kết nối                                              |
|                       | `update`                            | Thay (secret mới), sửa danh sách IP                                |
|                       | `delete`                            | Thu hồi một thông tin kết nối, Dừng khẩn cấp                       |

- Thiếu quyền: fail-closed, không gửi request (danh sách, credential, giao dịch, lịch sử).
- Các thao tác thông tin kết nối trên UI cần thêm `partner_credentials.view` (bảng là nơi đặt nút). Backend cho phép cấp chỉ với `create`, UI chủ động chặt hơn.
- `partner_credentials` không có `access`: route `/partners/credentials` trong catalog chỉ là nhãn nhóm quyền, không phải trang.

## Màn hình

### Danh sách

STT, mã, tên (bấm mở chi tiết), trạng thái (+ lý do), người liên hệ, số thông tin kết nối hiệu lực, cập nhật; menu ⋯: Xem chi tiết / Sửa thông tin. Không có thao tác credential ở danh sách. `scroll.x = 960`, vừa 1024×768.

### Thêm / sửa

- Mã: chữ in hoa A–Z, số, `_`; bắt đầu bằng chữ; 2–30 ký tự (tự bỏ khoảng trắng, viết hoa khi gõ); không đổi được sau khi tạo.
- Tên ≤ 100 ký tự (hiện trước nhãn báo cáo "Đại lý <tên>"), người liên hệ, email, SĐT (`^[0-9+().\s-]{6,30}$`), ghi chú ≤ 1000.
- Sửa gửi đủ 5 trường (trống = `null`, vì backend ghi đè cả trường không gửi) và `version` của bản đang mở. `PARTNER_VERSION_CONFLICT` → báo "người khác vừa thay đổi", khóa nút Lưu, nút "Tải lại bản mới nhất" nạp lại form (bỏ phần đang sửa) rồi mới lưu được. Lỗi trùng/dành riêng mã, tên hiện ngay dưới ô tương ứng.

### Trạng thái và cách dừng bán (đúng hành vi backend)

| Trạng thái / thao tác                          | Hệ quả                                                                                                                                                                                               |
| ---------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Chờ tích hợp                                   | Cấp được thông tin kết nối, nhưng máy chủ từ chối cấp token (`unauthorized_client` / `PARTNER_NOT_ACTIVE`)                                                                                           |
| Hoạt động                                      | Gọi Partner API, tạo đơn                                                                                                                                                                             |
| **Tạm dừng** (dừng có kiểm soát, quyền Duyệt)  | Không nhận đơn mới (`PARTNER_SUSPENDED`); đơn đã tạo vẫn xác nhận / hủy / tra cứu được. Cho hoạt động lại bất cứ lúc nào                                                                             |
| **Dừng khẩn cấp** (tab Kết nối API, quyền Xóa) | Thu hồi **mọi** thông tin kết nối ACTIVE của đại lý (mọi môi trường trong DB này): mọi yêu cầu bị từ chối từ yêu cầu kế tiếp, kể cả xác nhận đơn đang chờ. Không hoàn tác; muốn bán lại phải cấp mới |

Cả hai hộp xác nhận đều giải thích sự khác nhau trước khi bấm. Tạm dừng bắt buộc lý do + gõ mã đại lý; Dừng khẩn cấp và Thu hồi bắt buộc lý do + gõ mã đại lý; Thay với 0 giờ chuyển tiếp (thu hồi bản cũ ngay) cũng phải gõ mã. Hộp đổi trạng thái giữ `version` lúc mở (dữ liệu làm mới ngầm không "nuốt" thay đổi của người khác).

### Kết nối API

- Băng môi trường máy chủ (`serverEnvironment` / `connection-info.environment`): Sandbox (xanh) hoặc Production (đỏ, cảnh báo bán thật); chưa cấu hình `PARTNER_API_ENVIRONMENT` → không cấp được.
- Hướng dẫn kết nối từ `GET connection-info`: Base URL, Token URL (nút sao chép), phiên bản đặc tả, hạn token, giới hạn gọi/phút, kiểm tra IP đang bật/tắt, 3 bước OAuth2 client credentials (body form/JSON hoặc HTTP Basic, chỉ một cách).
- Bảng (ẩn mặc định bản đã thu hồi/hết hạn, có công tắc hiện): Client ID + sao chép, `#id` và `••••` + 4 ký tự cuối, môi trường, trạng thái (Hiệu lực / Đang chuyển tiếp + giờ hết hạn / Hết hạn / Đã thu hồi + người, lý do), IP, lần cấp token gần nhất, người tạo. Menu ⋯ theo quyền và trạng thái.
- Giới hạn backend: tối đa 2 thông tin kết nối còn dùng được mỗi môi trường (bản cũ đang chuyển tiếp vẫn tính). Đủ 2 thì nút Cấp khóa kèm lý do; Thay chỉ cho 0 giờ.
- **Thay** tạo **Client ID mới + secret mới** (giữ danh sách IP); bản cũ dùng thêm 0–168 giờ (mặc định 24). Chỉ thay được bản đang hiệu lực, chưa bị thay, cùng môi trường máy chủ.
- Danh sách IP: mỗi dòng một IPv4, IPv4 CIDR /8–/32 hoặc IPv6, tối đa 20 (cùng quy tắc `parseAllowlist` backend). Khi máy chủ bật kiểm tra IP, danh sách trống = từ chối mọi yêu cầu.

### Giao dịch

Đơn đại lý theo ngày tạo, giờ Việt Nam: chọn khoảng ngày (mặc định 7 ngày gần nhất, tối đa 31 ngày, không chọn ngày tương lai) → gửi `from = <ngày đầu>T00:00:00+07:00`, `to = <ngày sau ngày cuối>T00:00:00+07:00`; lọc trạng thái; phân trang server 50 dòng. Cột: mã đơn NCC, mã đơn đại lý (sao chép), trạng thái, số tiền (cảnh báo nếu số đã trả khác), số ghế, suất chiếu, mã thanh toán, thời gian tạo/xác nhận/hủy.

### Lịch sử hoạt động

Dùng lại `ActivityHistoryTable` + `ActivityDetailsDrawer` của Lịch sử truy cập (bảng này `scroll.x = 1120` như màn gốc, cuộn ngang trong bảng ở 1024px). Dòng log không có `entityId` nên FE gán id đại lý và dùng tên đại lý hiện tại làm nhãn đối tượng. Log `PartnerCredential` chỉ có `credentialId`: đối chiếu với `#id` trong bảng thông tin kết nối.

## Xử lý client secret

Backend trả `clientSecret` **một lần** trong phản hồi cấp (`POST :id/credentials`) và thay (`POST .../rotate`); chỉ lưu hash.

- Secret đi thẳng từ phản hồi vào state của tab Kết nối API qua callback (`PartnerSecretSink` trong `hooks/partners/usePartnerMutations.ts`); kết quả mutation chỉ là metadata credential, nên **MutationCache / QueryCache của React Query không bao giờ giữ secret** (React Query không persist, không gắn devtools).
- `PartnerSecretModal`: cảnh báo không xem lại được; mặc định che (secret chỉ có trong DOM khi bấm "Hiện"), tự che sau 30 giây; nút sao chép (`navigator.clipboard.writeText`, thông báo không lặp lại giá trị); không đóng bằng X / bấm nền / Esc; nút "Đóng" chỉ bật sau khi tick "Tôi đã lưu..."; khi đóng, trang xóa secret khỏi state (`destroyOnHidden`, modal bị gỡ khỏi DOM).
- Không ghi secret vào console/log, `localStorage`/`sessionStorage` (store Zustand persist chỉ có auth + quyền), IndexedDB, URL/query (`?tab=` không chứa dữ liệu), history state, thông báo lỗi.
- Rà soát lớp HTTP/log (12/2026): Axios renderer (`api/client.ts` L49–L119) chỉ gắn token và refresh 401, không log request/response; gọi API đại lý đi thẳng từ renderer, **không qua IPC**; main process chỉ ghi `export-ticket.log` (in vé, `src/main/index.ts` L252) và `updater.log` (`src/main/updater.service.ts` L132); app không có SDK báo lỗi (Sentry…). Không cần redaction thêm.
- Lưu ý vận hành: DevTools bị tắt ở bản đóng gói trừ khi đặt `APP_ENABLE_DEVTOOLS=true` (`src/main/index.ts` L37–L38). Khi DevTools mở, tab Network thấy phản hồi cấp/thay (gồm secret): **không bật `APP_ENABLE_DEVTOOLS` trên máy dùng để cấp thông tin kết nối**. Secret đã sao chép nằm trong clipboard hệ điều hành: dán xong vào kênh bàn giao bảo mật thì nên xóa clipboard.
- Test: `PartnerDetailPage.test.tsx` "shows a new client secret once and keeps it out of storage, caches, logs and the URL" (DOM sau khi đóng, `sessionStorage`/`localStorage`, QueryCache, MutationCache, mọi `console.*`, location của router, `window.location`, `history.state`) và "re-masks the revealed secret after 30 seconds"; e2e `e2e/electron/partner-management.spec.ts` kiểm tra lại trên Electron thật.

## Release gate (CHẶN PHÁT HÀNH)

Không đưa phần quản lý thông tin kết nối đại lý lên production khi lỗi **tự cấp quyền** còn mở: mọi nhân viên đăng nhập POS (kể cả thu ngân) gọi thẳng API là tự cấp được `partner_credentials.*` (rồi cấp/thay secret), nên ma trận quyền mất tác dụng.

- Backend `ncc-online-be-nestjs`, `src/modules/permission/permission.controller.ts`:
  - L11–L13: cả controller `api/pos/permissions` chỉ có `@AuthStaff()`, không kiểm quyền.
  - L40–L49: `POST /api/pos/permissions/roles/update` ghi quyền của bất kỳ nhóm nào (không kiểm `user_roles.update`).
  - L51–L60: `POST /api/pos/permissions/users/update` ghi quyền riêng của bất kỳ người dùng nào, kể cả chính mình.
  - L32–L38: `POST /api/pos/permissions/staff` nhận `userId` từ body (đọc được quyền của người khác).
- Electron (chỉ là lớp giao diện, sửa ở đây **không** đóng được lỗi): `src/renderer/src/features/userRoles/UserRolesPage.tsx` L316–L350 (`onUpdate` gửi toàn bộ ma trận) và L387–L393 (nút "Lưu thay đổi" không kiểm `user_roles.update`); `src/renderer/src/router.tsx` L102–L103 (route `/user-roles` chỉ cần `user_roles.access`).
- Điều kiện mở: backend kiểm quyền phía server cho các route ghi quyền (và lấy `userId` từ token) + test; sau đó mới cấp `partner_credentials` cho nhóm phụ trách trên production. Task này **không** sửa trình phân quyền.

## Khoảng trống so với backend / thiết kế (chưa xử lý, không tự bịa hành vi)

1. Audit `PartnerCredential` chỉ có `credentialId` (không có `clientId`) và dòng log không có `entityId` trong `PartnerActivityDto`: lịch sử hiển thị "Mã thông tin kết nối: <id>".
2. Thay với 0 giờ ghi lý do thu hồi tiếng Anh cố định "Rotated without grace period" (hiện nguyên văn ở bảng và lịch sử).
3. Danh sách không có số liệu "lần gọi cuối / lỗi 24 giờ" như wireframe thiết kế (`docs/agents/partner-management-v1/10-pos-electron-management-design.md` ở repo backend, nhánh `feat/partner-management-v1`, lúc viết chưa commit); chỉ có `activeCredentialCount` và `lastTokenIssuedAt` từng credential.
4. Thiết kế yêu cầu thao tác credential trên Production cần thêm `partners.approve` / người thứ hai duyệt; backend hiện chỉ kiểm `partner_credentials.*`. UI chỉ thêm bước gõ mã xác nhận.
5. Kiểm tra IP dùng `request.ip` của Fastify không bật `trustProxy` (`auth/partner-ip.ts`): sau reverse proxy/CDN, IP được so là IP của proxy. Cần xác nhận hạ tầng trước khi bật `PARTNER_IP_ALLOWLIST_ENFORCED`.
6. Backend cho phép đổi trạng thái không lý do; UI bắt buộc lý do khi Tạm dừng (chính sách giao diện).
7. `GET :id/transactions` trả `total = 0` khi trang vượt quá số dòng (tổng tính từ chính các dòng trả về).

## Kiểm thử

- Unit (Vitest): `api/partners.api.test.ts`, `features/partners/partner.utils.test.ts`, `features/partners/PartnersPage.test.tsx`, `features/partners/PartnerDetailPage.test.tsx`, `features/partners/partnerRouting.test.ts` (router + menu + catalog khớp nhau), `features/accessHistory/accessHistory.domain.test.ts` (model Partner/PartnerCredential), `lib/utils.test.ts` (nhãn `Payments.Partner.<MÃ>`).
- E2E (tùy chọn, backend giả bằng `page.route`): `npx electron-vite build`, rồi `PARTNER_E2E=1 npx playwright test -c playwright.electron.config.ts e2e/electron/partner-management.spec.ts` (bỏ `ELECTRON_RUN_AS_NODE`). Ảnh chỉ chụp khi đặt `PARTNER_E2E_SHOTS=<thư mục>`; không commit ảnh/`test-results`.

## Checkpoint

- Nhánh local `feat/partner-management-v1` (tách từ `develop` eb124a5), commit checkpoint local, **chưa push, chưa PR**.
- Còn lại: QA với backend thật (DEV, sau migration `20261210_01` + `PARTNER_API_ENVIRONMENT=SANDBOX`), cấp quyền thử cho một nhóm QA, chụp màn 1024×768 sáng/tối; chờ đóng lỗi tự cấp quyền trước khi phát hành phần thông tin kết nối.
