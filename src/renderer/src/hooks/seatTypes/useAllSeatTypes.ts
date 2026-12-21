import { seatTypesApi } from "@renderer/api/seatTypes.api";
import { useQuery } from "@tanstack/react-query";
import { seatTypesKeys } from "./keys";

/** Toàn bộ loại ghế, tải hết các trang. */
export const useAllSeatTypes = () =>
  useQuery({
    queryKey: seatTypesKeys.allPages,
    queryFn: seatTypesApi.getAllPages
  });
