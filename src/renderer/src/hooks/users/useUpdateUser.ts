import { useMutation, useQueryClient } from "@tanstack/react-query";
import { usersKeys } from "./keys";
import { UserUpdateDto, usersApi } from "@renderer/api/users.api";

export const useUpdateUser = () => {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: ({ id, dto }: { id: number; dto: UserUpdateDto }) => usersApi.update(id, dto),

    onSuccess: (_data, { id }) => {
      queryClient.invalidateQueries({
        queryKey: usersKeys.all
      });
      queryClient.invalidateQueries({
        queryKey: usersKeys.getDetail(id)
      });
    }
  });
};
