import { api } from "@renderer/api/client";
import {
  DiscountOfflineUsageReportResponse,
  ExamineTicketByPlanProps,
  FilmOwnerRevenueReportProps,
  MonthlyReportPlanProps,
  MonthlyReportRoomProps,
  MonthlyReportTicketProps,
  PaymentMethodRevenueOrdersResponse,
  PaymentMethodRevenueReportResponse,
  ReportMonthlyRevenueTicketByStaffProps,
  ReportRevenueFilmByStaffProps,
  ReportRevenueFilmProps,
  ReportRevenueSharingByFilmResponse,
  ReportRevenueSharingDetailResponse,
  ReportRevenueStaffProps,
  ReportU22UsageProps,
  ReportVoucherUsageProps,
  YearlyReportDetailResponse,
  YearlyReportSummaryItem,
  YearlyReportType
} from "@shared/types";
export interface ReportRevenueByFilmDto {
  fromDate?: string;
  toDate?: string;
  userId?: number;
  manufacturerId?: number;
  filmId?: number;
  dayType?: number; //1: theo lịch chiếu, 2: theo ngày bán
  dateType?: number; //1: theo lịch chiếu, 2: theo ngày bán
  reportType?: string;
}

export interface ReportQuarterlyDto {
  year: number;
  quarter: number;
  reportType: string;
}

export interface ReportYearlyDto {
  year: number;
  reportType: YearlyReportType;
}

export interface ReportRevenueSharingDto {
  fromDate?: string;
  toDate?: string;
  manufacturerIds?: number[];
  filmIds?: number[];
}

export interface ReportRevenueSharingDetailDto {
  filmId: number;
  manufacturerId: number;
  fromDate?: string;
  toDate?: string;
}

export interface PaymentMethodRevenueReportDto {
  storeId: number;
  fromDate: string;
  toDate: string;
}

/** Một dòng "Danh sách vé bán" (nhãn cổng thanh toán + kênh) để lấy danh sách đơn của dòng đó. */
export interface PaymentMethodRevenueOrdersDto {
  fromDate: string;
  toDate: string;
  sourceName: string;
  isOnline: boolean;
  /** Chỉ để thu hẹp truy vấn; đơn luôn được chọn theo nhãn cổng thanh toán. */
  paymentMethodSystemNames?: string[];
}

export interface DiscountOfflineUsageReportDto {
  storeId: number;
  fromDate: string;
  toDate: string;
  discountName?: string;
}

export const reportsApi = {
  getReportRevenueByFilm: async (
    dto: ReportRevenueByFilmDto
  ): Promise<ReportRevenueFilmByStaffProps> => {
    const res = await api.post("/api/reports/revenue-by-film", dto);
    return res.data;
  },
  /**
   * Báo cáo doanh thu theo phim cho chủ phim (bắt buộc `manufacturerId`): giá và doanh thu không gồm phụ thu.
   * 409 `FILM_OWNER_REVENUE_SURCHARGE_UNRESOLVED` khi còn vé chưa xác định phụ thu (không trả dữ liệu).
   */
  getFilmOwnerRevenueByFilm: async (
    dto: ReportRevenueByFilmDto
  ): Promise<FilmOwnerRevenueReportProps> => {
    const res = await api.post("/api/reports/revenue-by-film/film-owner", dto);
    return res.data;
  },
  getReportRevenueDayInMonth: async (
    dto: ReportRevenueByFilmDto
  ): Promise<ReportMonthlyRevenueTicketByStaffProps> => {
    const res = await api.post("/api/reports/revenue-day-in-month", dto);
    return res.data;
  },
  getReportExamineTicketByPlan: async (
    dto: ReportRevenueByFilmDto
  ): Promise<ExamineTicketByPlanProps> => {
    const res = await api.post("/api/reports/examine-ticket-by-plan", dto);
    return res.data;
  },
  getReportU22Usage: async (dto: ReportRevenueByFilmDto): Promise<ReportU22UsageProps> => {
    const res = await api.post("/api/reports/u22-usage", dto);
    return res.data;
  },
  getReportVoucherUsage: async (dto: ReportRevenueByFilmDto): Promise<ReportVoucherUsageProps> => {
    const res = await api.post("/api/reports/voucher-usage", dto);
    return res.data;
  },
  getReportMonthly: async (
    dto: ReportRevenueByFilmDto
  ): Promise<MonthlyReportPlanProps | MonthlyReportTicketProps | MonthlyReportRoomProps> => {
    const res = await api.post("/api/reports/monthly-report", dto);
    return res.data;
  },
  getReportQuarterly: async (
    dto: ReportQuarterlyDto
  ): Promise<MonthlyReportPlanProps | MonthlyReportTicketProps | MonthlyReportRoomProps> => {
    const res = await api.post("/api/reports/quarterly-report", dto);
    return res.data;
  },
  getReportYearly: async (
    dto: ReportYearlyDto
  ): Promise<
    YearlyReportDetailResponse | YearlyReportSummaryItem[] | { data: YearlyReportSummaryItem[] }
  > => {
    const res = await api.post("/api/reports/yearly-report", dto);
    return res.data;
  },
  getReportTicketSalesRevenue: async (
    dto: ReportRevenueByFilmDto
  ): Promise<ReportRevenueFilmProps | ReportRevenueStaffProps> => {
    const res = await api.post("/api/reports/revenue", dto);
    return res.data;
  },
  getReportRevenueSharing: async (
    dto?: ReportRevenueSharingDto
  ): Promise<ReportRevenueSharingByFilmResponse> => {
    const res = await api.post("/api/reports/revenue-sharing/by-film", dto);
    return res.data;
  },
  getReportRevenueSharingDetails: async (
    dto: ReportRevenueSharingDetailDto
  ): Promise<ReportRevenueSharingDetailResponse> => {
    const res = await api.post("/api/reports/revenue-sharing-details", dto);
    return res.data;
  },
  getPaymentMethodRevenueReport: async (
    dto: PaymentMethodRevenueReportDto
  ): Promise<PaymentMethodRevenueReportResponse> => {
    const res = await api.post("/api/reports/payment-method-revenue", dto);
    return res.data;
  },
  getPaymentMethodRevenueOrders: async (
    dto: PaymentMethodRevenueOrdersDto
  ): Promise<PaymentMethodRevenueOrdersResponse> => {
    const res = await api.post("/api/reports/payment-method-revenue/orders", dto);
    return res.data;
  },
  getDiscountOfflineUsageReport: async (
    dto: DiscountOfflineUsageReportDto
  ): Promise<DiscountOfflineUsageReportResponse> => {
    const res = await api.post("/api/reports/discount-offline-usage", dto);
    return res.data;
  }
};
