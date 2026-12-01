import type { VnpaySposPaymentType } from "@shared/types";

/**
 * Lưu bền (localStorage) yêu cầu SmartPOS đang chờ và các đơn đã xử lý "đã thanh toán"/"cần đối
 * soát", để sau khi tắt/mở lại Electron vẫn theo dõi tiếp và không in vé hai lần. Mọi truy cập storage
 * đều có thể ném lỗi (bị chặn, đầy): khi đó dùng bộ nhớ tạm trong phiên chạy.
 */

export const VNPAY_SPOS_PENDING_STORAGE_KEY = "vnpaySposPendingPayment";
export const VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY = "vnpaySposHandledPaidOrders";
export const VNPAY_SPOS_HANDLED_RECONCILE_STORAGE_KEY = "vnpaySposHandledReconcileOrders";
/** Yêu cầu đang chờ cũ hơn mức này bị bỏ: backend vẫn là nguồn sự thật khi mở lại đơn. */
export const VNPAY_SPOS_PENDING_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAX_HANDLED_ORDERS = 50;

export interface SmartPosPendingPayment {
  orderId: number;
  posShortName: string;
  /** Phương thức thu ngân đã chọn khi giao đơn; `null` khi để khách chọn trên máy. */
  paymentType?: VnpaySposPaymentType | null;
  /** ISO time quầy giao đơn cho SmartPOS. */
  startedAt: string;
}

export type SmartPosStorage = Pick<Storage, "getItem" | "setItem" | "removeItem">;

/**
 * Bọc storage: lỗi đọc/ghi không ném ra ngoài; ghi lỗi thì giữ giá trị trong bộ nhớ (ưu tiên khi đọc)
 * để tracker và thông báo vẫn chống xử lý trùng trong phiên chạy hiện tại.
 */
export const withSmartPosMemoryFallback = (
  getPrimary: (() => SmartPosStorage | null) | SmartPosStorage | null
): SmartPosStorage => {
  const memory = new Map<string, string>();
  const primary = () => {
    try {
      return typeof getPrimary === "function" ? getPrimary() : getPrimary;
    } catch {
      return null;
    }
  };

  return {
    getItem: (key) => {
      if (memory.has(key)) return memory.get(key) ?? null;
      try {
        return primary()?.getItem(key) ?? null;
      } catch {
        return null;
      }
    },
    setItem: (key, value) => {
      try {
        const storage = primary();
        if (!storage) throw new Error("storage unavailable");
        storage.setItem(key, value);
        memory.delete(key);
      } catch {
        memory.set(key, value);
      }
    },
    removeItem: (key) => {
      memory.delete(key);
      try {
        primary()?.removeItem(key);
      } catch {
        // Bỏ qua: bản trong bộ nhớ đã được xóa.
      }
    }
  };
};

const defaultStorage = withSmartPosMemoryFallback(() =>
  typeof window === "undefined" ? null : window.localStorage
);

/** localStorage (bền qua khởi động lại), dùng chung bộ nhớ dự phòng cho mọi tracker/thông báo. */
export const getDefaultSmartPosStorage = (): SmartPosStorage => defaultStorage;

const readJson = (storage: SmartPosStorage, key: string): unknown => {
  try {
    const raw = storage.getItem(key);
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
};

const writeJson = (storage: SmartPosStorage, key: string, value: unknown) =>
  storage.setItem(key, JSON.stringify(value));

const isPendingPayment = (value: unknown): value is SmartPosPendingPayment => {
  const entry = value as Partial<SmartPosPendingPayment> | null;
  return (
    !!entry &&
    Number.isInteger(entry.orderId) &&
    Number(entry.orderId) > 0 &&
    typeof entry.posShortName === "string" &&
    entry.posShortName.length > 0 &&
    typeof entry.startedAt === "string" &&
    Number.isFinite(Date.parse(entry.startedAt))
  );
};

export interface ReadSmartPosPendingOptions {
  /** Quầy hiện tại: yêu cầu của quầy khác bị xóa. */
  posShortName?: string | null;
  now?: number;
}

/** Yêu cầu đang chờ hợp lệ; bản hỏng, quá 24 giờ hoặc của quầy khác bị xóa và trả về `null`. */
export const readSmartPosPending = (
  storage: SmartPosStorage,
  { posShortName, now = Date.now() }: ReadSmartPosPendingOptions = {}
): SmartPosPendingPayment | null => {
  const value = readJson(storage, VNPAY_SPOS_PENDING_STORAGE_KEY);
  if (value === null) return null;
  const isUsable =
    isPendingPayment(value) &&
    now - Date.parse(value.startedAt) <= VNPAY_SPOS_PENDING_MAX_AGE_MS &&
    (!posShortName || value.posShortName === posShortName);
  if (isUsable) return value;
  storage.removeItem(VNPAY_SPOS_PENDING_STORAGE_KEY);
  return null;
};

export const writeSmartPosPending = (storage: SmartPosStorage, pending: SmartPosPendingPayment) =>
  writeJson(storage, VNPAY_SPOS_PENDING_STORAGE_KEY, pending);

/** Xóa yêu cầu đang chờ; có `orderId` thì chỉ xóa khi đúng đơn đó (không xóa nhầm đơn khác). */
export const clearSmartPosPending = (storage: SmartPosStorage, orderId?: number) => {
  if (orderId !== undefined && readSmartPosPending(storage)?.orderId !== orderId) return;
  storage.removeItem(VNPAY_SPOS_PENDING_STORAGE_KEY);
};

const markOrderHandled = (storage: SmartPosStorage, key: string, orderId: number) => {
  const value = readJson(storage, key);
  const handled = Array.isArray(value)
    ? value.filter((id): id is number => Number.isInteger(id))
    : [];
  if (handled.includes(orderId)) return false;
  writeJson(storage, key, [...handled, orderId].slice(-MAX_HANDLED_ORDERS));
  return true;
};

/**
 * Đánh dấu đơn đã xử lý "đã thanh toán". Dùng chung cho tracker và thông báo toàn cục nên không bên
 * nào xử lý trùng. Trả về `false` nếu đơn đã được đánh dấu trước đó.
 */
export const markSmartPosPaidHandled = (storage: SmartPosStorage, orderId: number) =>
  markOrderHandled(storage, VNPAY_SPOS_HANDLED_PAID_STORAGE_KEY, orderId);

/** Như `markSmartPosPaidHandled`, cho cảnh báo cần đối soát. */
export const markSmartPosReconcileHandled = (storage: SmartPosStorage, orderId: number) =>
  markOrderHandled(storage, VNPAY_SPOS_HANDLED_RECONCILE_STORAGE_KEY, orderId);

/**
 * Đơn SmartPOS đã thanh toán nhưng chưa in xong vé trên máy này. Ghi TRƯỚC khi in, xóa khi backend ghi
 * nhận đã in. Chống trùng "đã thanh toán" (`markSmartPosPaidHandled`) không bao giờ chặn việc in lại:
 * sau khi máy in lỗi hoặc Electron tắt giữa chừng, danh sách này (đối chiếu `printedOnUtc` của đơn) cho
 * biết vé nào còn phải in. Không tự in lại (có thể đã in ra giấy trước khi tắt): thu ngân bấm In vé.
 */
export const VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY = "vnpaySposPrintPendingOrders";

export const readSmartPosPrintPending = (storage: SmartPosStorage): number[] => {
  const value = readJson(storage, VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY);
  return Array.isArray(value)
    ? value.filter((id): id is number => Number.isInteger(id) && id > 0)
    : [];
};

export const addSmartPosPrintPending = (storage: SmartPosStorage, orderId: number) => {
  const pending = readSmartPosPrintPending(storage);
  if (pending.includes(orderId)) return;
  writeJson(
    storage,
    VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY,
    [...pending, orderId].slice(-MAX_HANDLED_ORDERS)
  );
};

export const removeSmartPosPrintPending = (storage: SmartPosStorage, orderId: number) => {
  const pending = readSmartPosPrintPending(storage);
  if (!pending.includes(orderId)) return;
  writeJson(
    storage,
    VNPAY_SPOS_PRINT_PENDING_STORAGE_KEY,
    pending.filter((id) => id !== orderId)
  );
};
