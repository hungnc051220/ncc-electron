import type { ApiResponse } from "@shared/types";

export interface PageQuery {
  current: number;
  pageSize: number;
}

interface FetchAllPagesOptions<T> {
  /** Số bản ghi mỗi request; backend dùng `limit/offset`, không giới hạn trên. */
  pageSize?: number;
  /** Khóa để bỏ bản ghi trùng giữa các trang (dữ liệu dịch trang khi có người thêm/xóa đúng lúc tải). */
  getKey?: (item: T) => string | number;
}

export const DEFAULT_FETCH_ALL_PAGE_SIZE = 100;

const toPositiveNumber = (value: unknown) => {
  const parsed = Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 0;
};

const fetchSequentially = async <T>(
  fetchPage: (query: PageQuery) => Promise<ApiResponse<T>>,
  pageSize: number,
  getKey?: (item: T) => string | number
) => {
  const items = new Map<string | number, T>();
  let total = 0;
  let current = 1;
  let pageCount = 1;

  do {
    const response = await fetchPage({ current, pageSize });
    const data = response.data ?? [];
    data.forEach((item, index) => {
      items.set(getKey ? getKey(item) : `${current}:${index}`, item);
    });
    total = toPositiveNumber(response.total);
    // Backend có thể tự hạ pageSize: tính số trang theo pageSize thực tế backend trả về.
    const servedPageSize = toPositiveNumber(response.pageSize) || pageSize;
    pageCount = Math.max(toPositiveNumber(response.pageCount), Math.ceil(total / servedPageSize));
    if (data.length === 0) break;
    current += 1;
  } while (current <= pageCount);

  return { items: [...items.values()], total };
};

/**
 * Tải hết mọi trang của một API phân trang (`current`/`pageSize`, trả `total`/`pageCount`), không giới
 * hạn cứng số bản ghi: lặp tới trang cuối do backend báo, dừng sớm khi gặp trang rỗng. Khi có `getKey`, nếu
 * số bản ghi khác nhau ít hơn `total` (dữ liệu đổi giữa các request làm dịch offset) thì tải lại một lần.
 */
export const fetchAllPages = async <T>(
  fetchPage: (query: PageQuery) => Promise<ApiResponse<T>>,
  { pageSize = DEFAULT_FETCH_ALL_PAGE_SIZE, getKey }: FetchAllPagesOptions<T> = {}
): Promise<T[]> => {
  const first = await fetchSequentially(fetchPage, pageSize, getKey);
  if (!getKey || first.items.length >= first.total) return first.items;

  const retry = await fetchSequentially(fetchPage, pageSize, getKey);
  return retry.items.length >= first.items.length ? retry.items : first.items;
};
