import type { PermissionAction, PermissionDefinition } from "@shared/types";

export const PERMISSION_ACTION_LABELS: Record<PermissionAction, string> = {
  access: "Truy cập",
  list: "Xem DS",
  view: "Chi tiết",
  create: "Thêm",
  update: "Sửa",
  delete: "Xóa",
  approve: "Duyệt",
  export: "Xuất",
  print: "In",
  configure: "Cấu hình"
};

export const PERMISSION_CATALOG: PermissionDefinition[] = [
  {
    key: "settings_branch",
    module: "Hệ thống",
    label: "Thiết lập hệ thống - Cài đặt chi nhánh",
    route: "/settings",
    actions: ["access", "view", "update", "configure"]
  },
  {
    key: "settings_pos",
    module: "Hệ thống",
    label: "Thiết lập hệ thống - Cấu hình máy POS",
    route: "/settings",
    actions: ["access", "view", "update", "configure"]
  },
  {
    key: "settings_endpoint",
    module: "Hệ thống",
    label: "Thiết lập hệ thống - Cấu hình Endpoint",
    route: "/settings",
    actions: ["access", "view", "update", "configure"]
  },
  {
    key: "users",
    module: "Hệ thống",
    label: "Quản lý người dùng",
    route: "/users",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "user_roles",
    module: "Hệ thống",
    label: "Phân quyền nhóm người dùng",
    route: "/user-roles",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "machine_serials",
    module: "Hệ thống",
    label: "Xem seri máy",
    route: "/machine-serials",
    actions: ["access", "list", "view"]
  },
  {
    key: "smartpos_terminals",
    module: "Hệ thống",
    label: "Quản lý SmartPOS",
    route: "/smartpos-terminals",
    actions: ["access", "list", "create", "update"]
  },
  {
    // Cùng dòng PermissionCatalog của migration backend 20261210_01 (không tự cấp cho nhóm nào).
    key: "partners",
    module: "Hệ thống",
    label: "Quản lý đại lý",
    route: "/partners",
    description:
      "Đại lý bán vé qua Partner API: thông tin chung, giao dịch, lịch sử. Duyệt = kích hoạt, tạm dừng / tiếp tục bán vé mới",
    actions: ["access", "list", "view", "create", "update", "approve"]
  },
  {
    key: "partner_credentials",
    module: "Hệ thống",
    label: "Bảo mật kết nối đại lý",
    route: "/partners/credentials",
    description:
      "API Key / Secret Key, IP Whitelist, giới hạn request, khoá kết nối. Chi tiết = xem API Key; Thêm = cấp API Key; Sửa = thay API Key, sửa IP Whitelist và giới hạn request, khoá / mở khoá kết nối; Xóa = thu hồi API Key",
    actions: ["view", "create", "update", "delete"]
  },
  {
    key: "settings_interface",
    module: "Hệ thống",
    label: "Cấu hình giao diện",
    actions: ["access"]
  },
  {
    // Cùng bốn dòng PermissionCatalog của migration backend 20261217_02 (không tự cấp cho nhóm nào).
    key: "customers",
    module: "Quản lý khách hàng",
    label: "Danh sách khách hàng",
    route: "/customers",
    description: "Hồ sơ, thẻ và lịch sử của khách hàng thành viên. Sửa = sửa hồ sơ, cấp mã thẻ",
    actions: ["access", "list", "view", "create", "update"]
  },
  {
    key: "customer_u22",
    module: "Quản lý khách hàng",
    label: "Duyệt U22",
    route: "/customers/u22-requests",
    description: "Yêu cầu U22 từ Website/App. Duyệt = duyệt hoặc từ chối",
    actions: ["access", "list", "view", "approve"]
  },
  {
    key: "customer_sync",
    module: "Quản lý khách hàng",
    label: "Đồng bộ với CRM",
    route: "/customers",
    description: "Chi tiết = xem lịch sử đồng bộ; Sửa = đồng bộ lại",
    actions: ["access", "view", "update"]
  },
  {
    key: "customer_lock",
    module: "Quản lý khách hàng",
    label: "Khóa tài khoản khách hàng",
    route: "/customers",
    description:
      "Sửa = khóa và mở khóa tài khoản. Cần cả quyền “Chi tiết” của Danh sách khách hàng",
    actions: ["access", "update"]
  },
  {
    // Hai dòng PermissionCatalog của migration backend 20261222_02 (độc lập nhau, không tự cấp cho nhóm nào).
    key: "customer_delete",
    module: "Quản lý khách hàng",
    label: "Xóa khách hàng",
    route: "/customers",
    description:
      "Xóa = xóa mềm khách hàng (giữ mã thẻ, lịch sử; giải phóng email, SĐT để đăng ký lại), vướng mắc hiện thành cảnh báo. Xem DS = danh sách Khách hàng đã xóa có cảnh báo. Sửa = khôi phục khi không trùng SĐT, email, CCCD, mã thẻ",
    actions: ["access", "list", "delete", "update"]
  },
  {
    key: "customer_password",
    module: "Quản lý khách hàng",
    label: "Đặt lại mật khẩu khách hàng",
    route: "/customers",
    description:
      "Sửa = đặt mật khẩu mới cho khách, đăng xuất mọi phiên cũ. Cần cả quyền “Chi tiết” của Danh sách khách hàng",
    actions: ["access", "update"]
  },
  {
    key: "films",
    module: "Quản lý danh sách",
    label: "Danh sách phim",
    route: "/films",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "manufacturers",
    module: "Quản lý danh sách",
    label: "Danh sách hãng phim",
    route: "/manufacturers",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "films_categories",
    module: "Quản lý danh sách",
    label: "Danh sách thể loại phim",
    route: "/films-categories",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "festivals",
    module: "Quản lý danh sách",
    label: "Quản lý Liên hoan phim",
    route: "/festivals",
    description:
      "Liên hoan phim trên trang /festivals của website. Duyệt = công khai/ẩn; Cấu hình = thêm, bỏ, ẩn, sắp xếp phim",
    actions: ["access", "list", "view", "create", "update", "delete", "approve", "configure"]
  },
  {
    key: "news",
    module: "Quản lý danh sách",
    label: "Danh sách bài viết",
    route: "/news",
    description:
      "Bài viết của website (Tin tức, Khuyến mãi, Giới thiệu, Chính sách…). Duyệt = công khai/ẩn; chưa hỗ trợ xóa",
    actions: ["access", "list", "view", "create", "update", "approve"]
  },
  {
    key: "invoices",
    module: "Quản lý danh sách",
    label: "Hóa đơn điện tử",
    route: "/invoices",
    actions: ["access", "list", "view", "create", "update", "print", "export"]
  },
  {
    key: "revenue_sharing",
    module: "Quản lý danh sách",
    label: "Quản lý phân chia doanh thu",
    route: "/revenue-sharing",
    actions: ["access", "list", "view", "create", "update", "delete", "export"]
  },
  {
    key: "seat_types",
    module: "Quản lý danh sách",
    label: "Loại ghế, vị trí",
    route: "/seat-types",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "seat_icon_configs",
    module: "Quản lý danh sách",
    label: "Cấu hình icon ghế",
    route: "/seat-icon-configs",
    description: "Ảnh thay cho ô ghế đã bán trên sơ đồ bán vé theo toàn rạp, phòng chiếu hoặc phim",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "screening_rooms",
    module: "Quản lý danh sách",
    label: "Phòng chiếu",
    route: "/screening-rooms",
    actions: ["access", "list", "view", "create", "update", "delete", "configure"]
  },
  {
    key: "holidays",
    module: "Quản lý danh sách",
    label: "Danh sách ngày",
    route: "/holidays",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "showtime_slots",
    module: "Quản lý danh sách",
    label: "Khung giờ chiếu",
    route: "/showtime-slots",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "cancellation_reasons",
    module: "Quản lý danh sách",
    label: "Lý do hủy vé",
    route: "/cancellation-reasons",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "ticket_prices",
    module: "Quản lý danh sách",
    label: "Giá vé",
    route: "/ticket-prices",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "vouchers",
    module: "Quản lý danh sách",
    label: "Chương trình khuyến mãi",
    route: "/vouchers",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "paper_vouchers",
    module: "Quản lý danh sách",
    label: "Voucher giấy",
    route: "/paper-vouchers",
    description: "Quản lý lô voucher giấy, độc lập với quyền chương trình khuyến mãi",
    actions: ["access", "list", "view", "create", "update", "delete"]
  },
  {
    key: "plan_cinema",
    module: "Kế hoạch chiếu phim",
    label: "Lập kế hoạch chiếu phim",
    route: "/plan-cinema",
    actions: ["access", "list", "view", "create", "update", "delete", "approve"]
  },
  {
    key: "showtime_schedule",
    module: "Kế hoạch chiếu phim",
    label: "Xem lịch chiếu phim",
    route: "/showtime-schedule",
    actions: ["access", "list", "view"]
  },
  {
    key: "plan_screening",
    module: "Kế hoạch chiếu phim",
    label: "Lập lịch suất chiếu",
    route: "/plan-screening/:id",
    actions: ["access", "view", "create", "update", "delete", "configure"]
  },
  {
    key: "online_seat_booking",
    module: "Kế hoạch chiếu phim",
    label: "Thiết lập bán online theo ghế",
    route: "/online-seat-booking/create",
    actions: ["access", "view", "update", "configure"]
  },
  {
    key: "online_showtime_booking",
    module: "Kế hoạch chiếu phim",
    label: "Thiết lập bán online theo ca chiếu",
    route: "/online-showtime-booking",
    actions: ["access", "list", "view", "update", "configure"]
  },
  {
    key: "discount_settings",
    module: "Kế hoạch chiếu phim",
    label: "Thiết lập giảm giá",
    route: "/discount-settings",
    actions: ["access", "list", "view", "create", "update", "delete", "configure"]
  },
  {
    key: "showtimes",
    module: "Bán vé",
    label: "Bán vé khách lẻ",
    route: "/showtimes",
    actions: ["access", "list", "view", "create", "update", "print"]
  },
  {
    key: "print_online_tickets",
    module: "Bán vé",
    label: "Danh sách in vé",
    route: "/print-online-tickets",
    actions: ["access", "list", "view", "print"]
  },
  {
    key: "find_online_tickets",
    module: "Bán vé",
    label: "Tìm vé online",
    route: "/find-online-tickets",
    actions: ["access", "list", "view"]
  },
  {
    key: "cancellation_tickets",
    module: "Bán vé",
    label: "Quản lý vé hủy",
    route: "/cancellation-tickets",
    actions: ["access", "list", "view", "update", "delete"]
  },
  {
    key: "refunds",
    module: "Bán vé",
    label: "Hoàn tiền",
    route: "/refunds",
    actions: ["access", "list", "view", "update", "approve"]
  },
  {
    key: "invitation_tickets",
    module: "Bán vé",
    label: "Quản lý giấy mời",
    route: "/invitation-tickets",
    actions: ["access", "list", "view", "create", "update", "delete", "print"]
  },
  {
    key: "contract_ticket_sales",
    module: "Bán vé",
    label: "Bán vé hợp đồng",
    route: "/contract-ticket-sales",
    actions: ["access", "list", "view", "create", "update", "delete", "print"]
  },
  {
    key: "ticket_sales_revenue",
    module: "Bán vé",
    label: "Thống kê doanh thu bán vé",
    route: "/ticket-sales-revenue",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "access_history",
    module: "Tra cứu",
    label: "Lịch sử hoạt động",
    route: "/access-history",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "order_history",
    module: "Tra cứu",
    label: "Lịch sử bán vé",
    route: "/order-history",
    actions: ["access", "list", "view", "export", "print"]
  },
  {
    key: "sold_tickets",
    module: "Tra cứu",
    label: "Danh sách vé bán",
    route: "/sold-tickets",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "staff_revenue_report",
    module: "Thống kê, báo cáo",
    label: "Báo cáo vé bán, doanh thu theo nhân viên",
    route: "/staff-revenue-report",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "discount_offline_usage",
    module: "Thống kê, báo cáo",
    label: "Báo cáo doanh thu các chương trình khuyến mãi, giảm giá",
    route: "/discount-offline-usage",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "film_ticket_detail_report",
    module: "Thống kê, báo cáo",
    label: "Báo cáo chi tiết bán vé theo phim",
    route: "/film-ticket-detail-report",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "monthly_report",
    module: "Thống kê, báo cáo",
    label: "Báo cáo tháng",
    route: "/monthly-report",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "quarterly_report",
    module: "Thống kê, báo cáo",
    label: "Báo cáo quý",
    route: "/quarterly-report",
    actions: ["access", "list", "view", "export"]
  },
  {
    key: "yearly_report",
    module: "Thống kê, báo cáo",
    label: "Báo cáo năm",
    route: "/yearly-report",
    actions: ["access", "list", "view", "export"]
  },
  // Ứng dụng di động NCC Check-in: cùng hai dòng PermissionCatalog của migration backend 20261221_01 (không tự
  // cấp cho nhóm nào). Không có route: quyền của app di động, không sinh menu và không qua PermissionGuard của POS.
  {
    key: "checkin_app_schedule",
    module: "Ứng dụng Check-in",
    label: "Lịch chiếu",
    description:
      "Tab Lịch chiếu của ứng dụng NCC Check-in, kèm nhận và xem thông báo khi thêm hoặc xóa suất chiếu",
    actions: ["access"]
  },
  {
    key: "checkin_app_checkin",
    module: "Ứng dụng Check-in",
    label: "Check-in",
    description: "Tab Check-in (soát vé) của ứng dụng NCC Check-in",
    actions: ["access"]
  }
];

/** Quyền của ứng dụng di động NCC Check-in (không phải màn hình POS). */
export const CHECKIN_APP_PERMISSION_KEYS = ["checkin_app_schedule", "checkin_app_checkin"] as const;

export const DEFAULT_PERMISSION_ACTIONS: PermissionAction[] = [
  "access",
  "list",
  "view",
  "create",
  "update",
  "delete"
];
