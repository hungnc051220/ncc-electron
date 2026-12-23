import { UserProps } from "./user.types";

export interface AuditLogProps {
  id: number;
  userId?: number | null;
  username?: string | null;
  model?: string | null;
  user?: UserProps | null;
  entityId?: string | number | null;
  action?: string | null;
  oldValues?: unknown;
  newValues?: unknown;
  changedFields?: unknown;
  timestamp?: string | null;
}

export interface RevenueByEmployeeProps {
  userId: number;
  userName: string;
  fullName?: string;
  onQuantity: number | null;
  offQuantity: number | null;
  totalQuantity: number | null;
  offSaleVietQr: number | null;
  offSaleVnPayQr: number | null;
  /** Doanh thu offline thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR); backend cũ không trả. */
  offSaleSmartPos?: number | null;
  actualOffSale: number | null;
  totalSale: number | null;
}

export interface RevenueByFilmProps {
  filmId: number;
  filmName: string;
  onQuantity: number | null;
  offQuantity: number | null;
  totalQuantity: number | null;
  offSaleVietQr: number | null;
  offSaleVnPayQr: number | null;
  /** Doanh thu offline thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR); backend cũ không trả. */
  offSaleSmartPos?: number | null;
  actualOffSale: number | null;
  totalSale: number | null;
  onSaleTotal: number | null;
}

export interface TotalRevenueProps {
  onQuantity: number;
  offQuantity: number;
  totalQuantity: number;
  offSaleVietQr: number;
  offSaleVnPayQr: number;
  offSaleSmartPos?: number;
  actualOffSale: number;
  totalSale: number;
  totalPlanCount: number;
  onSaleTotal: number | null;
  crmDiscount: TotalRevenueDiscountProps;
  internalDiscount: TotalRevenueDiscountProps;
}

export interface TotalRevenueDiscountProps {
  discountOffline?: number;
  discountOnline?: number;
  discountPartner?: number;
  discountTotal?: number;
}

export interface TotalRevenue2Props {
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  actualSale: number;
  prices: Price2[];
}

export interface ReportRevenueStaffProps {
  revenueByEmployee: RevenueByEmployeeProps[];
  totalByEmployee: TotalRevenueProps;
}

export interface ReportRevenueFilmProps {
  revenueByFilm: RevenueByFilmProps[];
  totalByFilm: TotalRevenueProps;
}

export interface ReportRevenueFilmByStaffProps {
  revenuesByFilm: RevenuesByFilmProps[];
  priceHeaders: number[];
  totalRevenue: TotalRevenueProps;
  totalRevenueOnline: TotalRevenueOnlineProps;
  totalRevenueOffline: TotalRevenueOnlineProps;
}

export interface ReportMonthlyRevenueTicketByStaffProps {
  revenuesByDay: RevenuesByDayProps[];
  priceHeaders: number[];
  totalRevenue: TotalRevenue2Props;
  totalRevenueOnline: TotalRevenueOnlineProps;
  totalRevenueOffline: TotalRevenueOnlineProps;
}

export interface RevenuesByDayProps {
  projectDate: string;
  isOnline: boolean;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  actualSale: number;
  prices: Price2[];
}

export interface Price2 {
  price: number;
  totalQuantity: number;
}

/**
 * Cột voucher giấy của báo cáo `revenue-by-film` (suất chiếu, phim, 3 dòng tổng). Backend cũ không
 * trả các trường này: coi như 0. Voucher giấy là nguồn thanh toán nên doanh thu không đổi;
 * `saleVietQr`/`saleVnPayQr` đã chỉ còn số tiền QR thực nhận.
 */
export interface PaperVoucherReportAmounts {
  /** Số tờ voucher giấy đã dùng (cột "Số lượng Voucher"). */
  paperVoucherQuantity?: number;
  /** Mệnh giá vượt giá trị đơn, không hoàn lại (cột "Tiền thừa Voucher"). */
  paperVoucherExcess?: number;
  /** Phần đơn trả bằng voucher giấy; không phải cột UI, chỉ để tính "Thực nộp". */
  paperVoucherApplied?: number;
}

/**
 * Cột "Phụ thu" của báo cáo `revenue-by-film` (suất chiếu, phim, 3 dòng tổng): phụ thu phân bổ NCC, do backend
 * tính từ snapshot lúc định giá suất chiếu. Là một phần của doanh thu, không cộng thêm. Backend cũ không trả:
 * coi như chưa xác định được phụ thu của mọi vé (không phải 0).
 */
export interface SurchargeReportAmounts {
  /** Phụ thu ban đầu (trong giá niêm yết) của các vé cơ chế mới đã phân bổ. */
  grossSurcharge?: number;
  /** Phụ thu phân bổ NCC: sau Discount (Thiết lập giảm giá, hai bên cùng chịu); Promotion (CRM, voucher khuyến mại, đổi điểm: NCC chịu) không làm giảm. */
  allocatedSurcharge?: number;
  /** Số vé thuộc cơ chế cũ (suất định giá khi chưa tách phụ thu): không tách phụ thu. */
  surchargeLegacyQuantity?: number;
  /** Số vé chưa xác định được phụ thu phân bổ (gồm `surchargePendingDiscountQuantity`). */
  surchargeUnknownQuantity?: number;
  /** Phần của số trên: khoản giảm chưa có quy tắc phân bổ. */
  surchargePendingDiscountQuantity?: number;
}

export interface RevenuesByFilmProps extends PaperVoucherReportAmounts, SurchargeReportAmounts {
  filmId: number;
  filmName: string;
  filmOrderNo: number;
  planScreens: PlanScreen[];
  actualSale: number;
  totalSale: number;
  totalContractQuantity: number;
  totalInvitationQuantity: number;
  totalQuantity: number;
  saleVietQr: number;
  saleVnPayQr: number;
  /** Tiền thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR), không gồm giấy mời/hợp đồng; backend cũ không trả. */
  saleSmartPos?: number;
}

export interface PlanScreen extends PaperVoucherReportAmounts, SurchargeReportAmounts {
  planScreenId: number;
  projectDate: string;
  projectTime: string;
  roomName: string;
  isOnline: boolean;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  /** Tiền thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR), không gồm giấy mời/hợp đồng; backend cũ không trả. */
  saleSmartPos?: number;
  saleVietQr: number;
  actualSale: number;
  prices: PriceProps[];
  crmDiscount?: TotalRevenueDiscountProps;
  internalDiscount?: TotalRevenueDiscountProps;
  discountOffline?: number;
  discountOnline?: number;
  discountPartner?: number;
  discountTotal?: number;
}

export interface PriceProps {
  price: number;
  totalQuantity: number;
}

export interface TotalRevenueProps extends PaperVoucherReportAmounts, SurchargeReportAmounts {
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  /** Tiền thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR), không gồm giấy mời/hợp đồng; backend cũ không trả. */
  saleSmartPos?: number;
  saleVietQr: number;
  actualSale: number;
  crmDiscount: TotalRevenueDiscountProps;
  internalDiscount: TotalRevenueDiscountProps;
  discountOffline?: number;
  discountOnline?: number;
  discountPartner?: number;
  discountTotal?: number;
}

export interface TotalRevenueOnlineProps extends PaperVoucherReportAmounts, SurchargeReportAmounts {
  isOnline: boolean;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  /** Tiền thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR), không gồm giấy mời/hợp đồng; backend cũ không trả. */
  saleSmartPos?: number;
  saleVietQr: number;
  actualSale: number;
  crmDiscount?: TotalRevenueDiscountProps;
  internalDiscount?: TotalRevenueDiscountProps;
  discountOffline?: number;
  discountOnline?: number;
  discountPartner?: number;
  discountTotal?: number;
}

export interface ExamineTicketByPlanProps {
  examineTicketsByFilm: ExamineTicketsByFilmProps[];
  total: ExamineTicketTotalProps;
  totalOnline: ExamineTicketTotalOnlineProps;
  totalOffline: ExamineTicketTotalOnlineProps;
}

export interface ExamineTicketsByFilmProps {
  filmId: number;
  filmName: string;
  filmOrderNo: number;
  planScreens: PlanScreenExamineTicket[];
  totalVipQuantity: number;
  totalRegularQuantity: number;
  totalContractQuantity: number;
  totalVipCIQuantity: number;
  totalRegularCIQuantity: number;
  totalContractCIQuantity: number;
  totalInvitationQuantity: number;
  totalQuantity: number;
  totalNotCIQuantity: number;
  totalCIQuantity: number;
}

export interface PlanScreenExamineTicket {
  planScreenId: number;
  projectDate: string;
  projectTime: string;
  roomName: string;
  isOnline: boolean;
  vipQuantity: number;
  regularQuantity: number;
  contractQuantity: number;
  vipCIQuantity: number;
  regularCIQuantity: number;
  contractCIQuantity: number;
  invitationQuantity: number;
  totalQuantity: number;
  totalNotCIQuantity: number;
  totalCIQuantity: number;
}

export interface ExamineTicketTotalProps {
  totalVipQuantity: number;
  totalRegularQuantity: number;
  totalContractQuantity: number;
  totalVipCIQuantity: number;
  totalRegularCIQuantity: number;
  totalContractCIQuantity: number;
  totalInvitationQuantity: number;
  totalQuantity: number;
  totalNotCIQuantity: number;
  totalCIQuantity: number;
}

export interface ExamineTicketTotalOnlineProps {
  isOnline: boolean;
  totalVipQuantity: number;
  totalRegularQuantity: number;
  totalContractQuantity: number;
  totalVipCIQuantity: number;
  totalRegularCIQuantity: number;
  totalContractCIQuantity: number;
  totalInvitationQuantity: number;
  totalQuantity: number;
  totalNotCIQuantity: number;
  totalCIQuantity: number;
}

export interface ReportVoucherUsageProps {
  voucherUsages: VoucherUsageProps[];
  totalOrders: number;
}

export interface VoucherUsageProps {
  printedOnUtcDateOnly: string;
  voucherCode: string;
  numOrders: number;
}

export interface ReportU22UsageProps {
  data: U22UsageProps[];
  totalUsage: {
    totalOrders: number;
    totalAmount: number;
  };
}

export interface U22UsageProps {
  fullName: string;
  memberCardCode: string;
  paidDate: string;
  numOrders: number;
  totalAmount: number;
}

export interface MonthlyReportPlanProps {
  data: Manufacturer[];
}

export interface Manufacturer {
  manufacturerName: string;
  films: Film[];
}

export interface Room {
  roomName: string;
  total: number;
}

export interface Film {
  filmName: string;
  rooms: Room[];
}

export interface MonthlyReportTicketProps {
  data: Manufacturer2[];
}

export interface Manufacturer2 {
  manufacturerId: number;
  manufacturerName: string;
  films: Film2[];
}

export interface Film2 {
  filmId: string;
  filmName: string;
  projects: Project[];
}

export interface Project {
  projectDate: string;
  projectTime: string;
  versions: Version[];
}

export interface Version {
  versionCode: string;
  prices: Price[];
}

export interface Price {
  isOnline: boolean;
  isInvitation: boolean;
  isContract: boolean;
  unitPriceInclTax: number;
  totalTickets: number;
  totalRevenue: number;
}

export interface Detail {
  isOnline: boolean;
  orderTotal: number;
  quantityV: number;
  quantityT: number;
  conQuantity: number;
}

export interface ProjectTime {
  projectTime: string;
  details: Detail[];
}

export interface ProjectDate {
  projectDate: string;
  projectTimes: ProjectTime[];
}

export interface RoomReport {
  roomName: string;
  projectDates: ProjectDate[];
}

export interface MonthlyReportRoomProps {
  data: RoomReport[];
}

export type YearlyReportType = "PLAN" | "REVENUE_VIET" | "REVENUE_PARTNER" | "SUMMARY";

export interface YearlyReportQuarterDetail {
  screenings?: number;
  tickets?: number;
  revenue?: number;
  /** `null`: có vé chưa xác định được doanh thu căn cứ chia. */
  partnerRevenue?: number | null;
  totalRevenue?: number;
}

export interface YearlyReportFilmDetail {
  filmName: string;
  quarters: Partial<Record<1 | 2 | 3 | 4, YearlyReportQuarterDetail>>;
  totalScreenings?: number;
  totalTicketsSold?: number;
  totalRevenue: number;
  totalPartnerRevenue?: number | null;
}

export interface YearlyReportManufacturerDetail {
  manufacturerName: string;
  films: YearlyReportFilmDetail[];
}

export interface YearlyReportDetailResponse {
  data: YearlyReportManufacturerDetail[];
}

export interface YearlyReportSummaryItem {
  manufacturerId: number;
  manufacturerName: string;
  totalFilms: number;
  totalPlans: number;
  totalTicketsSold: number;
  totalRevenue: number;
  totalSharedRevenue: number;
}

export interface RevenueSharingIssue {
  code: "UNRESOLVED_TICKETS" | "OVERLAPPING_RATES" | "MISSING_RATE" | "STALE_SHARED_REVENUE";
  /** BLOCKING: chưa có số tiền phân chia, không xuất được báo cáo quyết toán. */
  severity: "BLOCKING" | "WARNING";
  message: string;
  tickets?: number;
}

/** Số liệu phân chia doanh thu do backend tính. `null`: có vé chưa xác định được phụ thu hoặc tỷ lệ trùng ngày. */
export interface RevenueSharingAmounts {
  totalTickets: number;
  /** Vé của suất theo giá cũ: không tách phụ thu. */
  legacyTickets: number;
  /** Vé của suất theo giá cơ bản + phụ thu. */
  configTickets: number;
  totalRevenue: number;
  netRevenue: number;
  allocatedSurcharge: number | null;
  shareableRevenue: number | null;
  sharedRevenue: number | null;
  nccRevenue: number | null;
  promotionDiscount: number | null;
  nccActualRevenue: number | null;
}

export interface RevenueSharingFilmProps extends RevenueSharingAmounts {
  filmId: number;
  filmName: string;
  manufacturerId: number;
  manufacturerName: string;
  premieredDay: string | null;
  issues: RevenueSharingIssue[];
}

export interface RevenueSharingTotals extends RevenueSharingAmounts {
  /** Số phim chưa có số tiền phân chia, không nằm trong các cột phân chia của dòng tổng. */
  blockedFilms: number;
}

export interface RevenueSharingFilmWithoutRate {
  filmId: number;
  filmName: string;
  manufacturerName: string;
  totalTickets: number;
}

export interface ReportRevenueSharingByFilmResponse {
  films: RevenueSharingFilmProps[];
  totals: RevenueSharingTotals;
  canExport: boolean;
  filmsWithoutRate: RevenueSharingFilmWithoutRate[];
}

export interface RevenueSharingDetailPriceItem {
  price: number;
  totalQuantity: number;
}

export interface RevenueSharingDetailPlanScreen {
  planScreenId: number;
  projectDate: string;
  projectTime: string;
  roomName: string;
  isOnline: boolean;
  totalQuantity: number;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalSale: number;
  actualSale: number;
  prices: RevenueSharingDetailPriceItem[];
}

export interface RevenueSharingDetailSummaryItem {
  isOnline?: boolean | null;
  totalQuantity?: number | null;
  totalInvitationQuantity?: number | null;
  totalContractQuantity?: number | null;
  totalSale?: number | null;
  actualSale?: number | null;
  prices?: RevenueSharingDetailPriceItem[] | null;
}

export interface RevenueSharingPreviousMonthSummary {
  monthLabel?: string | null;
  totalTickets?: number | null;
  totalRevenue?: number | null;
}

/** Vé hủy theo ngày hủy: chỉ để thống kê, đã nằm ngoài số vé và doanh thu nên không cộng vào dòng "Cộng". */
export interface RevenueSharingCancellationItem {
  date: string;
  quantity: number;
}

export interface RevenueSharingPeriodTotals {
  totalQuantity: number;
  contractQuantity: number;
  totalSale: number;
  contractSale: number;
  sharedRevenue: number;
}

export interface RevenueSharingPeriodItem {
  periodLabel?: string | null;
  startDate?: string | null;
  endDate?: string | null;
  totalQuantity?: number | null;
  totalSale?: number | null;
  sharingRate?: number | null;
  sharedRevenue?: number | null;
  contractQuantity?: number | null;
  contractSale?: number | null;
  cancellations?: RevenueSharingCancellationItem[] | null;
}

export interface ReportRevenueSharingDetailResponse {
  filmId: number;
  filmName?: string | null;
  versionCode?: string | null;
  manufacturerId: number;
  manufacturerName?: string | null;
  premieredDate?: string | null;
  detail?: {
    planScreens?: RevenueSharingDetailPlanScreen[] | null;
    priceHeaders?: number[] | null;
    totalRevenueOnline?: RevenueSharingDetailSummaryItem | null;
    totalRevenueOffline?: RevenueSharingDetailSummaryItem | null;
    totalRevenue?: RevenueSharingDetailSummaryItem | null;
  } | null;
  previousMonthSummary?: RevenueSharingPreviousMonthSummary | null;
  revenueSharingPeriods?: RevenueSharingPeriodItem[] | null;
  revenueSharingWeeks?: RevenueSharingPeriodItem[] | null;
  /** Dòng "Cộng" do backend tính. */
  revenueSharingTotals?: RevenueSharingPeriodTotals | null;
}

export interface PaymentMethodRevenueReportItem {
  paymentMethodSystemName?: string | null;
  /** Mọi phương thức thanh toán gộp vào dòng (vd. Payments.VNPay + QrPayMent = "Vnpay"); backend cũ không trả. */
  paymentMethodSystemNames?: string[] | null;
  sourceName?: string | null;
  isOnline?: boolean | null;
  terminalId?: number | null;
  name?: string | null;
  countEticket?: number | null;
  countOrder?: number | null;
  totalPrice?: number | null;
  totalChair?: number | null;
  exportedTicketCount?: number | null;
  totalElectronicTicket?: number | null;
  totalElectronicTickets?: number | null;
}

export interface PaymentMethodRevenueReportResponse {
  data: PaymentMethodRevenueReportItem[];
}

/** Một đơn của một dòng "Danh sách vé bán" (file Excel danh sách đơn của cổng thanh toán). */
export interface PaymentMethodRevenueOrderItem {
  orderId: number;
  barCode: string | null;
  /** Giờ Việt Nam, không múi giờ (yyyy-MM-ddTHH:mm:ss). */
  createdAt: string;
  paymentMethodSystemName: string;
  customerName: string | null;
  customerPhone: string | null;
  customerEmail: string | null;
  filmName: string | null;
  roomName: string | null;
  /** Giờ chiếu như đã lưu (yyyy-MM-ddTHH:mm:ss). */
  showTime: string | null;
  seats: string | null;
  totalChair: number;
  totalPrice: number;
  transactionId: string | null;
  billNumber: string | null;
  paymentId: string | null;
  terminalName: string | null;
  invoiceNo: string | null;
  staffUserName: string | null;
}

export interface PaymentMethodRevenueOrdersResponse {
  sourceName: string;
  isOnline: boolean;
  data: PaymentMethodRevenueOrderItem[];
}

export interface DiscountOfflineUsageReportResponse {
  data: DiscountOfflineUsageReportItem[];
}

export interface DiscountOfflineUsageReportItem {
  discountId: number;
  discountName: string;
  discountType: string;
  discountRate: number;
  startDate: string;
  endDate: string;
  totalOrders: number;
  totalQuantity: number;
  totalDiscountAmount: number;
  totalPriceInclTax: number;
  orders: DiscountOfflineOrderProps[];
  promotionType: number; //1: giảm giá, 2: khuyến mãi
}

export interface DiscountOfflineOrderProps {
  orderId: number;
  orderGuid: string;
  printedOnUtc: string;
  paidDateUtc: string;
  paymentMethodSystemName: string;
  isOnline: boolean;
  customerPhone: string;
  sellerUsername: string;
  totalQuantity: number;
  discountAmount: number;
  priceInclTax: number;
  orderTotal: number;
}

/**
 * Báo cáo `revenue-by-film` dành cho chủ phim (xuất Excel khi lọc theo hãng phim): backend chiếu từ cùng dữ liệu,
 * không có trường phụ thu hay số tiền nội bộ NCC. Vé cơ chế cũ: số liệu như trước; vé cơ chế phụ thu mới: doanh thu
 * căn cứ chia (không gồm phụ thu NCC giữ lại).
 */
export interface FilmOwnerRevenueAmounts {
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  /** Cột "Tổng doanh thu" của báo cáo chủ phim. */
  totalRevenue: number;
}

export interface FilmOwnerPlanScreen extends FilmOwnerRevenueAmounts {
  planScreenId: number;
  projectDate: string;
  projectTime: string;
  roomName: string;
  isOnline: boolean;
  /** Số vé theo giá không gồm phụ thu (cột "Loại giá vé"). */
  prices: PriceProps[];
}

export interface FilmOwnerFilm extends FilmOwnerRevenueAmounts {
  filmId: number;
  filmName: string;
  filmOrderNo: number;
  planScreens: FilmOwnerPlanScreen[];
}

export interface FilmOwnerTotal extends FilmOwnerRevenueAmounts {
  totalPlanCount: number;
}

export interface FilmOwnerRevenueReportProps {
  revenuesByFilm: FilmOwnerFilm[];
  priceHeaders: number[];
  totalRevenue: FilmOwnerTotal;
  totalRevenueOnline: FilmOwnerTotal;
  totalRevenueOffline: FilmOwnerTotal;
}
