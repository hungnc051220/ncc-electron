import { act, renderHook, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useDevToolsOpened } from "./useDevToolsOpened";

type Listener = (opened: boolean) => void;

const mockApi = (initial: boolean) => {
  let listener: Listener | undefined;
  const unsubscribe = vi.fn();
  const api = {
    isDevToolsOpened: vi.fn(async () => initial),
    onDevToolsStateChange: vi.fn((cb: Listener) => {
      listener = cb;
      return unsubscribe;
    })
  };
  Object.assign(window, { api });
  return { api, unsubscribe, emit: (opened: boolean) => act(() => listener?.(opened)) };
};

describe("useDevToolsOpened", () => {
  afterEach(() => {
    Reflect.deleteProperty(window, "api");
  });

  it("đọc trạng thái ban đầu và theo dõi khi DevTools mở / đóng", async () => {
    const mock = mockApi(true);
    const { result, unmount } = renderHook(() => useDevToolsOpened());

    await waitFor(() => expect(result.current).toBe(true));
    mock.emit(false);
    expect(result.current).toBe(false);
    mock.emit(true);
    expect(result.current).toBe(true);

    unmount();
    expect(mock.unsubscribe).toHaveBeenCalledTimes(1);
  });

  it("bản không có cầu nối DevTools (preload cũ / trình duyệt): luôn false", () => {
    Object.assign(window, { api: {} });
    const { result } = renderHook(() => useDevToolsOpened());
    expect(result.current).toBe(false);
  });
});
