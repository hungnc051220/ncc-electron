# Gitflow bắt buộc của dự án NCC

Hiệu lực từ 25/12/2026, theo quy trình Techlead đã thống nhất. Đây là nguồn chuẩn về nhánh, PR và phát hành. Tài liệu khác trong repo nếu mâu thuẫn thì theo file này.

File này có nội dung giống nhau ở mọi repository NCC. Khi sửa quy tắc, sửa đồng bộ ở tất cả repository.

**Phạm vi:** Backend NestJS, Website Next.js, POS Electron, CRM API, CRM Web, Mobile App, Check-in App và các repository khác thuộc hệ thống NCC.

## 1. Luồng chuẩn

| Nhánh | Vai trò |
| --- | --- |
| `main` | Chỉ chứa code đủ điều kiện chạy Production. |
| `develop` | Môi trường tích hợp để developer, tester, kinh doanh và triển khai kiểm thử. Có thể chứa nhiều tính năng chưa được nghiệm thu. |
| Nhánh làm việc (feature, bugfix, hotfix) | Luôn tạo từ `main` mới nhất. |

```text
main → feature
feature → PR develop → Deploy DEV → Test/UAT PASS
feature → PR main → Deploy Production
```

Cùng một nhánh feature được dùng cho cả hai PR. Production nhận code từ feature, không nhận từ `develop`.

## 2. Quy tắc tuyệt đối

- Không merge toàn bộ `develop` vào `main`.
- Không tạo feature mới từ `develop`.
- Không merge ngược toàn bộ `develop` vào feature dự kiến Go-live.
- Không đưa tính năng chưa nghiệm thu lên `main`.
- Không tự động xóa nhánh feature sau khi merge vào `develop` nếu chưa Go-live.
- Không tự ý merge `main`, deploy Production, chạy migration Production hoặc phát hành ứng dụng khi chưa được chủ dự án cho phép.
- Không force-push, reset hoặc ghi đè công việc của developer khác.

Nếu một yêu cầu mâu thuẫn với các quy tắc này: cảnh báo và hỏi lại chủ dự án trước khi thực hiện.

## 3. Conflict và tính năng phụ thuộc

- **PR vào `develop` bị conflict:** có thể tạo nhánh tích hợp DEV riêng để xử lý, giữ nhánh feature gốc sạch. Không dùng nhánh tích hợp này để mở PR vào `main`.
- **PR vào `main` bị conflict:** cập nhật feature theo `main` và kiểm thử lại.
- **Feature phụ thuộc tính năng chưa Go-live:** báo rõ dependency và đề xuất thứ tự phát hành.
- **Trước khi tạo PR vào `main`:** kiểm tra toàn bộ commit và diff, bảo đảm không đưa nhầm code ngoài phạm vi đã duyệt.
- **Nhánh cũ đã tạo từ `develop`:** không mở PR thẳng vào `main`, vì sẽ kéo theo code chưa nghiệm thu. Báo chủ dự án và đề xuất chuyển đúng các commit cần thiết sang nhánh mới tạo từ `main`.

Ví dụ nhánh tích hợp DEV:

```bash
git fetch origin
git switch --no-track -c feat/ten-tinh-nang origin/main
# ... commit và push feature; PR vào develop bị conflict ...
git switch --no-track -c integration/develop/ten-tinh-nang origin/develop
git cherry-pick -x origin/main..feat/ten-tinh-nang
# xử lý conflict tại đây, rồi mở PR integration/develop/ten-tinh-nang → develop
```

Khi sửa lỗi trong lúc UAT: commit bản sửa vào nhánh feature gốc trước, rồi đưa sang nhánh tích hợp DEV. Nhờ vậy nhánh sẽ lên `main` luôn đủ bản sửa.

## 4. Checklist trước mỗi task

- [ ] Kiểm tra repository, remote, branch hiện tại và working tree.
- [ ] Fetch trạng thái mới nhất của `main` và `develop`.
- [ ] Xác định phạm vi task và các repository liên quan.
- [ ] Kiểm tra milestone, issue, PR và dependency nếu có.
- [ ] Tạo nhánh từ `origin/main` mới nhất.
- [ ] Không làm mất các thay đổi local chưa commit.

## 5. Checklist trước khi Go-live

- [ ] Feature đã được kiểm thử và nghiệm thu trên DEV.
- [ ] CI, build, lint, typecheck và các regression test liên quan đều đạt.
- [ ] Đã kiểm tra diff giữa feature và `main`.
- [ ] Các commit đưa lên Production đúng phạm vi.
- [ ] Đã kiểm tra migration, ENV, thứ tự deploy và phương án rollback.
- [ ] Chỉ thực hiện thao tác Production theo phạm vi chủ dự án phê duyệt.
