import { usersApi } from "@renderer/api/users.api";
import { useQuery } from "@tanstack/react-query";
import { usersKeys } from "./keys";

interface UseUserDetailOptions {
  enabled?: boolean;
  /** Luôn tải lại khi mount, không dùng bản cache (vd hộp sửa người dùng cần nhóm hiện tại). */
  fresh?: boolean;
}

export const useUserDetail = (
  id: number,
  { enabled = true, fresh = false }: UseUserDetailOptions = {}
) =>
  useQuery({
    queryKey: usersKeys.getDetail(id),
    queryFn: () => usersApi.getDetail(id),
    enabled: enabled && !!id,
    ...(fresh ? { staleTime: 0, refetchOnMount: "always" as const } : {})
  });
