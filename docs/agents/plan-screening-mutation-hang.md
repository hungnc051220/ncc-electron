# Hotfix: treo popup khi tạo / xóa suất chiếu, popup mất overlay (bản DEV / `npm run dev`)

Ngày 22/12/2026. Phạm vi: POS Electron, màn Kế hoạch chiếu phim → Giờ chiếu, phòng chiếu và mọi popup antd. Backend
DEV (`testapiv3`), DevOps chưa cấu hình ENV Firebase Check-in.

## Triệu chứng

1. Bản cài DEV `1.0.124-dev.27`: bấm xác nhận tạo hoặc xóa suất, popup đứng yên (nút OK quay mãi, Hủy bị khóa, không
   bấm được), phải tắt app. Mở màn khác thì suất đã được tạo / xóa.
2. `npm run dev` và bản cài DEV: mở popup hay bị mất overlay và đơ popup. Bản Production không bị.

## Nguyên nhân

### 1. Popup antd kẹt ở trạng thái chuyển động khi DevTools đang mở (nguyên nhân chính, cả hai triệu chứng)

- Bản cài DEV build với `APP_ENABLE_DEVTOOLS=true` (`release-dev.yml`) nên `configureDebugTools(mainWindow, true)` **tự mở
  DevTools (cửa sổ rời) lúc khởi động**. `npm run dev` bật DevTools (`is.dev`). Bản Production build với
  `APP_ENABLE_DEVTOOLS=false`: không có DevTools. Đây là khác biệt duy nhất giữa ba bản (renderer giống nhau).
- Khi DevTools mở, có lúc trình duyệt không áp style mới sau khi `@rc-component/motion` gắn lớp `ant-zoom-leave-active`
  / `ant-fade-leave-active` (hoặc `*-appear-active` khi mở): rule `animation-name: antZoomOut; running` vẫn khớp (CDP
  `CSS.getMatchedStylesForNode`) nhưng `getComputedStyle` vẫn là `animation-name: none; paused`. Animation không chạy,
  không có `animationend`.
- `@rc-component/dialog` 1.10.0 dùng `CSSMotion` **không có `motionDeadline`** cho Modal và mask: không có sự kiện kết thúc
  thì Modal ở trạng thái chuyển động mãi mãi: khi đóng, popup vẫn hiện với nội dung lúc bấm (nút OK quay, Hủy khóa) và
  không đóng được bằng Esc; khi mở, mask / popup dừng ở khung đầu của animation (mất overlay, đơ popup).

Bằng chứng (Electron thật, backend DEV, cùng một bản build kiểu DEV, chỉ khác DevTools mở / đóng):

| Điều kiện | Tạo suất (popup đóng?) | Toàn bộ 7 ca tạo / xóa |
|---|---|---|
| Bản cài `ncc-system-dev.exe` 1.0.124-dev.27 (DevTools tự mở) | Không đóng sau 20 giây, 3/3 lần | — |
| Build từ develop (kiểu DEV), DevTools mở | Không đóng, 10/10 lần (gồm bản tắt blur mask và bản chỉ sửa phần danh sách) | — |
| Build từ develop, đóng DevTools ngay khi khởi động | Đóng sau 0,8–1,1 giây | 14/14 PASS (2 lượt) |

Lúc kẹt: React đã render `open=false`, mutation `success`, query `idle` (log tạm trong renderer); DOM vẫn giữ Modal
`ant-zoom-leave ant-zoom-leave-active`, `document.getAnimations()` không có animation nào của Modal, `rAF` vẫn chạy,
`visibilityState=visible`. Tắt blur của mask (`modal.mask.blur`) không hết kẹt.

### 2. Popup chờ danh sách tải lại; `removeQueries` đua với `invalidateQueries` (làm nặng thêm, sai thiết kế)

- `useCreatePlanScreening` / `useDeletePlanScreening` / `useUpdatePlanScreening` trả về promise của
  `invalidatePlanScreeningsQueries` trong `onSuccess`: popup giữ trạng thái loading tới khi danh sách tải lại xong.
- `invalidatePlanScreeningsQueries` gọi `removeQueries(["plan-screenings"])` cùng lúc với `invalidateQueries` cùng key:
  lượt tải lại vừa bắt đầu bị hủy, bảng mất dữ liệu (về rỗng) rồi tải lại từ đầu; mỗi lần tạo / xóa gửi 6–7 GET danh
  sách (trang 1 bốn lần) và dồn render bảng 100+ dòng đúng lúc popup đang đóng (long task tới 4 giây khi DevTools mở).
- `tabScheduling/index.tsx`: effect tự `fetchNextPage` khi `hasNextPage && !isFetchingNextPage` chạy cả trong lúc đang
  tải lại và lặp lại sau mỗi lần trang tiếp theo lỗi.

### Backend không phải nguyên nhân

- DEV đo trực tiếp: POST 254 ms, DELETE 169 ms, GET trang 100 suất 0,3–0,6 giây.
- Thông báo Check-in tắt khi không có ENV (`CHECKIN_NOTIFICATIONS_ENABLED` mặc định false → `prepare()` trả false, không
  ghi outbox, không gọi queue / Firebase). Kiểm chứng trên DB DEV: khoảng 70 suất QA tạo / xóa qua DEV ngày 22/12 → 0 dòng
  `StaffNotification`. Bật cờ mà Firebase thiếu / sai: `afterCommit` chỉ `kick` không chờ, Firebase chỉ gọi trong worker
  (`CheckinFcmClient.send` trả `AUTH/FCM_MISSING_ENV`, không ném lỗi). Spec backend 33/33 PASS
  (`plan.screenings.staff-notification.spec.ts`, `checkin-fcm.client.spec.ts`).
- POS `dev.26 → dev.27` chỉ khác định nghĩa quyền Check-in (không đụng màn Lịch chiếu).

## Sửa

1. `src/main/index.ts`, `src/preload`: báo renderer khi DevTools mở / đóng (`devtools:state`, `devtools:is-opened`).
   `useDevToolsOpened` + `AntdProvider`: trong lúc DevTools mở, `MotionProvider motion={false}` → antd hiện / ẩn popup ngay,
   không chờ `animationend`. Production (không DevTools) giữ nguyên animation. Dùng `MotionProvider` luôn có mặt, không
   dùng token `motion`: antd chỉ bọc thêm provider ở lần đầu token là `false`, cây đổi cấu trúc và cả app bị mount lại
   (mất dữ liệu đang nhập, đã gặp khi thử). `@rc-component/motion` khai báo trực tiếp trong `dependencies` (đúng bản đã
   ghim ở `resolutions`, yarn.lock không đổi).
2. `invalidatePlanScreeningsQueries`: chỉ `invalidateQueries` (bỏ `removeQueries`); các hook gọi không chờ
   (`void`): popup đóng ngay khi API tạo / xóa trả về, danh sách tải lại chậm / lỗi không giữ popup; danh sách cũ giữ tới
   khi có dữ liệu mới.
3. `tabScheduling/index.tsx`: chỉ tự tải trang tiếp theo khi query đứng yên và không lỗi; trang lỗi → cảnh báo "Chưa
   tải được đầy đủ danh sách ca chiếu. Bấm Làm mới để tải lại." thay vì lặp request.

## Kiểm thử

- Unit: `planScreeningMutations.test.tsx` (3 ca, hỏng trên mã cũ, qua trên mã mới), `useDevToolsOpened.test.ts` (2 ca).
- E2E Electron thật, backend DEV, kế hoạch QA `QA_TICKET_PRICING_2027` (id 12137) trên 100 suất:
  `e2e/electron/plan-screening-mutation.spec.ts` (cách chạy ở đầu file). 9 ca: tải đủ trang; mở / đóng popup 10 lần
  (overlay rõ, popup bấm được); tạo 1 suất; tạo khi danh sách tải lại chậm 8 giây; xóa 1; xóa 5; xóa khi tải lại chậm;
  xóa khi tải lại lỗi 500; trang 2 lỗi (không lặp, có cảnh báo, Làm mới tải đủ).

Kết quả 22/12/2026 (kế hoạch QA 129 suất, backend DEV chưa có ENV Firebase Check-in):

| Bản | Kết quả | Popup đóng sau | GET danh sách mỗi thao tác |
|---|---|---|---|
| Bản cài DEV gốc `1.0.124-dev.27` | Mở popup: mask `opacity 0` (mất overlay); tạo suất: popup không đóng sau 20 giây | — | 6–7 |
| Bản sửa, build kiểu DEV (DevTools tự mở) | 9/9 PASS | 0,5–3,0 giây | 2–4 |
| Bản sửa, build kiểu Production (không DevTools) | 9/9 PASS | 1,4–2,2 giây (gồm animation đóng) | 2–4 |

Trang 2 lỗi: 2 request trang 2 (lượt tải lại + 1 lần retry) rồi dừng, hiện cảnh báo; Làm mới tải đủ. Ping renderer không
lần nào quá 2 giây; CPU renderer sau thao tác 0–2%.

Vitest toàn bộ trên máy Admin-PC chập chờn do timeout (develop gốc: 193 / 1670 ca hỏng, bản sửa: 117 / 1675, danh sách
khác nhau giữa các lần chạy). Các file chạm vào phần sửa chạy riêng đều PASS: `AddSchedulingDialog.test.tsx`,
`planScreeningMutations.test.tsx`, `useDevToolsOpened.test.ts`; typecheck node + web không lỗi.
- Dữ liệu QA: suất QA ngày 15–29/01/2027 phòng 4 của kế hoạch 12137, xóa hết sau khi chạy.

## Ghi chú

- Không cần DevOps thêm ENV. Không ảnh hưởng Production: bản Production không bật DevTools nên hành vi popup không đổi;
  phần sửa danh sách suất áp dụng cho mọi bản và chỉ bỏ việc chờ / xóa cache thừa.
- Hướng khác đã cân nhắc: bỏ tự mở DevTools ở bản DEV (`release-dev.yml`) — không đủ vì người kiểm thử vẫn mở F12 và
  `npm run dev` vẫn có DevTools.
- Từ 29/12/2026 (nhánh `feat/plan-cinema-scheduler`), `tabScheduling/index.tsx` và `AddSchedulingDialog` được thay bằng
  màn "Bàn xếp lịch", xem [plan-cinema-redesign/README.md](plan-cinema-redesign/README.md). `plan-screening-mutation.spec.ts`
  đã sửa theo giao diện mới và vẫn kiểm lỗi treo popup này.
