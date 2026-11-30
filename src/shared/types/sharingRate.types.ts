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
  /** Phụ thu cho vé U22 (giá bán), áp dụng ngay khi lưu. */
  u22SurchargeEnabled: boolean;
  /** Thời điểm lưu (giờ VN, ISO 8601 có múi giờ). */
  savedAt: string;
  /** ACTIVE đang áp dụng, PENDING chờ áp dụng, ENDED đã kết thúc, SUPERSEDED đã hủy/thay trước khi áp dụng. */
  state: "ACTIVE" | "PENDING" | "ENDED" | "SUPERSEDED";
  /** Phân chia doanh thu của phiên bản áp dụng cho đơn tạo từ thời điểm này (ISO 8601 có múi giờ). */
  effectiveFrom: string;
  createdOnUtc: string;
  createdUser: string;
  previousEnabled: boolean | null;
  previousBaseTicketPrice: number | null;
  previousU22SurchargeEnabled: boolean | null;
}

/** Phân chia doanh thu đang áp dụng hoặc chờ áp dụng. */
export interface RevenueSplitPlan {
  versionId: number;
  enabled: boolean;
  baseTicketPrice: number | null;
  effectiveFrom: string;
}

export interface RevenueSplitConfig {
  /** false khi DB chưa chạy migration 20261130_02_revenue_split. */
  schemaReady: boolean;
  /** OFF đang tắt, PENDING chờ áp dụng, ACTIVE đang áp dụng. */
  status: "OFF" | "PENDING" | "ACTIVE";
  /** Giá trị của kế hoạch đang sửa (chờ áp dụng, nếu không thì đang áp dụng). */
  enabled: boolean;
  baseTicketPrice: number | null;
  effectiveFrom: string | null;
  u22SurchargeEnabled: boolean;
  active: RevenueSplitPlan | null;
  pending: RevenueSplitPlan | null;
  /** Hôm nay theo giờ VN (YYYY-MM-DD): ngày bắt đầu sớm nhất. */
  today: string;
  current: RevenueSplitConfigVersion | null;
  history: RevenueSplitConfigVersion[];
  limits: { min: number; max: number; step: number };
}

export interface UpdateRevenueSplitConfigDto {
  enabled: boolean;
  baseTicketPrice?: number;
  /** Ngày bắt đầu áp dụng phân chia doanh thu (YYYY-MM-DD, từ 00:00 giờ VN; hôm nay = ngay). */
  effectiveDate?: string;
  u22SurchargeEnabled: boolean;
  /** Id phiên bản mới nhất đang hiển thị (null khi chưa có): backend trả 409 nếu người khác vừa lưu. */
  expectedVersionId: number | null;
}
