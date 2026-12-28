# Hướng Dẫn Repository

## Tổng Quan Dự Án

Đây là ứng dụng desktop quản trị/POS của Rạp Chiếu Phim Quốc Gia. Dự án dùng Electron + electron-vite, renderer dùng React 19 và TypeScript. Main process xử lý các tác vụ desktop gốc: vòng đời ứng dụng, cửa sổ chính/khách hàng, IPC, in vé, cập nhật, cấu hình, hộp thoại file, truy cập filesystem và xác nhận thoát. Preload expose cầu nối typed `window.api`. Renderer là ứng dụng React dùng React Router, Ant Design, Tailwind CSS, TanStack React Query, Zustand, Axios, Socket.io, dayjs, ExcelJS và các luồng QR/thanh toán.

## Lệnh Quan Trọng

Chỉ dùng các script có thật trong `package.json`:

- `npm run dev`: chạy Electron ở chế độ development.
- `npm run start`: preview ứng dụng đã build.
- `npm run build`: chạy typecheck rồi build bằng electron-vite.
- `npm run lint` / `npm run lint:fix`: chạy ESLint hoặc tự sửa lỗi.
- `npm run format`: chạy Prettier.
- `npm run typecheck`: kiểm tra TypeScript cho Node và web.
- `npm test`: chạy Vitest một lần.
- `npm run test:coverage`: chạy coverage Vitest bằng V8.
- `npm run test:e2e`: chạy Playwright.

## Bản Đồ Repository

- `src/main/index.ts`: vòng đời app, cửa sổ, IPC, đồng bộ theme, export/save/read file, xác nhận thoát.
- `src/main/*.service.ts`: service cập nhật, cấu hình và in vé.
- `src/preload/index.ts`, `src/preload/api.types.ts`: cầu nối typed cho renderer.
- `src/shared/types`: type dùng chung giữa main, preload và renderer.
- `src/renderer/src/main.tsx`: bootstrap renderer; khởi tạo URL API/socket từ config.
- `src/renderer/src/router.tsx`: hash router, layout bảo vệ, route tính năng, guard phân quyền.
- `src/renderer/src/features`: page/screen và component nội bộ của từng tính năng.
- `src/renderer/src/api/*.api.ts`: wrapper Axios dùng `api` từ `api/client.ts`.
- `src/renderer/src/hooks`: hook domain/React Query, thường có `keys.ts`.
- `src/renderer/src/store/*.store.ts`: store Zustand.
- `src/renderer/src/components`, `layouts`, `permissions`, `providers`, `lib`, `socket`, `assets`: UI dùng chung, shell, phân quyền, provider, utility, Socket.io, style/asset.
- `src/renderer/src/test`: setup Vitest và MSW server/handlers.
- `e2e`: test Playwright và harness app.

## Quy Ước Code

Luôn theo pattern cục bộ trong module đang sửa. Dùng TypeScript, React function component, indent 2 spaces, double quotes, semicolon, `printWidth: 100` và không dùng trailing comma. File component/page dùng `PascalCase` (`FilmsPage.tsx`, `FilmDialog.tsx`); hook dùng `useX.ts`; store export `useXStore` từ `*.store.ts`; API wrapper dùng `<domain>.api.ts`.

HTTP call đặt trong `api/*.api.ts`; component nên gọi hook thay vì gọi Axios trực tiếp. Đặt React Query key trong `keys.ts` của domain khi domain đã có file này, đưa đủ query params vào key, và invalidate broad domain key sau mutation. Zustand dùng cho state app/session/UI, không nhân bản server cache. Business transform đặt gần feature sở hữu, hoặc trong `lib` khi thật sự dùng chung.

UI dùng Antd kết hợp Tailwind layout class. Tôn trọng `AntdProvider`, locale tiếng Việt, timezone dayjs, theme token và các class/biến CSS như `bg-app-bg-container`, `border-app-border`. Khi sửa style, kiểm tra cả light và dark theme.

Xem thêm [.codex/context/ui-patterns.md](.codex/context/ui-patterns.md) và [.codex/context/data-flow.md](.codex/context/data-flow.md).

## Ranh Giới Electron

Main sở hữu Node/Electron API, BrowserWindow, filesystem, dialog, in ấn, updater, config và IPC handler. Preload sở hữu API typed tối thiểu expose cho renderer. Renderer phải dùng `window.api` cho năng lực native; không import Electron, `ipcRenderer`, `fs` hoặc `path` vào renderer code. Khi thêm IPC, cập nhật `api.types.ts`, implement wrapper preload có cleanup cho listener, và thêm `ipcMain.handle` hoặc `ipcMain.on` tương ứng.

Xem thêm [.codex/context/ipc-boundaries.md](.codex/context/ipc-boundaries.md).

## Quy Trình Thực Hiện Task

1. Inspect trước route, feature, API hook, store, IPC, style và test bị ảnh hưởng.
2. Lập plan nhỏ; ưu tiên thay đổi tối thiểu và an toàn.
3. Implement theo kiến trúc và naming hiện có.
4. Thêm hoặc cập nhật test tập trung gần module đã sửa.
5. Chạy check phù hợp: `npm test`, và khi cần thì `npm run typecheck`, `npm run lint`, hoặc `npm run test:e2e`.
6. Tóm tắt file đã đổi, test đã chạy, rủi ro và giả định.

Prompt tái sử dụng:

- [Phân rã task](.codex/prompts/task-breakdown.md)
- [Viết test](.codex/prompts/write-tests.md)
- [Review code](.codex/prompts/review-code.md)
- [Pre-push và release](.codex/prompts/pre-push-release.md)
- [Release phiên bản mới](.codex/prompts/release-version.md)

Khi user nói ngắn như “Tôi đã tăng version trong package.json, hãy release phiên bản mới”, “Đẩy code và release bản mới”, hoặc “Chuẩn bị release phiên bản mới”, ưu tiên dùng [.codex/prompts/release-version.md](.codex/prompts/release-version.md).

Trong one-shot release, `src/main/update-policy.json` là bước hậu release: chỉ cập nhật/push sau khi GitHub Actions build/release thành công và artifact/release hợp lệ. Trường `messages` trong file này là thông tin cập nhật/changelog hiển thị cho người dùng cuối, phải viết tiếng Việt tự nhiên, dễ hiểu, mô tả lợi ích hoặc hành vi mới; không dùng log kỹ thuật như build, artifact, pipeline, workflow, Electron, IPC, refactor, patch, commit hoặc release job.

## Gitflow bắt buộc (toàn bộ dự án NCC)

Áp dụng mặc định cho mọi task, không cần nhắc lại. Trước khi tạo nhánh, tạo PR hoặc chuẩn bị Go-live, đọc quy tắc và checklist đầy đủ tại [docs/agents/gitflow.md](docs/agents/gitflow.md).

```text
main → feature
feature → PR develop → Deploy DEV → Test/UAT PASS
feature → PR main → Deploy Production
```

- Mọi nhánh feature/bugfix/hotfix tạo từ `origin/main` mới nhất. Không tạo từ `develop`.
- Không merge toàn bộ `develop` vào `main`. Không merge ngược toàn bộ `develop` vào feature dự kiến Go-live.
- Không đưa tính năng chưa nghiệm thu lên `main`. Không tự xóa nhánh feature đã vào `develop` nhưng chưa Go-live.
- Không merge `main`, deploy Production, chạy migration Production hoặc phát hành ứng dụng khi chưa được chủ dự án cho phép.
- Không force-push, reset hoặc ghi đè công việc của developer khác.
- PR vào `develop` bị conflict: xử lý trên nhánh tích hợp DEV riêng, giữ nhánh feature sạch.
- Yêu cầu nào mâu thuẫn với quy tắc này: cảnh báo và hỏi lại trước khi thực hiện.

## Repository Và Luồng Phát Hành

Quy ước chính thức từ 17/11/2026:

| Remote    | Repository                                    | Vai trò                                                                                                                                                                |
| --------- | --------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `origin`  | `hungnc051220/ncc-electron`                   | Repository **chính**, nguồn sự thật. `main` luôn là source đã phát hành mới nhất; GitHub Actions, version, tag, `update-policy.json` và installer đều quản lý tại đây. |
| `company` | `anvui-org/legacy-ncc-admin-desktop-electron` | Repository **phụ**: backup, lịch sử phát triển, review/chia sẻ với nhóm. Không quyết định phiên bản phát hành.                                                         |

Luồng cho mọi phiên bản: nhánh tạo từ `origin/main` → PR vào `develop`, test/UAT trên bản DEV → PR từ chính nhánh đó vào `origin/main` (khi chủ dự án cho phép) → GitHub Release (workflow tự chạy khi push `main` với version chưa có tag) → backup sang `company`.

- Không phát hành khi `origin/main` còn thiếu source của phiên bản đó; không đổi version chỉ để kích hoạt CI. Đưa source vào `main` bằng merge (bảo toàn lịch sử), không copy file, không force-push/reset `main`.
- Backup sang `company` bằng nhánh riêng (ví dụ `backup/personal-main`). Không ghi đè, reset, force-push hoặc xóa nhánh/PR của nhóm; không tự merge code chưa được duyệt vào nhánh phát triển của công ty; không chạy workflow deploy/release của công ty.
- Không dùng `company` làm nguồn phát hành production trừ khi chủ dự án yêu cầu rõ.

**Bản DEV (`develop`):** mỗi lần push/merge vào `origin/develop`, `.github/workflows/release-dev.yml` build và đăng một GitHub **pre-release** `v<version>-dev.<run_number>` (kênh cập nhật `dev`). Bản DEV cài song song với bản chính thức (appId `com.hungnc.app.dev`, tên app có "(DEV)", dữ liệu/cấu hình riêng), chỉ cập nhật lên bản DEV mới hơn, đọc policy riêng `src/main/update-policy.dev.json` của nhánh `develop` (bản chính thức đọc `update-policy.json` của `main`; hai file khác tên nên merge qua lại không ghi đè nhau, đừng sửa `update-policy.json` để điều khiển bản DEV), và có nhãn "DEV" ở góc trên bên trái giao diện. Máy cài bản chính thức không bao giờ nhận bản DEV. Không đổi version trong `package.json` chỉ để tạo bản DEV (mỗi lần push đã có số `-dev.<run_number>` mới); việc căn số phiên bản theo Production làm theo mục dưới. Xem thử nhãn DEV khi chạy local: `APP_RELEASE_CHANNEL=dev npm run dev`.

**Số phiên bản trên `develop`:** `package.json` của `develop` luôn là **phiên bản Production kế tiếp** (bản Production mới nhất tăng 1 ở số cuối). Nhờ vậy bản DEV `v<version>-dev.N` theo semver luôn mới hơn bản Production đang phát hành và cũ hơn chính bản sẽ phát hành từ nó.

- Ngay sau mỗi lần phát hành Production (`origin/main` lên `X.Y.Z`, có tag `vX.Y.Z`), mở PR vào `develop` nâng `version` lên `X.Y.(Z+1)` nếu `develop` đang thấp hơn. PR chỉ đổi trường `version`.
- Không phát hành từ `develop`. Nhánh sẽ lên `main` tạo từ `main` nên đang mang số đã phát hành: nâng `version` lên số Production kế tiếp ngay trên nhánh đó khi chuẩn bị PR vào `main`, rồi đưa số kế tiếp về `develop` như trên.
- Không bao giờ hạ số phiên bản trên `develop`: máy cài bản DEV không cập nhật xuống bản có số thấp hơn.
- Lý do: 22/12/2026 `develop` vẫn ở `1.0.124` (bản DEV `1.0.124-dev.27`) trong khi Production đã `1.0.128`, vì các lần nâng 1.0.125 → 1.0.128 chỉ làm trên nhánh release và `main`.

## Hướng Dẫn Test

Vitest chạy trong jsdom với Testing Library, jest-dom, MSW, setup timezone dayjs, reset store và `queryClient.clear()` từ `src/renderer/src/test/setup.ts`. Dùng React Testing Library để test hành vi người dùng và trạng thái hiển thị. Dùng MSW khi cần mô phỏng network behavior; mock trực tiếp domain API cho test mutation hook hẹp nếu test gần đó đang theo pattern này. Dùng Playwright cho luồng end-to-end như booking/customer-display hoặc tích hợp trình duyệt.

Xem thêm [.codex/context/testing.md](.codex/context/testing.md).

## Checklist Review

Kiểm tra correctness, TypeScript safety, render thừa trong React, stale closure, cleanup effect, loading/error/empty state, dark/light behavior với Antd/Tailwind, query key và invalidation, coupling trong Zustand, an toàn ranh giới IPC, validate filesystem/path, cleanup socket listener và thiếu coverage test. Không nitpick formatting trừ khi ảnh hưởng maintainability.

## Tài liệu luôn nằm trên git

Người dùng làm việc trên nhiều máy (công ty, nhà…). Mọi ngữ cảnh phải lấy được bằng `git pull`, không phụ thuộc máy nào.

- Mọi tài liệu (báo cáo điều tra/audit/QA, kế hoạch, runbook, checkpoint tiến độ, script hỗ trợ…) đặt trong `docs/` và được commit + push. Không để tài liệu chỉ ở máy local, trong worktree, thư mục tạm, archive hay memory của agent.
- Việc đang dở: ghi checkpoint trong `docs/agents/<tính-năng>/` (đã làm gì, còn gì, PR/nhánh, quyết định đang chờ) để máy khác làm tiếp được.
- Không thêm `docs/` hay `*.md` vào `.gitignore`. Ngoại lệ duy nhất: file văn phòng có thể chứa dữ liệu cá nhân (`.xlsx`, `.xls`, `.docx`). Khi cần, tóm tắt phần cần thiết thành `.md`, không chép dữ liệu cá nhân.
- Trước khi commit: quét secret và dữ liệu cá nhân. Chỉ ghi tên biến môi trường, không ghi giá trị credential; template để trống giá trị.
- Trước khi gỡ worktree hoặc xóa nhánh: tài liệu chưa commit trong đó phải được commit + push trước.

## File Ngữ Cảnh

- [Kiến trúc](.codex/context/architecture.md)
- [Testing](.codex/context/testing.md)
- [Ranh giới IPC](.codex/context/ipc-boundaries.md)
- [UI patterns](.codex/context/ui-patterns.md)
- [Data flow](.codex/context/data-flow.md)
- [Lịch sử hoạt động: registry, trường kỹ thuật, model Bài viết](docs/agents/access-history.md)
- [Quản lý đại lý (Partner API, HMAC): quyền, bảo mật kết nối, Secret Key chỉ hiện một lần, điều kiện phát hành](docs/agents/partner-management/README.md)
- [Quản lý khách hàng: hạng tách khỏi quyền U22, phân quyền, đồng bộ CRM](docs/agents/customer-management.md)
- [Giá vé đổi khi đang mở sơ đồ ghế: `expectedTicketAmount`, 409 `PRICE_CHANGED`, tải lại giá ghế đang chọn](docs/agents/pos-order-price-check.md)
- [Quyền ứng dụng NCC Check-in (Lịch chiếu, Check-in): nhóm "Ứng dụng Check-in" trong Phân nhóm quyền người dùng, không route, không menu](docs/agents/checkin-app-permissions.md)
- [Lập kế hoạch chiếu phim "Bàn xếp lịch": chống trùng phòng, dời suất, rà soát khi Gửi duyệt, chạy thử với backend giả](docs/agents/plan-cinema-redesign/README.md)
- [Hotfix treo popup tạo / xóa suất chiếu (DevTools + animation antd, tải lại danh sách suất)](docs/agents/plan-screening-mutation-hang.md)
- [Project decisions memory](.codex/memory/project-decisions.md)

## Skill Nội Bộ

- [Pre-push check](.codex/skills/pre-push-check/SKILL.md): dùng trước khi push code lên `origin` (repository chính) hoặc backup sang `company`.
- [Electron release](.codex/skills/electron-release/SKILL.md): dùng khi build release, kiểm tra artifact và xử lý `update-policy.json`.

## Ràng Buộc

Không tự nghĩ ra folder, script, tool hoặc pattern không tồn tại. Giữ nguyên ranh giới Electron main/preload/renderer, pattern React Query/Zustand/API, model bảo vệ route và cách styling Antd/Tailwind. Tránh rewrite diện rộng trừ khi được yêu cầu rõ. Commit message nên theo style Conventional Commit hiện có với mô tả tiếng Việt.
