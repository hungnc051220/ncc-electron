import { QueryClient } from "@tanstack/react-query";
import { planScreeningsKeys } from "./keys";

/**
 * Tải lại dữ liệu suất chiếu sau khi tạo / sửa / xóa.
 *
 * Chỉ `invalidateQueries`: query đang hiển thị được tải lại (giữ dữ liệu cũ tới khi có dữ liệu mới), query không hiển
 * thị bị đánh dấu cũ. Không `removeQueries` trên cùng key: xóa query ngay sau khi invalidate làm hủy lượt tải lại vừa
 * bắt đầu, bảng mất dữ liệu rồi tải lại từ đầu (mỗi query gửi 2 lần) và dồn render đúng lúc popup đang đóng.
 *
 * Nơi gọi sau thao tác thành công KHÔNG chờ promise này (popup đóng ngay khi API tạo/xóa trả về): danh sách tải lại
 * chậm hoặc lỗi không giữ popup.
 */
export const invalidatePlanScreeningsQueries = (queryClient: QueryClient) =>
  Promise.all([
    queryClient.invalidateQueries({ queryKey: planScreeningsKeys.all }),
    queryClient.invalidateQueries({ queryKey: planScreeningsKeys.allAvailableDates }),
    queryClient.invalidateQueries({ queryKey: ["plan-screening-by-date"] }),
    queryClient.invalidateQueries({ queryKey: ["plan-screening"] })
  ]).then(() => undefined);
