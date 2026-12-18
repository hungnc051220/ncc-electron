import { showTimeSlotsApi } from "@renderer/api/showTimeSlots.api";
import { useQuery } from "@tanstack/react-query";
import { showTimeSlotsKeys } from "./keys";

/** Toàn bộ khung giờ (ca chiếu) chưa xóa, tải hết các trang. */
export const useAllShowTimeSlots = () =>
  useQuery({
    queryKey: showTimeSlotsKeys.allPages,
    queryFn: showTimeSlotsApi.getAllPages
  });
