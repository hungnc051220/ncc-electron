import type { ApiResponse } from "@shared/types";
import { describe, expect, it, vi } from "vitest";
import { fetchAllPages, type PageQuery } from "./fetchAllPages";

type Item = { id: number };

const makeItems = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: index + 1 }));

/** Giả lập backend `limit/offset`: pageCount = ceil(total / pageSize), có thể tự hạ pageSize. */
const pagedBackend = (items: Item[], maxPageSize = Number.POSITIVE_INFINITY) =>
  vi.fn(async ({ current, pageSize }: PageQuery): Promise<ApiResponse<Item>> => {
    const size = Math.min(pageSize, maxPageSize);
    return {
      data: items.slice((current - 1) * size, current * size),
      total: items.length,
      current,
      pageSize: size,
      pageCount: Math.ceil(items.length / size) || 1
    };
  });

describe("fetchAllPages", () => {
  it("loads everything in one request when it fits in a page", async () => {
    const fetchPage = pagedBackend(makeItems(53));

    const result = await fetchAllPages(fetchPage, { getKey: (item) => item.id });

    expect(result).toHaveLength(53);
    expect(fetchPage).toHaveBeenCalledTimes(1);
    expect(fetchPage).toHaveBeenCalledWith({ current: 1, pageSize: 100 });
  });

  it("follows every page past 100 records without a hard cap", async () => {
    const fetchPage = pagedBackend(makeItems(257));

    const result = await fetchAllPages(fetchPage, { getKey: (item) => item.id });

    expect(result).toHaveLength(257);
    expect(new Set(result.map((item) => item.id)).size).toBe(257);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("uses the page size the backend actually served when it caps pageSize", async () => {
    const fetchPage = pagedBackend(makeItems(120), 50);

    const result = await fetchAllPages(fetchPage, { getKey: (item) => item.id });

    expect(result).toHaveLength(120);
    expect(fetchPage).toHaveBeenCalledTimes(3);
  });

  it("stops on an empty page even if pageCount says otherwise", async () => {
    const fetchPage = vi.fn(
      async ({ current }: PageQuery): Promise<ApiResponse<Item>> => ({
        data: current === 1 ? makeItems(3) : [],
        total: 3,
        current,
        pageSize: 100,
        pageCount: 99
      })
    );

    const result = await fetchAllPages(fetchPage, { getKey: (item) => item.id });

    expect(result).toHaveLength(3);
    expect(fetchPage).toHaveBeenCalledTimes(2);
  });

  it("dedupes records shifted between pages and reloads once when records are missing", async () => {
    const items = makeItems(150);
    let call = 0;
    // Lần tải đầu: trang 2 bị dịch (lặp lại bản ghi 100, mất bản ghi 150); lần tải lại: dữ liệu ổn định.
    const fetchPage = vi.fn(
      async ({ current, pageSize }: PageQuery): Promise<ApiResponse<Item>> => {
        call += 1;
        const offset = (current - 1) * pageSize;
        // Lần gọi thứ 2 (trang 2 của lượt đầu): dịch lùi 1 bản ghi do có người xóa/thêm đúng lúc tải.
        const data =
          call === 2
            ? items.slice(offset - 1, offset - 1 + 50)
            : items.slice(offset, offset + pageSize);
        return {
          data,
          total: 150,
          current,
          pageSize,
          pageCount: 2
        };
      }
    );

    const result = await fetchAllPages(fetchPage, { getKey: (item) => item.id });

    expect(result).toHaveLength(150);
    expect(fetchPage).toHaveBeenCalledTimes(4);
  });
});
