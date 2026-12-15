# Cấu hình phụ thu vé tập trung (POS Electron)

Nghiệp vụ, công thức, bảng `TicketSurchargeConfig`, API và kế hoạch chuyển đổi: tài liệu backend
`legacy-ncc-online-api-nestjs/docs/agents/ticket-surcharge-config.md`. Nhánh `feat/ticket-surcharge-config` (14/12/2026),
commit + push lên `company` 15/12/2026 (chưa PR / merge / release).

## Phần Electron

| Chỗ | Nội dung |
| --- | --- |
| `features/ticketPrices/TicketPricesPage.tsx` | Tab thứ ba **"Cấu hình phụ thu vé"** (không menu mới). Tab "Giá vé thường" (ma trận nhóm theo phiên bản) và "Giá vé U22" giữ nguyên. |
| `features/ticketPrices/components/surcharge/TicketSurchargeTab.tsx` | Form 3 nhóm (loại ghế, phiên bản 2D/3D × ngày thường/cuối tuần-ngày lễ, phim dài), công tắc có xác nhận (bật: cảnh báo giá vé cơ bản; tắt: cảnh báo `DISABLE_SURCHARGE_WARNING` — bảng giá đã là giá cơ bản thì tắt sẽ thiếu phụ thu, phải khôi phục bảng giá cũ — trong hộp xác nhận và trên trang `surcharge-disable-warning`), "Lưu cấu hình" (xác nhận danh sách thay đổi, gửi `version`), "Khôi phục dữ liệu đã lưu", tag "Chưa lưu", người/thời gian cập nhật, 409 tải lại, 503 báo lỗi. Quyền lưu `ticket_prices.update` (backend kiểm tra lại). |
| `features/ticketPrices/components/surcharge/surchargeSettings.ts` | So sánh thay đổi, kiểm tra hợp lệ (0–1.000.000, ghế đôi số chẵn, 1–600 phút), body PUT. FE **không** tính giá. |
| `api/ticketSurchargeSettings.api.ts`, `hooks/ticketPrices/useTicketSurchargeSettings.ts` | `GET/PUT /api/pos/ticket-surcharge/config`; lưu xong invalidate plan-pricing đang mở. |
| `features/planCinema/components/tabScheduling/PlanPriceBreakdown.tsx`, `planPricing.ts` | Form thêm ca chiếu: "Giá bảng đã gồm phụ thu: xem chi tiết" (popover từ `priceBreakdown` của plan-pricing, chỉ khi `surchargeMode = CONFIG`); thông báo `TICKET_SURCHARGE_CONFIG_UNAVAILABLE`, `TICKET_SURCHARGE_DAY_GROUP_UNKNOWN`. LIST/MANUAL/UNIFORM không đổi. |
| Phim (`FilmDialog`, `FilmsPage`, `AddMovies`, `films.api.ts`, `film.types.ts`, `screening.types.ts`) | Bỏ "Giá cộng thêm" (`proposedPrice`): không nhập, không hiển thị, không sắp xếp, không gửi. Ô "Thời lượng" có gợi ý phụ thu phim dài tự động. |
| `features/accessHistory/accessHistory.registry.ts` | Model `TicketSurchargeConfig` ("Phụ thu giá vé"); `PlanScreeningPricing` thêm `surchargeMode`, `filmSurcharge`; nhãn cũ "Giá cộng thêm (cũ)". |

Menu cũ (`/ticket-surcharge-config`, chia doanh thu, quyền `ticket_surcharge_config`) đổi **tên hiển thị** thành
"Cấu hình phân chia doanh thu" (15/12/2026): `navConfig.tsx` (menu + breadcrumb), `permissions/definitions.ts`,
Lịch sử hoạt động model `RevenueSplitConfig`, hộp thoại/thông báo của `TicketSurchargeConfigPage`, ghi chú tab U22, e2e
`revenue-split.spec.ts`. Route, key, API, quyền và nghiệp vụ giữ nguyên. Màn Phân quyền lấy tên từ `PermissionCatalog`
của backend (DB) nên vẫn hiện tên cũ cho tới khi có migration đổi nhãn (chưa làm).

## Chạy thử local

Backend local trên DB DEV (`127.0.0.1:4000`), Electron dev với profile riêng trỏ backend local, không dùng profile mặc định
`%APPDATA%\ncc-system` (có thể đang trỏ Production):

```
npx electron-vite dev -- --user-data-dir="D:\Projects\ncc-partner-uat-evidence\electron-profile-uat" "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE 127.0.0.1, EXCLUDE localhost"
```
