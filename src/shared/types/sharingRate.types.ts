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

/** Một phiên bản "Cấu hình giá vé gốc" (bảng RevenueSplitConfig, chỉ thêm mới, không sửa phiên bản cũ). */
export interface RevenueSplitConfigVersion {
  id: number;
  enabled: boolean;
  baseTicketPrice: number | null;
  /** Áp dụng cho đơn tạo từ thời điểm này (ISO 8601 có múi giờ). */
  effectiveFrom: string;
  createdOnUtc: string;
  createdUser: string;
  previousEnabled: boolean | null;
  previousBaseTicketPrice: number | null;
}

export interface RevenueSplitConfig {
  /** false khi DB chưa chạy migration 20261130_01_revenue_split. */
  schemaReady: boolean;
  enabled: boolean;
  baseTicketPrice: number | null;
  current: RevenueSplitConfigVersion | null;
  history: RevenueSplitConfigVersion[];
  limits: { min: number; max: number; step: number };
}

export interface UpdateRevenueSplitConfigDto {
  enabled: boolean;
  baseTicketPrice?: number;
  /** Id phiên bản mới nhất đang hiển thị (null khi chưa có): backend trả 409 nếu người khác vừa lưu. */
  expectedVersionId: number | null;
}
