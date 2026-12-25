# Project Decisions Memory

File này lưu các quyết định bền vững cho repo. Không dùng như changelog. Chỉ thêm mục mới khi quyết định có khả năng tái sử dụng trong nhiều task.

## Quyết Định Hiện Tại

- Renderer không import trực tiếp Electron, `ipcRenderer`, `fs` hoặc `path`; mọi native capability đi qua `window.api`.
- HTTP call nằm trong `src/renderer/src/api/*.api.ts`; component ưu tiên gọi hook/domain API pattern hiện có thay vì gọi Axios trực tiếp.
- React Query key phải chứa đủ params/dto; mutation invalidate broad domain key khi dữ liệu list/detail có thể thay đổi.
- Zustand dùng cho state app/session/UI, không dùng để lưu bản sao server cache.
- Với field mới từ BE nhưng dữ liệu cũ có thể thiếu, ưu tiên type optional và fallback UI an toàn.
- Khi thêm cột bảng, đặt gần nhóm thông tin liên quan, dùng helper sort/fallback của module hiện tại, không refactor toàn bộ columns.
- Với thay đổi UI/style, luôn giữ light/dark theme và token/class hiện có như `bg-app-bg-container`, `border-app-border`.
- Test tối thiểu sau thay đổi code là `npm run typecheck`; chạy `npm run lint` khi có sửa TypeScript/TSX. Test chuyên sâu theo phạm vi module.
- Remote `origin` = `hungnc051220/ncc-electron` là repository chính (GitHub Actions, tag, release, `update-policy.json`); remote `company` = `anvui-org/legacy-ncc-admin-desktop-electron` chỉ là backup/review. Chi tiết: mục "Repository Và Luồng Phát Hành" trong `AGENTS.md`.
- Nhánh làm việc tạo từ `origin/main`, PR vào `develop` để test, sau khi nghiệm thu mới PR vào `main`; không merge `develop` vào `main`. Chi tiết: `docs/agents/gitflow.md`.
- Phát hành xong trên `origin` rồi mới backup sang `company` bằng nhánh riêng; không ghi đè nhánh/PR của nhóm.
- Trước khi push/release phải pass local checks bắt buộc theo script có thật trong `package.json`: `typecheck`, `lint` và `build`. Không chạy test trong flow release mặc định; chỉ chạy khi user yêu cầu hoặc cần xác minh phạm vi thay đổi. Nếu local check bắt buộc fail thì không push.
- Nếu push hoặc release trên `origin` fail thì không backup sang `company`, trừ khi user yêu cầu rõ.
- Release hiện tại coi GitHub Releases là release target chính nếu repo không thể hiện server, bucket hoặc release target khác.
- Không xử lý hoặc push `src/main/update-policy.json` nếu GitHub Actions build/release chưa thành công hoặc artifact/release chưa hợp lệ.
- Nếu cần release `dev`, phải confirm lại workflow trigger trước khi bật.
- Nếu môi trường thiếu Python nên không validate skill tự động được, ghi rõ trong kết quả và fallback bằng review thủ công.
- `messages` trong `src/main/update-policy.json` là changelog hiển thị cho người dùng cuối, không phải log kỹ thuật/CI. Nội dung phải mô tả thay đổi theo góc nhìn người dùng, tiếng Việt tự nhiên, ngắn gọn, dễ hiểu và không dùng thuật ngữ nội bộ như build, artifact, pipeline, workflow, Electron, IPC, refactor, patch, commit hoặc release job.
- Ví dụ task `Thêm context menu copy/paste` nên viết message: `Thêm menu chuột phải giúp sao chép, dán và chọn nội dung nhanh hơn.`
- Package manager là Yarn 1 (`yarn.lock`); thêm/nâng dependency bằng `yarn add`, không dùng `npm install` vì sẽ không cập nhật `yarn.lock`.
- `antd` được pin version cố định (không dùng `^`) và `package.json` có `resolutions` ép `@rc-component/util` và `@rc-component/motion`. Pin `@rc-component/motion` để sửa lớp phủ xem ảnh không đóng. Khi nâng `antd`, phải so `@rc-component/util` trong `node_modules/antd/package.json` với resolution: nếu resolution thấp hơn range antd yêu cầu thì `Table` vỡ lúc runtime (ví dụ `isNonNullable is not a function`) dù typecheck/build vẫn pass. Nâng resolution lên bản thỏa range, rồi chạy test các màn có `Table`/`Tabs`. Hiện tại: `antd@6.7.0`, `@rc-component/util@1.14.1`, `@rc-component/motion@1.3.3`.

## Không Lưu Ở Đây

- Bug/task đã xong nhưng không tạo quy ước mới.
- Thông tin tạm thời từ một API response chưa được xác nhận.
- Secret, token, URL private hoặc cấu hình máy cá nhân.
