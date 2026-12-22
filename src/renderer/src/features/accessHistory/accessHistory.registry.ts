import { OrderStatus, PaymentStatus, RefundStatus } from "@shared/types";
import type {
  AuditAction,
  AuditActionDefinition,
  AuditDetailContext,
  AuditFieldDefinition,
  AuditModelDefinition,
  AuditValueKind,
  KnownAuditAction
} from "./accessHistory.types";

const ALL_CONTEXTS: AuditDetailContext[] = ["summary", "create", "update", "delete"];
const DETAIL_CONTEXTS: AuditDetailContext[] = ["create", "update", "delete"];

const ORDER_STATUS_LABELS: Record<string, string> = {
  [OrderStatus.PENDING]: "Đang chờ",
  [OrderStatus.PROCESSING]: "Đang xử lý",
  [OrderStatus.COMPLETED]: "Hoàn thành",
  [OrderStatus.CANCELLED]: "Hủy bỏ",
  [OrderStatus.FAIL]: "Thất bại"
};

const PAYMENT_STATUS_LABELS: Record<string, string> = {
  [PaymentStatus.PENDING]: "Đang chờ",
  [PaymentStatus.AUTHORIZED]: "Được ủy quyền",
  [PaymentStatus.PAID]: "Đã thanh toán",
  [PaymentStatus.PARTIALLY_REFUNDED]: "Hoàn tiền một phần",
  [PaymentStatus.REFUNDED]: "Đã hoàn tiền",
  [PaymentStatus.VOIDED]: "Đã hủy",
  [PaymentStatus.FAIL]: "Thất bại"
};

const REFUND_STATUS_LABELS: Record<string, string> = {
  [RefundStatus.PENDING]: "Chờ xử lý",
  [RefundStatus.ONLINE]: "Hoàn online",
  [RefundStatus.CASH]: "Hoàn tiền mặt"
};

const PLAN_CINEMA_STATUS_LABELS: Record<string, string> = {
  0: "Đang cập nhật",
  1: "Chờ duyệt",
  2: "Cần cập nhật",
  3: "Đã duyệt",
  4: "Đã lưu trữ"
};

/** "Giá vé áp dụng" của ngày lễ (`applyHolidayPrice`, V3.2). */
const HOLIDAY_PRICE_MODE_LABELS = { true: "Giá ngày lễ", false: "Theo giá ngày trong tuần" };

/** Nguồn giá / chế độ giá của suất chiếu (cùng nhãn với màn rà soát giá vé). */
const PRICE_SOURCE_LABELS: Record<string, string> = {
  LIST: "Giá bảng",
  MANUAL: "Giá nhập tay",
  UNIFORM: "Đồng giá",
  LEGACY_UNSPECIFIED: "Không rõ nguồn"
};

/** `DateTypeId` của nhóm giá: 1 ngày thường, 2 cuối tuần/ngày lễ (BE `PRICING_DATE_TYPE_HOLIDAY`). */
const PRICING_DATE_TYPE_LABELS: Record<string, string> = {
  1: "Ngày thường",
  2: "Cuối tuần, ngày lễ"
};

/** Trạng thái đại lý (BE `PartnerStatus`), cùng nhãn với màn Quản lý đại lý. */
const PARTNER_STATUS_LABELS: Record<string, string> = {
  PENDING_INTEGRATION: "Chờ tích hợp",
  ACTIVE: "Hoạt động",
  SUSPENDED: "Tạm dừng bán vé mới"
};

/** Trường đã biết nhưng không hiển thị (kỹ thuật hoặc trùng thông tin): không bị báo "chưa hỗ trợ". */
const HIDDEN: Partial<AuditFieldDefinition> = { visibleIn: [] };

const field = (
  label: string,
  kind: AuditValueKind = "text",
  summaryPriority = 50,
  options: Partial<AuditFieldDefinition> = {}
): AuditFieldDefinition => ({
  label,
  kind,
  summaryPriority,
  visibleIn: ALL_CONTEXTS,
  ...options
});

const COMMON_FIELDS: Record<string, AuditFieldDefinition> = {
  code: field("Mã", "text", 10),
  name: field("Tên", "text", 10),
  title: field("Tiêu đề", "text", 10),
  description: field("Mô tả", "text", 60, { aliases: ["desciption"] }),
  note: field("Ghi chú", "text", 60),
  comment: field("Ghi chú", "text", 60),
  adminComment: field("Ghi chú quản trị", "text", 65),
  status: field("Trạng thái", "status", 20),
  published: field("Trạng thái hiển thị", "boolean", 30, {
    booleanLabels: { true: "Đang hiển thị", false: "Đang ẩn" }
  }),
  deleted: field("Trạng thái xóa", "boolean", 80, {
    aliases: ["isDeleted"],
    booleanLabels: { true: "Đã xóa", false: "Đang hoạt động" }
  }),
  active: field("Trạng thái tài khoản", "boolean", 25, {
    aliases: ["isActive"],
    booleanLabels: { true: "Đang hoạt động", false: "Đang khóa" }
  }),
  hidden: field("Trạng thái hiển thị", "boolean", 35, {
    aliases: ["isHidden"],
    booleanLabels: { true: "Đang ẩn", false: "Đang hiển thị" }
  }),
  username: field("Tên đăng nhập", "text", 10),
  fullName: field("Họ và tên", "text", 10, { aliases: ["fullname"] }),
  firstName: field("Tên", "text", 15),
  lastName: field("Họ", "text", 15),
  customerFirstName: field("Họ", "text", 15),
  customerLastName: field("Tên", "text", 15),
  email: field("Email", "text", 30),
  phone: field("Số điện thoại", "text", 30),
  mobile: field("Số điện thoại", "text", 30),
  phoneNumber: field("Số điện thoại", "text", 30),
  address: field("Địa chỉ", "text", 40),
  startDate: field("Ngày bắt đầu", "date", 20),
  endDate: field("Ngày kết thúc", "date", 21),
  fromDate: field("Từ ngày", "date", 20),
  toDate: field("Đến ngày", "date", 21),
  dateOfIssue: field("Ngày ban hành", "date", 25),
  price: field("Giá", "money", 30),
  amount: field("Số tiền", "money", 30),
  total: field("Tổng tiền", "money", 30),
  quantity: field("Số lượng", "number", 30),
  percent: field("Tỷ lệ", "number", 40),
  orderNo: field("Thứ tự hiển thị", "number", 70),
  imageUrl: field("Ảnh", "text", 45),
  pictureUrl: field("Ảnh", "text", 45),
  posterUrl: field("Ảnh poster", "text", 45),
  trailerUrl: field("Trailer", "text", 46),
  videoUrl: field("Video", "text", 46)
};

const relationField = (
  label: string,
  relation: AuditFieldDefinition["relation"],
  summaryPriority: number
) => field(label, "relation", summaryPriority, { relation });

const USER_ACCOUNT_MODEL_DEFINITION: AuditModelDefinition = {
  label: "Tài khoản người dùng",
  sentenceLabel: "tài khoản người dùng",
  entityNamePaths: ["fullName", "fullname", "username"],
  allowCommonFields: false,
  fields: {
    username: field("Tên đăng nhập", "text", 1),
    fullName: field("Họ và tên", "text", 2, { aliases: ["fullname"] }),
    customerFirstName: field("Họ", "text", 10),
    customerLastName: field("Tên", "text", 10),
    email: field("Email", "text", 20),
    mobile: field("Số điện thoại", "text", 21),
    phone: field("Số điện thoại", "text", 21),
    roleIds: field("Vai trò", "text", 25),
    isStaff: field("Loại tài khoản", "boolean", 15, {
      booleanLabels: { true: "Nhân viên", false: "Khách hàng" }
    }),
    active: COMMON_FIELDS.active,
    hidden: COMMON_FIELDS.hidden,
    deleted: COMMON_FIELDS.deleted
  }
};

const PLAN_CINEMA_MODEL_DEFINITION: AuditModelDefinition = {
  label: "Kế hoạch chiếu phim",
  sentenceLabel: "kế hoạch chiếu phim",
  entityNamePaths: ["name", "title"],
  fields: {
    name: field("Tên kế hoạch", "text", 1),
    description: field("Mô tả", "text", 25, { aliases: ["desciption"] }),
    customerId: relationField("Khách hàng", "customer", 20),
    dateOfIssue: field("Ngày ban hành", "date", 15),
    startDate: field("Ngày bắt đầu", "date", 2),
    endDate: field("Ngày kết thúc", "date", 3),
    status: field("Trạng thái kế hoạch", "status", 4, {
      valueLabels: PLAN_CINEMA_STATUS_LABELS
    }),
    deleted: COMMON_FIELDS.deleted
  }
};

const MODEL_REGISTRY_VALUE: Record<string, AuditModelDefinition> = {
  Order: {
    label: "Đơn hàng",
    sentenceLabel: "đơn hàng",
    entityNamePaths: ["barCode", "orderGuid", "code"],
    fields: {
      barCode: field("Mã vé", "text", 1),
      orderGuid: field("Mã đơn hàng", "text", 2),
      customerId: relationField("Khách hàng", "customer", 10),
      customerFirstName: field("Họ khách hàng", "text", 11),
      customerLastName: field("Tên khách hàng", "text", 12),
      customerEmail: field("Email khách hàng", "text", 30),
      customerPhone: field("Số điện thoại khách hàng", "text", 20),
      planScreeningId: relationField("Lịch chiếu", "planScreening", 15),
      orderStatusId: field("Trạng thái đơn hàng", "status", 3, {
        valueLabels: ORDER_STATUS_LABELS
      }),
      paymentStatusId: field("Trạng thái thanh toán", "status", 4, {
        valueLabels: PAYMENT_STATUS_LABELS
      }),
      refundStatusId: field("Trạng thái hoàn tiền", "status", 5, {
        valueLabels: REFUND_STATUS_LABELS
      }),
      orderTotal: field("Tổng tiền", "money", 6),
      refundedAmount: field("Số tiền đã hoàn", "money", 7),
      paymentMethodSystemName: field("Phương thức thanh toán", "text", 8),
      paidDateUtc: field("Thời gian thanh toán", "datetime", 20),
      printedOnUtc: field("Thời gian in vé", "datetime", 25),
      isOnline: field("Kênh bán vé", "boolean", 12, {
        booleanLabels: { true: "Bán online", false: "Bán tại quầy" }
      }),
      isInvitation: field("Loại vé mời", "boolean", 45, {
        booleanLabels: { true: "Là vé mời", false: "Không phải vé mời" }
      }),
      isContract: field("Loại vé hợp đồng", "boolean", 46, {
        booleanLabels: { true: "Là vé hợp đồng", false: "Không phải vé hợp đồng" }
      }),
      isTicketUsed: field("Trạng thái sử dụng vé", "boolean", 15, {
        booleanLabels: { true: "Đã sử dụng", false: "Chưa sử dụng" }
      }),
      voucherCode: field("Mã ưu đãi", "text", 35),
      deleted: COMMON_FIELDS.deleted
    }
  },
  Film: {
    label: "Phim",
    sentenceLabel: "phim",
    entityNamePaths: ["filmName", "filmNameEn", "name"],
    fields: {
      filmName: field("Tên phim", "text", 1),
      filmNameEn: field("Tên phim tiếng Anh", "text", 10),
      versionCode: field("Phiên bản", "text", 12),
      premieredDay: field("Ngày khởi chiếu", "date", 3),
      duration: field("Thời lượng phim (phút)", "number", 15),
      director: field("Đạo diễn", "text", 16),
      actors: field("Diễn viên", "text", 30),
      introduction: field("Giới thiệu", "text", 50),
      manufacturerId: relationField("Hãng phim", "manufacturer", 5),
      countryId: field("Quốc gia", "relation", 25),
      statusCode: field("Trạng thái phim", "status", 4, {
        valueLabels: { SHOWING: "Đang chiếu", FESTIVAL: "Liên hoan phim" }
      }),
      languageCode: field("Ngôn ngữ", "text", 20),
      ageAbove: field("Độ tuổi tối thiểu", "number", 18),
      // Cộng vào giá vé của suất chiếu áp dụng bảng giá cũ (LEGACY); suất CONFIG không dùng.
      proposedPrice: field("Giá cộng thêm", "money", 19),
      sellOnline: field("Bán vé online", "boolean", 6, {
        booleanLabels: { true: "Đang bật", false: "Đang tắt" }
      }),
      published: COMMON_FIELDS.published,
      deleted: COMMON_FIELDS.deleted,
      isHot: field("Phim nổi bật", "boolean", 35, {
        booleanLabels: { true: "Đang nổi bật", false: "Không nổi bật" }
      })
    }
  },
  Category: {
    label: "Phân loại phim",
    sentenceLabel: "phân loại phim",
    entityNamePaths: ["name", "title"],
    fields: {
      name: field("Tên phân loại", "text", 1),
      description: field("Mô tả", "text", 10),
      published: COMMON_FIELDS.published,
      deleted: COMMON_FIELDS.deleted
    }
  },
  Manufacturer: {
    label: "Hãng phim",
    sentenceLabel: "hãng phim",
    entityNamePaths: ["name", "fullName"],
    fields: {
      name: field("Tên hãng phim", "text", 1),
      fullName: field("Tên đầy đủ", "text", 2, { aliases: ["fullname"] }),
      description: field("Mô tả", "text", 30),
      address: field("Địa chỉ", "text", 20),
      accountBank: field("Số tài khoản", "text", 35, { aliases: ["acountBank"] }),
      bankName: field("Ngân hàng", "text", 36),
      addressBank: field("Chi nhánh ngân hàng", "text", 37),
      phoneNumber: field("Số điện thoại", "text", 10),
      fax: field("Fax", "text", 40),
      url: field("Website", "text", 45),
      published: COMMON_FIELDS.published,
      hidden: COMMON_FIELDS.hidden,
      deleted: COMMON_FIELDS.deleted
    }
  },
  PlanCinema: PLAN_CINEMA_MODEL_DEFINITION,
  PlanCinemaFlying: PLAN_CINEMA_MODEL_DEFINITION,
  PlanScreenings: {
    label: "Lịch chiếu phim",
    sentenceLabel: "lịch chiếu phim",
    entityNamePaths: ["filmName", "filmInfo.filmName", "name"],
    fields: {
      filmId: relationField("Phim", "film", 1),
      projectDate: field("Ngày chiếu", "date", 2),
      projectTime: field("Giờ chiếu", "time", 3),
      roomId: relationField("Phòng chiếu", "room", 4),
      daypartId: relationField("Khung giờ", "dayPart", 5),
      planCinemaId: relationField("Kế hoạch chiếu", "planCinema", 20),
      priceOfPosition1: field("Giá vé vị trí 1", "ticketPrice", 10, {
        omitWhenEmpty: true
      }),
      priceOfPosition2: field("Giá vé vị trí 2", "ticketPrice", 11, {
        omitWhenEmpty: true
      }),
      priceOfPosition3: field("Giá vé vị trí 3", "ticketPrice", 12, {
        omitWhenEmpty: true
      }),
      priceOfPosition4: field("Giá vé vị trí 4", "ticketPrice", 13, {
        omitWhenEmpty: true
      }),
      isOnlineSelling: field("Bán vé online", "boolean", 6, {
        booleanLabels: { true: "Đang bật", false: "Đang tắt" }
      }),
      isSelling: field("Trạng thái bán vé", "boolean", 7, {
        booleanLabels: { true: "Đang bán", false: "Chưa bán" }
      }),
      noOnlineChairF1: field("Ghế không bán online tầng 1", "text", 40, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true
      }),
      noOnlineChairF2: field("Ghế không bán online tầng 2", "text", 41, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true
      }),
      noOnlineChairF3: field("Ghế không bán online tầng 3", "text", 42, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true
      }),
      deleted: field("Trạng thái xóa", "boolean", 80, {
        visibleIn: ["update", "delete"],
        booleanLabels: { true: "Đã xóa", false: "Đang hoạt động" }
      })
    }
  },
  DayPart: {
    label: "Khung giờ chiếu",
    sentenceLabel: "khung giờ chiếu",
    entityNamePaths: ["name", "title"],
    fields: {
      name: field("Tên khung giờ", "text", 1),
      fromTime: field("Giờ bắt đầu", "time", 2),
      toTime: field("Giờ kết thúc", "time", 3),
      dateTypeId: field("Loại ngày", "status", 10, {
        valueLabels: { 1: "Ngày thường", 2: "Ngày lễ" }
      }),
      deleted: COMMON_FIELDS.deleted
    }
  },
  Room: {
    label: "Phòng chiếu",
    sentenceLabel: "phòng chiếu",
    entityNamePaths: ["name", "roomName"],
    fields: {
      name: field("Tên phòng", "text", 1),
      roomName: field("Tên phòng", "text", 1),
      numberOfFloor: field("Số tầng", "number", 5),
      floor: field("Tầng", "text", 6),
      wideSizeF1: field("Chiều rộng tầng 1", "number", 30),
      deepSizeF1: field("Chiều sâu tầng 1", "number", 31),
      wideSizeF2: field("Chiều rộng tầng 2", "number", 32),
      deepSizeF2: field("Chiều sâu tầng 2", "number", 33),
      wideSizeF3: field("Chiều rộng tầng 3", "number", 34),
      deepSizeF3: field("Chiều sâu tầng 3", "number", 35),
      noBreak: field("Cho phép ghế gián đoạn", "boolean", 20, {
        booleanLabels: { true: "Không cho phép", false: "Cho phép" }
      }),
      hidden: COMMON_FIELDS.hidden,
      deleted: COMMON_FIELDS.deleted
    }
  },
  Position: {
    label: "Hạng ghế",
    sentenceLabel: "hạng ghế",
    entityNamePaths: ["name", "positionCode", "code"],
    fields: {
      positionCode: field("Mã hạng ghế", "text", 1),
      name: field("Tên hạng ghế", "text", 2),
      isDefault: field("Hạng ghế mặc định", "boolean", 5, {
        booleanLabels: { true: "Là hạng mặc định", false: "Không phải hạng mặc định" }
      }),
      isSeat: field("Loại vị trí", "boolean", 6, {
        booleanLabels: { true: "Là ghế", false: "Không phải ghế" }
      }),
      color: field("Màu hiển thị", "text", 10),
      deleted: COMMON_FIELDS.deleted
    }
  },
  PaperVoucherBatch: {
    label: "Voucher giấy",
    sentenceLabel: "lô voucher giấy",
    entityNamePaths: ["batchCode", "name"],
    allowCommonFields: false,
    fields: {
      batchCode: field("Mã lô", "text", 1),
      name: field("Tên lô", "text", 2),
      faceValue: field("Mệnh giá", "money", 3),
      totalQuantity: field("Số lượng phát hành", "number", 4),
      validFrom: field("Ngày bắt đầu hiệu lực", "date", 5),
      expiresAt: field("Hạn sử dụng", "date", 6),
      isLocked: field("Trạng thái khóa", "boolean", 7, {
        booleanLabels: { true: "Đã khóa", false: "Đang mở" }
      }),
      note: field("Ghi chú", "text", 30, { omitWhenEmpty: true }),
      images: field("Ảnh voucher", "text", 40, { omitWhenEmpty: true }),
      deleted: COMMON_FIELDS.deleted
    }
  },
  CancelReason: {
    label: "Lý do hủy vé",
    sentenceLabel: "lý do hủy vé",
    entityNamePaths: ["name", "reason", "title", "description"],
    fields: {
      name: field("Lý do hủy", "text", 1),
      reason: field("Lý do hủy", "text", 1),
      title: field("Lý do hủy", "text", 1),
      description: field("Nội dung lý do", "text", 2),
      deleted: COMMON_FIELDS.deleted
    }
  },
  // Cấu hình giá vé U22 (một dòng, BE ghi StaffAuditLog khi PUT /api/pos/u22-price-config).
  U22PriceConfig: {
    label: "Giá vé U22",
    sentenceLabel: "giá vé U22",
    entityNamePaths: [],
    fixedEntityLabel: "Giá vé U22",
    allowCommonFields: false,
    fields: {
      priceMon: field("Giá Thứ 2", "money", 1),
      priceTue: field("Giá Thứ 3", "money", 2),
      priceWed: field("Giá Thứ 4", "money", 3),
      priceThu: field("Giá Thứ 5", "money", 4),
      priceFri: field("Giá Thứ 6", "money", 5),
      priceSat: field("Giá Thứ 7", "money", 6),
      priceSun: field("Giá Chủ nhật", "money", 7)
    }
  },
  // Danh sách giá vé → tab "Cấu hình phụ thu vé": BE ghi StaffAuditLog model `TicketSurchargeConfig` (EntityId = 1)
  // mỗi lần lưu có thay đổi (PUT /api/pos/ticket-surcharge/config), đủ giá trị trước → sau. Nguồn cấu hình phụ thu duy
  // nhất.
  TicketSurchargeConfig: {
    label: "Phụ thu giá vé",
    sentenceLabel: "cấu hình phụ thu giá vé",
    entityNamePaths: [],
    fixedEntityLabel: "Cấu hình phụ thu vé (Danh sách giá vé)",
    allowCommonFields: false,
    summaryVisibleCount: 8,
    fields: {
      isEnabled: field("Tự động cộng phụ thu", "boolean", 1, {
        booleanLabels: { true: "Bật", false: "Tắt" }
      }),
      normalSeatSurcharge: field("Phụ thu ghế thường", "money", 2),
      vipSeatSurcharge: field("Phụ thu ghế VIP", "money", 3),
      coupleSeatSurcharge: field("Phụ thu ghế đôi (cặp)", "money", 4),
      normal3DSurcharge: field("Phụ thu 3D ngày thường", "money", 5),
      holiday3DSurcharge: field("Phụ thu 3D cuối tuần/ngày lễ", "money", 6),
      longFilmMinDuration: field("Phim dài từ (phút)", "number", 7),
      longFilmSurcharge: field("Phụ thu phim dài", "money", 8)
    }
  },
  // Danh sách ngày: BE ghi StaffAuditLog khi đánh dấu / đổi tên / bỏ đánh dấu ngày lễ, đổi "Giá vé áp dụng" của
  // ngày lễ, bật/tắt "Không áp ưu đãi" (EntityId = ngày, UPDATE) và khi "Khởi tạo năm" (EntityId = năm, CREATE).
  // Ngày lễ hoặc ngày không áp ưu đãi quyết định ưu đãi U22 có được áp hay không.
  DateInYear: {
    label: "Danh sách ngày",
    sentenceLabel: "danh sách ngày",
    entityNamePaths: [],
    allowCommonFields: false,
    fields: {
      isHoliday: field("Ngày lễ", "boolean", 1),
      holidayName: field("Tên ngày lễ", "text", 2),
      applyHolidayPrice: field("Giá vé áp dụng", "boolean", 3, {
        booleanLabels: HOLIDAY_PRICE_MODE_LABELS
      }),
      isPromotionExcluded: field("Không áp ưu đãi", "boolean", 4),
      year: field("Năm", "number", 5),
      createdDays: field("Số ngày tạo", "number", 6),
      weekendDayCount: field("Số ngày cuối tuần", "number", 7),
      holidayCount: field("Số ngày lễ", "number", 8),
      promotionExcludedCount: field("Số ngày không áp ưu đãi", "number", 9),
      weekendDays: field("Thứ xếp cuối tuần (0 = Chủ nhật)", "json", 10),
      holidays: field("Ngày lễ đã đánh dấu", "json", 11),
      promotionExcludedDates: field("Ngày không áp ưu đãi đã đánh dấu", "json", 12),
      weekdayPriceHolidays: field("Ngày lễ theo giá ngày trong tuần", "json", 13)
    }
  },
  // Nguồn giá của suất chiếu: BE ghi StaffAuditLog model `PlanScreeningPricing` (EntityId = Id suất) khi tạo/sửa
  // suất có ảnh hưởng giá. Field lạ vẫn hiện theo cơ chế chung.
  // Dữ liệu (BE `buildAuditEntry`): nguồn giá, loại ngày, khung giờ, giá bảng và giá đã lưu của suất. Trường thuần kỹ
  // thuật (phiên bản giá, dữ liệu FE gửi lên, Id loại ngày gốc…) được khai báo nhưng ẩn (`HIDDEN`): không hiện, không
  // bị đếm "chưa hỗ trợ"; vẫn xem được ở "Dữ liệu kỹ thuật".
  PlanScreeningPricing: {
    label: "Giá vé suất chiếu",
    sentenceLabel: "giá vé suất chiếu",
    entityNamePaths: [],
    allowCommonFields: false,
    summaryIdentityLabel: "Suất chiếu",
    fields: {
      priceSource: field("Nguồn giá", "status", 1, { valueLabels: PRICE_SOURCE_LABELS }),
      effectiveDateTypeId: field("Nhóm giá áp dụng", "status", 2, {
        valueLabels: PRICING_DATE_TYPE_LABELS
      }),
      daypartId: relationField("Khung giờ", "dayPart", 3),
      priceOfPosition1: field("Giá vé vị trí 1", "ticketPrice", 4, { omitWhenEmpty: true }),
      priceOfPosition2: field("Giá vé vị trí 2", "ticketPrice", 5, { omitWhenEmpty: true }),
      priceOfPosition3: field("Giá vé vị trí 3", "ticketPrice", 6, { omitWhenEmpty: true }),
      priceOfPosition4: field("Giá vé vị trí 4", "ticketPrice", 7, { omitWhenEmpty: true }),
      isHoliday: field("Ngày lễ", "boolean", 8),
      applyHolidayPrice: field("Giá vé ngày lễ", "boolean", 9, {
        booleanLabels: HOLIDAY_PRICE_MODE_LABELS,
        omitWhenEmpty: true
      }),
      pricingReason: field("Cách chọn nhóm giá", "status", 10, {
        visibleIn: DETAIL_CONTEXTS,
        valueLabels: { BASE: "Theo ngày trong tuần", HOLIDAY: "Ngày lễ áp giá ngày lễ" }
      }),
      matchesList: field("So với giá bảng", "boolean", 11, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true,
        booleanLabels: { true: "Khớp giá bảng", false: "Khác giá bảng" }
      }),
      u22Enabled: field("Áp dụng ưu đãi U22", "boolean", 12, {
        omitWhenEmpty: true,
        booleanLabels: { true: "Có áp dụng", false: "Không áp dụng" }
      }),
      reason: field("Lý do", "text", 13, { omitWhenEmpty: true }),
      dateValue: field("Ngày chiếu", "date", 14, { visibleIn: DETAIL_CONTEXTS }),
      time: field("Giờ chiếu", "text", 15, { visibleIn: DETAIL_CONTEXTS }),
      // Cấu hình phụ thu vé (tab Danh sách giá vé): giá bảng = giá vé cơ bản + phụ thu (CONFIG) hoặc cơ chế cũ
      // Pricing + giá cộng thêm của phim (LEGACY, công tắc tắt).
      surchargeMode: field("Cách tính phụ thu", "status", 16, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true,
        valueLabels: {
          CONFIG: "Theo cấu hình phụ thu vé",
          LEGACY: "Cơ chế cũ (giá cộng thêm của phim)"
        }
      }),
      filmSurcharge: field("Phụ thu phim dài trong giá", "money", 17, {
        visibleIn: DETAIL_CONTEXTS,
        omitWhenEmpty: true
      }),
      surchargeConfigVersion: field("Phiên bản cấu hình phụ thu", "number", 90, HIDDEN),
      priceBreakdown: field("Chi tiết phụ thu", "json", 90, HIDDEN),
      // Trùng/thuần kỹ thuật: đã có Nguồn giá, Khung giờ, giá đã lưu.
      priceMode: field("Chế độ giá", "status", 90, HIDDEN),
      baseDateTypeId: field("Loại ngày gốc", "number", 90, HIDDEN),
      dayPartName: field("Tên khung giờ", "text", 90, HIDDEN),
      listPricings: field("Giá bảng", "json", 90, HIDDEN),
      pricingVersion: field("Phiên bản giá", "text", 90, HIDDEN),
      clientDaypartId: field("Khung giờ FE gửi", "number", 90, HIDDEN),
      clientPricingVersion: field("Phiên bản giá FE gửi", "text", 90, HIDDEN)
    }
  },
  // Ưu đãi U22 của từng suất: BE ghi StaffAuditLog model `PlanScreeningPolicy` (EntityId = Id suất) khi bật/tắt
  // "Áp dụng ưu đãi U22" của suất (`buildU22PolicyAudit`), dữ liệu `{ priceMode, u22Enabled }`.
  PlanScreeningPolicy: {
    label: "Ưu đãi U22 suất chiếu",
    sentenceLabel: "ưu đãi U22 của suất chiếu",
    entityNamePaths: [],
    allowCommonFields: false,
    summaryIdentityLabel: "Suất chiếu",
    fields: {
      u22Enabled: field("Áp dụng ưu đãi U22", "boolean", 1, {
        booleanLabels: { true: "Có áp dụng", false: "Không áp dụng" }
      }),
      priceMode: field("Chế độ giá", "status", 2, { valueLabels: PRICE_SOURCE_LABELS })
    }
  },
  // Cấu hình icon ghế: BE ghi StaffAuditLog model `SeatIconConfig` khi tạo/sửa/xóa (`/api/pos/seat-icon-configs`).
  SeatIconConfig: {
    label: "Cấu hình icon ghế",
    sentenceLabel: "cấu hình icon ghế",
    entityNamePaths: ["scopeName"],
    allowCommonFields: false,
    fields: {
      scope: field("Phạm vi áp dụng", "status", 1, {
        valueLabels: { GLOBAL: "Toàn rạp", ROOM: "Phòng chiếu", FILM: "Phim" }
      }),
      scopeName: field("Áp dụng cho", "text", 2, { omitWhenEmpty: true }),
      // Id phòng hoặc phim tùy `scope`, nên không gắn relation cố định.
      scopeId: field("Mã phòng/phim", "number", 3, { omitWhenEmpty: true }),
      targetType: field("Loại ghế", "status", 4, { valueLabels: { SOLD: "Ghế đã bán" } }),
      imageUrl: field("Ảnh icon", "text", 5),
      isEnabled: field("Trạng thái", "boolean", 6, {
        booleanLabels: { true: "Đang bật", false: "Đang tắt" }
      }),
      scopeTargetMissing: field("Đối tượng áp dụng", "boolean", 7, {
        visibleIn: DETAIL_CONTEXTS,
        booleanLabels: { true: "Đã bị xóa", false: "Còn tồn tại" }
      }),
      deleted: COMMON_FIELDS.deleted
    }
  },
  // Chỉ để đọc LỊCH SỬ: module "Cấu hình phân chia doanh thu" (RevenueSplitConfig, menu `/ticket-surcharge-config`) đã
  // bị loại bỏ 15/12/2026 (migration BE 20261215_01), không còn API/màn hình ghi model này. Các dòng StaffAuditLog cũ
  // (EntityId = Id phiên bản, chỉ các trường đổi, kèm thao tác lịch) vẫn được giữ và hiển thị bằng định nghĩa dưới đây.
  RevenueSplitConfig: {
    label: "Cấu hình phân chia doanh thu (đã loại bỏ)",
    sentenceLabel: "cấu hình phân chia doanh thu (đã loại bỏ)",
    entityNamePaths: [],
    fixedEntityLabel: "Cấu hình phân chia doanh thu (đã loại bỏ)",
    allowCommonFields: false,
    // Một lần lưu đổi tối đa 5 trường (bật/tắt, giá gốc, ngày bắt đầu, thao tác lịch, U22): hiện đủ trên bảng.
    summaryVisibleCount: 5,
    fields: {
      enabled: field("Phân chia doanh thu phụ thu", "boolean", 1, {
        booleanLabels: { true: "Bật", false: "Tắt" }
      }),
      baseTicketPrice: field("Giá vé gốc", "money", 2),
      effectiveDate: field("Ngày bắt đầu áp dụng", "date", 3),
      scheduleAction: field("Thao tác", "status", 4, {
        afterOnly: true,
        valueLabels: {
          APPLY_NOW: "Áp dụng ngay",
          SCHEDULE: "Lên lịch áp dụng",
          RESCHEDULE: "Thay đổi lịch áp dụng",
          CANCEL_PENDING: "Hủy lịch chờ áp dụng"
        }
      }),
      u22SurchargeEnabled: field("Phụ thu cho vé U22", "boolean", 5, {
        booleanLabels: { true: "Bật", false: "Tắt" }
      })
    }
  },
  // Hệ thống › Quản lý SmartPOS: BE ghi StaffAuditLog model `VnpaySposTerminal` (EntityId = mã SmartPOS NCC) khi thêm
  // máy (CREATE, đủ cột) và khi sửa (UPDATE, chỉ cột đổi), gồm cả danh sách quầy dùng chung (`posShortNames`, các mã
  // quầy cách nhau dấu phẩy). Máy bị chuyển bớt quầy sang máy khác cũng có một dòng UPDATE riêng.
  VnpaySposTerminal: {
    label: "SmartPOS",
    sentenceLabel: "máy SmartPOS",
    entityNamePaths: ["terminalName"],
    allowCommonFields: false,
    fields: {
      terminalName: field("Tên máy", "text", 1),
      posShortNames: field("Quầy sử dụng", "text", 2),
      isActive: field("Trạng thái", "boolean", 3, {
        booleanLabels: { true: "Đang bật", false: "Đang tắt" }
      }),
      merchantId: field("Merchant Code (VNPay)", "text", 4),
      terminalId: field("Terminal Code (VNPay)", "text", 5),
      supportedPaymentTypes: field("Hình thức thanh toán", "text", 6)
    }
  },
  // Quản lý bài viết: BE ghi StaffAuditLog model `News` (`api/pos/news`, `toAuditValues`): CREATE là ảnh chụp các
  // cột ghi, UPDATE chỉ các cột đổi. Nhãn theo form Thêm/Sửa bài viết. `full` được BE rút gọn thành "[HTML n ký tự]".
  // Ẩn những gì người dùng không thao tác trên POS: `endDate` (bài viết không còn ngày kết thúc, BE tự ghi 2099-12-31
  // khi tạo hoặc ghi bài Công khai), `pictureId` (ảnh cũ, BE tự xóa khi đổi ảnh đại diện) và các cột POS không cho sửa.
  News: {
    label: "Bài viết",
    sentenceLabel: "bài viết",
    entityNamePaths: ["title"],
    allowCommonFields: false,
    fields: {
      title: field("Tiêu đề", "text", 1),
      published: field("Trạng thái", "boolean", 2, {
        booleanLabels: { true: "Công khai", false: "Đang ẩn" }
      }),
      // BE ghi nội dung là "[HTML n ký tự]": chỉ báo đã sửa, không hiện chuỗi này.
      full: field("Nội dung", "text", 3, {
        changedText: "Đã chỉnh sửa nội dung",
        presentText: "Đã soạn nội dung"
      }),
      imageUrl: field("Ảnh đại diện", "text", 4),
      short: field("Tóm tắt", "text", 5),
      zoneId: field("Nhóm bài viết", "number", 6),
      startDate: field("Thời gian hiển thị", "datetime", 7),
      isHot: field("Tin nổi bật", "boolean", 8, {
        booleanLabels: { true: "Nổi bật", false: "Không nổi bật" }
      }),
      pictureIds: field("Ảnh bài viết (Giới thiệu)", "text", 9),
      endDate: field("Ngày kết thúc", "date", 90, HIDDEN),
      pictureId: field("Ảnh (cũ)", "number", 90, HIDDEN),
      orderNo: field("Thứ tự hiển thị", "number", 90, HIDDEN),
      allowComments: field("Cho phép bình luận", "boolean", 90, HIDDEN),
      isFocus: field("Tiêu điểm", "boolean", 90, HIDDEN),
      metaTitle: field("Tiêu đề SEO", "text", 90, HIDDEN),
      metaDescription: field("Mô tả SEO", "text", 90, HIDDEN),
      metaKeywords: field("Từ khóa SEO", "text", 90, HIDDEN)
    }
  },
  // Tab Giá vé của Danh sách bài viết: BE ghi StaffAuditLog model `TicketPriceContent`, EntityId "12" (Topic 12), chỉ
  // UPDATE và chỉ các trường đổi. `body` được BE rút gọn thành "[HTML n ký tự]"; `effectiveDate` là ngày YYYY-MM-DD.
  TicketPriceContent: {
    label: "Nội dung Giá vé",
    sentenceLabel: "nội dung Giá vé",
    entityNamePaths: [],
    fixedEntityLabel: "Trang Giá vé (/ticket-price)",
    allowCommonFields: false,
    summaryVisibleCount: 3,
    fields: {
      title: field("Tiêu đề", "text", 1),
      effectiveDate: field("Ngày áp dụng", "date", 2),
      body: field("Nội dung", "text", 3, {
        changedText: "Đã chỉnh sửa nội dung",
        presentText: "Đã soạn nội dung"
      })
    }
  },
  // Quản lý Liên hoan phim: BE ghi StaffAuditLog model `Festival` (`utils/festival-audit.ts`). CREATE/DELETE là ảnh
  // chụp (kèm `films` một dòng "1. Tên (#id); 2. ..." và `filmCount`); UPDATE chỉ các trường đổi, phim thay đổi là
  // dòng chữ (`addedFilms`...), kèm `operation` (công khai/ẩn/kéo dài/rút ngắn hiển thị) và `impactAcknowledged`.
  Festival: {
    label: "Liên hoan phim",
    sentenceLabel: "Liên hoan phim",
    entityNamePaths: ["name"],
    allowCommonFields: false,
    summaryVisibleCount: 3,
    // Phase 2: saving the event order ("Sắp xếp hiển thị") writes one UPDATE row with entityId "display-order".
    entityIdLabels: { "display-order": "Thứ tự hiển thị Liên hoan phim" },
    fields: {
      operation: field("Thao tác", "status", 1, {
        afterOnly: true,
        valueLabels: {
          PUBLISH: "Công khai trên website",
          UNPUBLISH: "Ẩn khỏi website",
          EXTEND_DISPLAY: "Kéo dài thời gian hiển thị",
          SHORTEN_DISPLAY: "Rút ngắn thời gian hiển thị"
        }
      }),
      name: field("Tên Liên hoan phim", "text", 2),
      isPublished: field("Công khai trên website", "boolean", 3, {
        booleanLabels: { true: "Công khai", false: "Chưa công khai" }
      }),
      displayFrom: field("Hiển thị từ ngày", "date", 4),
      displayTo: field("Hiển thị đến hết ngày", "date", 5),
      startDate: field("Ngày bắt đầu sự kiện", "date", 6),
      endDate: field("Ngày kết thúc sự kiện", "date", 7),
      addedFilms: field("Phim được thêm", "text", 8, { afterOnly: true }),
      removedFilms: field("Phim bị bỏ", "text", 9, { afterOnly: true }),
      shownFilms: field("Phim được hiện lại", "text", 10, { afterOnly: true }),
      hiddenFilms: field("Phim bị ẩn", "text", 11, { afterOnly: true }),
      festivalOrder: field("Thứ tự hiển thị sự kiện", "text", 2),
      filmOrder: field("Thứ tự phim", "text", 12),
      filmCount: field("Số phim", "number", 13),
      films: field("Danh sách phim", "text", 14),
      displayOrder: field("Thứ tự hiển thị", "number", 20),
      description: field("Mô tả", "text", 30),
      bannerUrl: field("Banner", "text", 31),
      impactAcknowledged: field("Xác nhận ảnh hưởng hiển thị", "boolean", 40, {
        afterOnly: true,
        booleanLabels: {
          true: "Đã xác nhận phim rời trang Liên hoan phim khi còn suất chiếu",
          false: "Không"
        }
      }),
      deleted: COMMON_FIELDS.deleted
    }
  },
  // Quản lý đại lý: BE ghi StaffAuditLog model `Partner` (`partner-admin.service.ts`,
  // `partner-connection-admin.service.ts`; EntityId = Id đại lý). CREATE là ảnh chụp "Thông tin chung" (kèm `status`
  // Chờ tích hợp, `ipWhitelistEnabled`); UPDATE chỉ các trường đổi; đổi trạng thái ghi `status` + `statusReason`; sửa
  // bảo mật ghi trường IP Whitelist / giới hạn đổi; khoá ghi `connectionLocked` + lý do + số đơn đang giữ ghế; mở khoá
  // ghi `connectionLocked` + `unlockReason`. Danh sách (`licensedDomains`, `allowedIps`) là mảng JSON.
  Partner: {
    label: "Đại lý",
    sentenceLabel: "đại lý",
    entityNamePaths: ["name", "code"],
    allowCommonFields: false,
    summaryVisibleCount: 3,
    fields: {
      code: field("Mã đại lý", "text", 1),
      name: field("Tên đại lý", "text", 2),
      status: field("Trạng thái", "status", 3, { valueLabels: PARTNER_STATUS_LABELS }),
      statusReason: field("Lý do đổi trạng thái", "text", 4),
      connectionLocked: field("Khoá kết nối", "boolean", 5, {
        booleanLabels: { true: "Đã khoá", false: "Không khoá" }
      }),
      connectionLockReason: field("Lý do khoá", "text", 6),
      pendingOrderCount: field("Số đơn đang giữ ghế khi khoá", "number", 7, { afterOnly: true }),
      unlockReason: field("Lý do mở khoá", "text", 8, { afterOnly: true }),
      ipWhitelistEnabled: field("Bật IP Whitelist", "boolean", 9, {
        booleanLabels: { true: "Bật", false: "Tắt" }
      }),
      allowedIps: field("Danh sách IP được phép", "list", 10),
      ipWhitelistNote: field("Lý do ngoại lệ IP Whitelist", "text", 11),
      rateLimitPerMinute: field("Giới hạn request/phút", "number", 12),
      contactName: field("Người liên hệ", "text", 13),
      contactEmail: field("Email liên hệ", "text", 14),
      contactPhone: field("Số điện thoại liên hệ", "text", 15),
      licensedDomains: field("Tên miền/ứng dụng được cấp phép", "list", 16),
      redistributionAllowed: field("Cho phép phân phối lại", "boolean", 17),
      redistributionNote: field("Căn cứ phê duyệt phân phối lại", "text", 18),
      note: field("Ghi chú", "text", 19)
    }
  },
  // API Key đại lý: BE ghi model `PartnerCredential` (`partner-credential-admin.service.ts`) với EntityId = Id ĐẠI LÝ;
  // API Key được gọi theo `credentialId` ("Credential #31"), log không có giá trị API Key. Cấp: CREATE {credentialId,
  // environment, expiresAt, note}; thay: CREATE {credentialId mới, environment, replaces, graceHours, note}; thu hồi:
  // UPDATE {credentialId, status → REVOKED, reason}. Không bao giờ có Secret Key. `apiKey` giữ cho log cũ (bản dev).
  PartnerCredential: {
    label: "API Key đại lý",
    sentenceLabel: "API Key đại lý",
    entityNamePaths: [],
    snapshotEntityId: { path: "credentialId", label: "Credential" },
    allowCommonFields: false,
    summaryIdentityLabel: "API Key",
    summaryVisibleCount: 4,
    fields: {
      environment: field("Môi trường", "status", 1, {
        valueLabels: { SANDBOX: "Sandbox", PRODUCTION: "Production" }
      }),
      status: field("Trạng thái", "status", 2, {
        valueLabels: { ACTIVE: "Hiệu lực", REVOKED: "Đã thu hồi" }
      }),
      reason: field("Lý do thu hồi", "text", 3, { afterOnly: true }),
      replaces: field("Thay thế cho", "text", 4, { afterOnly: true, entityIdLabel: "Credential" }),
      graceHours: field("Thời gian chuyển tiếp (giờ)", "number", 5, { afterOnly: true }),
      expiresAt: field("Hết hạn", "datetime", 6),
      note: field("Ghi chú", "text", 7),
      apiKey: field("API Key", "text", 8),
      // Đã hiện ở dòng đối tượng ("Credential #31").
      credentialId: field("Credential", "text", 9, HIDDEN)
    }
  },
  // Quản lý khách hàng: BE ghi model `MemberCustomer` (`customer-audit.service.ts`; EntityId = mã khách hàng), khác
  // `Customer` là tài khoản nhân viên. SĐT, email, CCCD và mã HSSV đã được BE che. Duyệt U22 ghi `u22` PENDING →
  // APPROVED kèm `validUntil`, từ chối ghi REJECTED kèm `reason`; cấp mã thẻ ghi `cardCode`; khóa và mở khóa ghi
  // `accountLocked` kèm `lockReason`. Mọi bản ghi có `fullName`.
  MemberCustomer: {
    label: "Khách hàng",
    sentenceLabel: "khách hàng",
    entityNamePaths: ["fullName"],
    allowCommonFields: false,
    summaryVisibleCount: 3,
    fields: {
      u22: field("Yêu cầu U22", "status", 1, {
        valueLabels: { PENDING: "Chờ duyệt", APPROVED: "Đã duyệt", REJECTED: "Đã từ chối" }
      }),
      accountLocked: field("Tài khoản", "boolean", 1, {
        booleanLabels: { true: "Đã khóa", false: "Không khóa" }
      }),
      lockReason: field("Lý do khóa, mở khóa", "text", 2, { afterOnly: true }),
      reason: field("Lý do từ chối", "text", 2, { afterOnly: true }),
      validUntil: field("U22 hết hạn", "date", 3, { afterOnly: true }),
      cardCode: field("Mã thẻ", "text", 4),
      fullName: field("Họ và tên", "text", 5),
      mobile: field("Số điện thoại", "text", 6),
      email: field("Email", "text", 7),
      birthDay: field("Ngày sinh", "date", 8),
      sex: field("Giới tính", "boolean", 9, { booleanLabels: { true: "Nam", false: "Nữ" } }),
      idCard: field("Số CCCD", "text", 10),
      studentIdCard: field("Mã HSSV", "text", 11),
      address: field("Địa chỉ", "text", 12)
    }
  },
  Customer: USER_ACCOUNT_MODEL_DEFINITION,
  User: USER_ACCOUNT_MODEL_DEFINITION
};

export const MODEL_REGISTRY = MODEL_REGISTRY_VALUE;

export const MODEL_OPTIONS = Object.entries(MODEL_REGISTRY_VALUE).map(([value, definition]) => ({
  value,
  label: definition.label
}));

/** Loại dữ liệu không đưa vào bộ lọc (vẫn hiển thị được khi xem log). */
const FILTER_EXCLUDED_MODELS = new Set(["Order"]);

/**
 * Lựa chọn "Loại dữ liệu" của bộ lọc: bỏ model không cần lọc và gộp các model cùng nhãn
 * (vd `Customer` + `User` = "Tài khoản người dùng") thành một lựa chọn, giá trị là model đầu tiên.
 */
export const FILTER_MODEL_OPTIONS = MODEL_OPTIONS.filter(
  (option, index, options) =>
    !FILTER_EXCLUDED_MODELS.has(option.value) &&
    options.findIndex((item) => item.label === option.label) === index
);

/** Mọi model cùng nhãn với lựa chọn bộ lọc, để lọc log của tất cả các model đã gộp. */
export const getFilterModels = (model: string): string[] => {
  const label = MODEL_REGISTRY_VALUE[model]?.label;
  if (!label) return [model];
  return MODEL_OPTIONS.filter((option) => option.label === label).map((option) => option.value);
};

/** Lựa chọn "Thao tác" của bộ lọc: các hành động backend ghi (`StaffAuditLog.Action`). */
export const FILTER_ACTION_OPTIONS = (["CREATE", "UPDATE", "DELETE"] as const).map((value) => ({
  value,
  label: { CREATE: "Tạo mới", UPDATE: "Cập nhật", DELETE: "Xóa" }[value]
}));

export const ACTION_DEFINITIONS: Record<AuditAction, AuditActionDefinition> = {
  CREATE: { label: "Tạo mới", compactVerb: "Tạo", verb: "đã tạo mới" },
  UPDATE: { label: "Cập nhật", compactVerb: "Cập nhật", verb: "đã cập nhật" },
  DELETE: { label: "Xóa", compactVerb: "Xóa", verb: "đã xóa" },
  OTHER: {
    label: "Hoạt động khác",
    compactVerb: "Ghi nhận hoạt động trên",
    verb: "đã thực hiện thao tác trên"
  }
};

const FIELD_ALIASES: Record<string, string> = {
  desciption: "description",
  acountbank: "accountBank",
  createdonutc: "createdOnUtc",
  updatedonutc: "updatedOnUtc",
  fullname: "fullName",
  planscreenid: "planScreeningId",
  planscreeningid: "planScreeningId",
  isdeleted: "deleted",
  daypartid: "daypartId"
};

const SENSITIVE_FIELD_PATTERNS = [
  /^password/,
  /passwordsalt/,
  /^otp$/,
  /^dateotp$/,
  /(?:access|refresh|identity)?token$/,
  /secret/,
  /cardnumber/,
  /creditcard/,
  /cardcvv/,
  /^cvv/,
  /cardexpiration/,
  /^idcard$/,
  /^lastipaddress$/,
  /authorizationtransaction/,
  /capturetransaction/,
  /subscriptiontransaction/,
  /^transactionid$/
];

/**
 * Trường kỹ thuật: khóa, phiên bản, dấu thời gian/người tạo-sửa, cấu hình cửa hàng/ACL, phân trang, SEO, `pictureId`
 * (mã ảnh của bảng Picture). KHÔNG phải trường kỹ thuật: nội dung người dùng nhìn thấy như ảnh/video (`imageUrl`,
 * `posterUrl`, `trailerUrl`…) — xem docs/agents/access-history.md.
 */
const TECHNICAL_FIELDS = new Set([
  "id",
  // Bộ đếm khóa lạc quan (vd. U22PriceConfig.version): không phải nội dung nghiệp vụ.
  "version",
  "storeid",
  "createdat",
  "updatedat",
  "deletedat",
  "createdonutc",
  "updatedonutc",
  "createduser",
  "updateduser",
  "createdby",
  "updatedby",
  "subjecttoacl",
  "limitedtostores",
  "pictureid",
  "metadescription",
  "metakeyword",
  "metakeywords",
  "metatitle",
  "pagesize",
  "pagesizeoptions",
  "allowcustomerstoselectpagesize"
]);

const getLeafKey = (path: string) => path.split(".").pop() || path;
const normalizePolicyKey = (path: string) =>
  getLeafKey(path)
    .replace(/[^a-zA-Z0-9]/g, "")
    .toLowerCase();

export const getCanonicalFieldPath = (path: string, model?: string | null) => {
  const parts = path.split(".");
  const leaf = parts.pop() || path;
  const globallyCanonicalLeaf = FIELD_ALIASES[leaf.toLowerCase()] || leaf;
  const modelDefinition = model ? MODEL_REGISTRY_VALUE[model] : undefined;
  const aliasedModelField = modelDefinition
    ? Object.entries(modelDefinition.fields).find(([, definition]) =>
        definition.aliases?.some(
          (alias) => alias.toLowerCase() === globallyCanonicalLeaf.toLowerCase()
        )
      )?.[0]
    : undefined;
  const canonicalLeaf = aliasedModelField || globallyCanonicalLeaf;
  return [...parts, canonicalLeaf].filter(Boolean).join(".");
};

export const isSensitiveAuditField = (path: string) => {
  const normalized = normalizePolicyKey(path);
  return SENSITIVE_FIELD_PATTERNS.some((pattern) => pattern.test(normalized));
};

/**
 * Field kỹ thuật bị ẩn khỏi nội dung thay đổi, trừ khi model khai báo rõ field đó là nội dung nghiệp vụ
 * (trường kỹ thuật là khóa, phiên bản, dấu thời gian…; ảnh/video như `imageUrl` là nội dung, không bị ẩn ở đây).
 */
export const isTechnicalAuditField = (path: string, model?: string | null) => {
  if (!TECHNICAL_FIELDS.has(normalizePolicyKey(path))) return false;
  const definition = getModelDefinition(model);
  return !definition?.fields[getCanonicalFieldPath(path, model)];
};

export const getModelDefinition = (model: string | null | undefined) =>
  model ? MODEL_REGISTRY_VALUE[model] : undefined;

/**
 * Cột Nội dung thay đổi có dòng "đối tượng" không: mọi bản ghi Cập nhật, và mọi thao tác của model mà nội dung
 * không tự nói áp dụng cho đối tượng nào (`summaryIdentityLabel`, vd giá vé/ưu đãi U22 của suất chiếu).
 */
export const shouldShowSummaryIdentity = (model: string | null | undefined, action: string) =>
  action === "UPDATE" || !!getModelDefinition(model)?.summaryIdentityLabel;

export const getFieldDefinition = (
  model: string | null | undefined,
  path: string
): AuditFieldDefinition | undefined => {
  if (isSensitiveAuditField(path) || isTechnicalAuditField(path, model)) return undefined;

  const canonicalPath = getCanonicalFieldPath(path, model);
  const definition = getModelDefinition(model);
  const modelField = definition?.fields[canonicalPath];
  if (modelField) return modelField;
  // Object lồng nhau bị tách thành `cha.con` (vd `listPricings.2`): con của trường ẩn cũng ẩn theo.
  const parentField = definition?.fields[canonicalPath.split(".")[0]];
  if (parentField && parentField.visibleIn.length === 0) return parentField;

  if (definition?.allowCommonFields === false || canonicalPath.includes(".")) return undefined;
  return COMMON_FIELDS[canonicalPath];
};

export const normalizeAuditAction = (action: string | null | undefined): AuditAction => {
  const normalized = action?.trim().toUpperCase();
  return normalized === "CREATE" || normalized === "UPDATE" || normalized === "DELETE"
    ? (normalized as KnownAuditAction)
    : "OTHER";
};

export const getActionDefinition = (action: string | null | undefined) =>
  ACTION_DEFINITIONS[normalizeAuditAction(action)];
