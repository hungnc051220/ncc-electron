import { QueryClient, QueryClientProvider, useQuery } from "@tanstack/react-query";
import { act, renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { planScreeningsApi } from "@renderer/api/planScreenings.api";
import { invalidatePlanScreeningsQueries } from "./invalidatePlanScreeningsQueries";
import { planScreeningsKeys } from "./keys";
import { useCreatePlanScreening } from "./useCreatePlanScreening";
import { useDeletePlanScreening } from "./useDeletePlanScreening";

const LIST_KEY = [...planScreeningsKeys.all, "all-pages", { planCinemaId: 1 }];

/** Query danh sách đang hiển thị: lần đầu trả ngay, các lần tải lại treo tới khi test cho trả về. */
const setup = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } }
  });
  let releaseRefetch: (value: string[]) => void = () => undefined;
  const listFn = vi
    .fn<() => Promise<string[]>>()
    .mockResolvedValueOnce(["suất cũ"])
    .mockImplementation(
      () =>
        new Promise<string[]>((resolve) => {
          releaseRefetch = resolve;
        })
    );
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  );
  const list = renderHook(() => useQuery({ queryKey: LIST_KEY, queryFn: listFn }), { wrapper });
  // Đọc từ cache: kết quả hook chỉ render lại theo thuộc tính đã dùng lúc render (tracked props).
  const listState = () => queryClient.getQueryState(LIST_KEY);
  return {
    listState,
    queryClient,
    listFn,
    wrapper,
    list,
    releaseRefetch: (value: string[]) => releaseRefetch(value)
  };
};

describe("thao tác suất chiếu không chờ tải lại danh sách", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("xóa suất: mutation xong ngay khi API trả về dù danh sách đang tải lại; danh sách cũ giữ tới khi có dữ liệu mới", async () => {
    const mockDelete = vi.spyOn(planScreeningsApi, "delete").mockResolvedValue([]);
    const actual = setup();
    await waitFor(() => expect(actual.listState()?.data).toEqual(["suất cũ"]));

    const mutation = renderHook(() => useDeletePlanScreening(), { wrapper: actual.wrapper });
    await act(() => mutation.result.current.mutateAsync([7]));

    // mutateAsync đã trả về: thao tác xong, không chờ lượt tải lại đang treo.
    expect(mockDelete.mock.calls[0][0]).toEqual([7]);
    // Danh sách đang tải lại (chưa trả) nhưng vẫn giữ dữ liệu cũ, query không bị xóa khỏi cache.
    await waitFor(() => expect(actual.listState()?.fetchStatus).toBe("fetching"));
    expect(actual.listState()?.data).toEqual(["suất cũ"]);
    expect(actual.queryClient.getQueryCache().find({ queryKey: LIST_KEY })).toBeDefined();

    actual.releaseRefetch(["suất mới"]);
    await waitFor(() => expect(actual.listState()?.data).toEqual(["suất mới"]));
    // Một lượt tải lại duy nhất (không hủy rồi gửi lại).
    expect(actual.listFn).toHaveBeenCalledTimes(2);
  });

  it("tạo suất: mutation xong ngay dù danh sách tải lại lỗi", async () => {
    vi.spyOn(planScreeningsApi, "create").mockResolvedValue({ id: 9 } as never);
    const actual = setup();
    await waitFor(() => expect(actual.listState()?.data).toEqual(["suất cũ"]));
    actual.listFn.mockReset().mockRejectedValue(new Error("500"));

    const mutation = renderHook(() => useCreatePlanScreening(), { wrapper: actual.wrapper });
    await act(() => mutation.result.current.mutateAsync({} as never));

    expect(actual.queryClient.getMutationCache().getAll()[0].state.status).toBe("success");
    await waitFor(() => expect(actual.listState()?.status).toBe("error"));
    expect(actual.listState()?.data).toEqual(["suất cũ"]);
  });

  it("invalidatePlanScreeningsQueries không xóa query khỏi cache", async () => {
    const actual = setup();
    await waitFor(() => expect(actual.listState()?.data).toEqual(["suất cũ"]));
    const removeSpy = vi.spyOn(actual.queryClient, "removeQueries");

    void invalidatePlanScreeningsQueries(actual.queryClient);

    expect(removeSpy).not.toHaveBeenCalled();
    await waitFor(() => expect(actual.listState()?.fetchStatus).toBe("fetching"));
    actual.releaseRefetch(["suất mới"]);
    await waitFor(() => expect(actual.listState()?.data).toEqual(["suất mới"]));
  });
});
