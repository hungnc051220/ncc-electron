# Lịch sử hoạt động (Access History)

Màn **Lịch sử hoạt động** đọc bản ghi `StaffAuditLog` từ BE và hiển thị cho người vận hành. Toàn bộ cách đặt tên, ẩn/hiện trường và định dạng giá trị nằm ở
[`accessHistory.registry.ts`](../../src/renderer/src/features/accessHistory/accessHistory.registry.ts). Test ở
[`accessHistory.domain.test.ts`](../../src/renderer/src/features/accessHistory/accessHistory.domain.test.ts).

## Registry hoạt động thế nào

- `MODEL_REGISTRY_VALUE[<Model>]`: model audit (đúng chuỗi `model` BE ghi) → `label`, `sentenceLabel`, `entityNamePaths` (trường lấy tên đối tượng) và `fields`.
- `field(label, kind, priority, options)`: khai báo một trường. `kind` là `text`/`number`/`boolean`/`date`/`datetime`/… ; `priority` nhỏ hiện trước.
- `HIDDEN` (`{ visibleIn: [] }`): trường có trong log nhưng không hiện trên màn. Dùng cho trường người vận hành không thao tác được hoặc không cần biết.
- `kind: "list"`: giá trị là mảng, hiện các phần tử nối bằng dấu phẩy (vd danh sách IP, tên miền được cấp phép).
- `entityIdLabel` (trường): giá trị là Id của một đối tượng khác, hiện "<Nhãn> #<Id>" (vd `replaces` của `PartnerCredential` → "Credential #31").
- `snapshotEntityId` (model): khi `EntityId` của log không phải Id của đối tượng (vd `PartnerCredential` ghi Id đại lý), nhãn đối tượng lấy từ một trường trong bản ghi và hiện "<Nhãn> #<giá trị>" (`credentialId` → "Credential #31").
- `changedText` / `presentText`: trường có giá trị người vận hành không đọc được (vd nội dung HTML). Khi Cập nhật chỉ hiện câu `changedText` (vd "Nội dung: Đã chỉnh sửa nội dung") thay cho "trước → sau"; khi Thêm mới/Xóa hiện `presentText` thay cho giá trị.
- `COMMON_FIELDS`: trường dùng chung cho mọi model (trừ model đặt `allowCommonFields: false`).
- Trường không có trong registry và không phải trường kỹ thuật → màn báo "Có n thông tin chưa được hỗ trợ". Model không có trong registry → hiện "Dữ liệu hệ thống". Hai thông báo này nghĩa là registry còn thiếu, phải bổ sung, không được che đi.
- CREATE hiển thị qua `snapshotItems`; UPDATE hiển thị qua `changes`.
- Thêm model mới thì nó tự vào bộ lọc (`MODEL_OPTIONS`); cập nhật test "contains all supported models".
- Ảnh được nhận diện từ giá trị là URL ảnh ([`accessHistory.images.ts`](../../src/renderer/src/features/accessHistory/accessHistory.images.ts)), không phụ thuộc tên trường.

## Trường kỹ thuật

`TECHNICAL_FIELDS` + `isTechnicalAuditField` ẩn các trường **kỹ thuật**: thông tin máy móc của bản ghi, người vận hành không thao tác trực tiếp.

| Nhóm                         | Ví dụ                                                                                                                         |
| ---------------------------- | ----------------------------------------------------------------------------------------------------------------------------- |
| Khóa                         | `id`, `storeId`, `pictureId`                                                                                                  |
| Phiên bản                    | `version` (khóa lạc quan)                                                                                                     |
| Dấu thời gian, người tạo/sửa | `createdAt`, `updatedAt`, `deletedAt`, `createdOnUtc`, `updatedOnUtc`, `createdBy`, `updatedBy`, `createdUser`, `updatedUser` |
| Phân quyền cửa hàng (ACL)    | `subjectToAcl`, `limitedToStores`                                                                                             |
| Phân trang                   | `pageSize`, `pageSizeOptions`, `allowCustomersToSelectPageSize`                                                               |
| SEO                          | `metaTitle`, `metaDescription`, `metaKeyword(s)`                                                                              |

**Ảnh và video là nội dung, không phải trường kỹ thuật**: `imageUrl`, `pictureUrl`, `posterUrl`, `trailerUrl`, `videoUrl`. Người dùng đổi ảnh đại diện hay poster thì lịch sử phải hiện thay đổi đó. Các trường này khai báo trong `COMMON_FIELDS` (nhãn "Ảnh", "Ảnh poster", "Trailer", "Video"); model nào cần nhãn riêng thì khai báo lại trong `fields` của model (vd. News: "Ảnh đại diện").

Quy tắc ưu tiên: nếu model **khai báo** một trường trong `fields`, trường đó không bị coi là kỹ thuật, kể cả khi tên nằm trong `TECHNICAL_FIELDS`. Muốn ẩn thì khai báo kèm `HIDDEN`.

## Model `News` (Bài viết)

BE ghi audit ở module `news` (`NEWS_AUDIT_MODEL = "News"`, hàm `toAuditValues`). Nội dung HTML `full` được BE thay bằng chuỗi `"[HTML n ký tự]"`, nên lịch sử không hiện chuỗi này: Cập nhật ghi "Nội dung: Đã chỉnh sửa nội dung", Thêm mới ghi "Nội dung: Đã soạn nội dung".

| Trường                                                                                | Nhãn                      | Hiển thị                                                                                                        |
| ------------------------------------------------------------------------------------- | ------------------------- | --------------------------------------------------------------------------------------------------------------- |
| `title`                                                                               | Tiêu đề                   | Hiện, dùng làm tên đối tượng                                                                                    |
| `published`                                                                           | Trạng thái                | Hiện: Công khai / Đang ẩn                                                                                       |
| `full`                                                                                | Nội dung                  | Hiện "Đã chỉnh sửa nội dung"                                                                                    |
| `imageUrl`                                                                            | Ảnh đại diện              | Hiện (ảnh)                                                                                                      |
| `short`                                                                               | Tóm tắt                   | Hiện                                                                                                            |
| `zoneId`                                                                              | Nhóm bài viết             | Hiện                                                                                                            |
| `startDate`                                                                           | Thời gian hiển thị        | Hiện                                                                                                            |
| `isHot`                                                                               | Tin nổi bật               | Hiện                                                                                                            |
| `pictureIds`                                                                          | Ảnh bài viết (Giới thiệu) | Hiện                                                                                                            |
| `endDate`                                                                             | Ngày kết thúc             | Ẩn: bài viết không còn hạn, BE luôn ghi 31/12/2099 nên mọi lần lưu bài cũ đều sinh dòng "→ 31/12/2099" vô nghĩa |
| `pictureId`                                                                           | Ảnh (cũ)                  | Ẩn: khóa ảnh, thay bằng `imageUrl`                                                                              |
| `orderNo`, `allowComments`, `isFocus`, `metaTitle`, `metaDescription`, `metaKeywords` |                           | Ẩn: màn Bài viết không cho sửa                                                                                  |

`News` đặt `allowCommonFields: false` để chỉ hiện đúng các trường trên.

## Model `TicketPriceContent` (Nội dung Giá vé)

Tab "Giá vé" của Danh sách bài viết (`PUT api/pos/news/ticket-price`, xem [news-ticket-price.md](news-ticket-price.md)). BE chỉ ghi `UPDATE`, `EntityId = "12"` (Topic 12), chỉ các trường đổi: `title` ("Tiêu đề", trước → sau), `effectiveDate` ("Ngày áp dụng", ngày `YYYY-MM-DD` hiện `DD/MM/YYYY`), `body` ("Nội dung", BE ghi `"[HTML n ký tự]"` nên chỉ hiện "Đã chỉnh sửa nội dung"). Một dòng cố định: `fixedEntityLabel` = "Trang Giá vé (/ticket-price)", `allowCommonFields: false`.

## Model `Partner` và `PartnerCredential` (Quản lý đại lý)

BE ghi audit ở module `partner-api` (`AUDIT_MODEL_PARTNER`, `AUDIT_MODEL_PARTNER_CREDENTIAL`) với `EntityId` = Id **đại lý** cho cả hai model. Cả hai model đặt `allowCommonFields: false`; mọi key BE ghi đều đã khai báo:

- `Partner` ("Đại lý"): `code`, `name`, `status` (Chờ tích hợp / Hoạt động / Tạm dừng bán vé mới), `statusReason`, `connectionLocked` (Đã khoá / Không khoá), `connectionLockReason`, `pendingOrderCount` và `unlockReason` (chỉ có ở giá trị sau khi khoá / mở khoá), `ipWhitelistEnabled` (Bật / Tắt), `allowedIps` (danh sách), `ipWhitelistNote`, `rateLimitPerMinute`, `contactName`, `contactEmail`, `contactPhone`, `licensedDomains` (danh sách), `redistributionAllowed`, `redistributionNote`, `note`.
- `PartnerCredential` ("API Key đại lý"): đối tượng hiện là **"Credential #<credentialId>"** (`snapshotEntityId`; `credentialId` ẩn khỏi danh sách trường). Cấp: CREATE `{ credentialId, environment, expiresAt, note }`; thay: CREATE thêm `replaces` ("Thay thế cho: Credential #<id cũ>") và `graceHours`; thu hồi: UPDATE `oldValues { credentialId, status }` → `newValues { credentialId, status: "REVOKED", reason }`. BE không ghi API Key, Secret Key hay bản mã hoá vào audit: API Key chỉ xem ở tab "Bảo mật kết nối" (mỗi API Key có dòng "Credential #<id>" để đối chiếu). Trường `apiKey` vẫn khai báo (nhãn "API Key") để bản ghi cũ (nếu có, ghi trước khi BE bỏ trường này) không bị báo "chưa được hỗ trợ"; log mới không có. Mọi trường khớp `/secret/` (vd `secretKey`, `secretCiphertext`) là trường nhạy cảm, hiện "[Đã ẩn]".

Tab "Lịch sử hoạt động" (trong "Hoạt động & trạng thái" của chi tiết đại lý) dùng lại `buildActivityViewModel`; FE gán Id đại lý cho từng dòng vì `PartnerActivityDto` không có `entityId`. Xem [Quản lý đại lý](partner-management/README.md).

## Model `MemberCustomer` (Quản lý khách hàng)

BE ghi ở `customer-audit.service.ts`, `EntityId` = mã khách hàng. Khác `Customer`, là tài khoản nhân viên.

- Mọi bản ghi có `fullName` để biết là khách nào. SĐT, email, CCCD và mã HSSV đã được BE che trước khi ghi.
- Duyệt U22: `u22` từ `PENDING` sang `APPROVED`, kèm `validUntil`. Từ chối: sang `REJECTED`, kèm `reason`.
- Cấp mã thẻ: `cardCode`.

## Khi thêm hoặc sửa model audit

1. Đọc chỗ BE ghi audit để biết chính xác chuỗi `model` và các key trong `oldValues`/`newValues`.
2. Khai báo mọi key: trường người dùng sửa được thì hiện, còn lại `HIDDEN`. Không thêm tên trường nội dung (ảnh, video, mô tả…) vào `TECHNICAL_FIELDS` để che lỗi "chưa được hỗ trợ".
3. Viết test với dữ liệu giống bản ghi thật: không còn `UNKNOWN_MODEL`/`UNKNOWN_FIELDS`, trường ẩn không xuất hiện.
4. Kiểm tra trên app với dữ liệu DEV, lọc theo model vừa thêm.
