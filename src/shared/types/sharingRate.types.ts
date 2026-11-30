export interface SharingRateProps {
  id: number;
  manufacturerId: number;
  filmId: number;
  fromDate: string;
  toDate: string;
  rate: number;
  createdOnUtc: string;
  updatedOnUtc: string;
  createdBy: number;
  updatedBy: string;
  deleted: boolean;
}

export interface SharingRatePaymentHistoryProps {
  itemId: number;
  manufacturerId: number;
  manufacturerName: string;
  filmId: number;
  filmName: string;
  paymentDate: string;
  paidAmount: number;
  note?: string;
  createdOnUtc: string;
  createdBy: number;
  updatedOnUtc: string;
  updatedBy: number;
  premieredDay: string;
}

/**
 * Một phiên bản "Cấu hình phụ thu vé" (bảng RevenueSplitConfig, chỉ thêm mới, không sửa phiên bản cũ). Mỗi phiên bản
 * giữ hai công tắc độc lập: phân chia doanh thu phụ thu (+ giá vé gốc) và phụ thu phim dài cho vé U22.
 */
export interface RevenueSplitConfigVersion {
  id: number;
  enabled: boolean;
  baseTicketPrice: number | null;
  /** Áp dụng phụ thu phim dài cho vé U22 (giá bán). */
  u22SurchargeEnabled: boolean;
  /** Áp dụng cho đơn tạo từ thời điểm này (ISO 8601 có múi giờ). */
  effectiveFrom: string;
  createdOnUtc: string;
  createdUser: string;
  previousEnabled: boolean | null;
  previousBaseTicketPrice: number | null;
  previousU22SurchargeEnabled: boolean | null;
}

export interface RevenueSplitConfig {
  /** false khi DB chưa chạy migration 20261130_02_revenue_split. */
  schemaReady: boolean;
  enabled: boolean;
  baseTicketPrice: number | null;
  u22SurchargeEnabled: boolean;
  current: RevenueSplitConfigVersion | null;
  history: RevenueSplitConfigVersion[];
  limits: { min: number; max: number; step: number };
}

export interface UpdateRevenueSplitConfigDto {
  enabled: boolean;
  baseTicketPrice?: number;
  u22SurchargeEnabled: boolean;
  /** Id phiên bản mới nhất đang hiển thị (null khi chưa có): backend trả 409 nếu người khác vừa lưu. */
  expectedVersionId: number | null;
}
