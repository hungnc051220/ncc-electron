import { describe, expect, it } from "vitest";
import {
  areAuditValuesSemanticallyEqual,
  computeAuditDiff,
  flattenAuditPayload,
  normalizeAuditLogRecord,
  normalizeComparableValue,
  parseChangedFields,
  safeParseAuditPayload
} from "./accessHistory.parser";
import {
  BUSINESS_TIMEZONE,
  formatAuditDate,
  formatAuditMoney,
  formatAuditTime,
  formatAuditTimestamp,
  formatAuditValueDetailed,
  formatTicketPrice,
  parseTicketPrice,
  redactAuditData
} from "./accessHistory.formatters";
import {
  FILTER_MODEL_OPTIONS,
  MODEL_OPTIONS,
  getFilterModels,
  shouldShowSummaryIdentity,
  getFieldDefinition,
  getModelDefinition,
  isSensitiveAuditField,
  isTechnicalAuditField
} from "./accessHistory.registry";
import { buildActivityViewModel } from "./accessHistory.presenter";

describe("access history parser", () => {
  it("parses JSON strings and accepts JSON-compatible runtime values", () => {
    expect(safeParseAuditPayload('{"name":"Lịch chiếu","active":true}')).toMatchObject({
      status: "parsed",
      value: { name: "Lịch chiếu", active: true }
    });
    expect(safeParseAuditPayload({ id: 1, values: ["A", 2] })).toMatchObject({
      status: "parsed",
      value: { id: 1, values: ["A", 2] }
    });
    expect(safeParseAuditPayload(null)).toEqual({ status: "empty" });
    expect(safeParseAuditPayload("   ")).toEqual({ status: "empty" });
  });

  it("marks malformed JSON as invalid without throwing", () => {
    expect(safeParseAuditPayload("{invalid-json")).toMatchObject({
      status: "invalid",
      raw: "{invalid-json"
    });
  });

  it("normalizes nullable wire fields and supports legacy singular values", () => {
    const record = normalizeAuditLogRecord({
      id: "8087",
      userId: 0,
      username: " admin ",
      oldValue: '{"name":"Cũ"}',
      newValue: '{"name":"Mới"}'
    });

    expect(record).toMatchObject({
      id: 8087,
      userId: 0,
      username: "admin",
      oldValues: '{"name":"Cũ"}',
      newValues: '{"name":"Mới"}'
    });
  });

  it("prefers plural wire fields when both plural and legacy names are present", () => {
    const record = normalizeAuditLogRecord({
      oldValues: null,
      oldValue: '{"name":"legacy"}',
      newValues: "",
      newValue: '{"name":"legacy"}'
    });
    expect(record.oldValues).toBeNull();
    expect(record.newValues).toBe("");
  });

  it.each([
    [
      ["projectDate", "roomId"],
      ["projectDate", "roomId"]
    ],
    ['["projectDate","roomId"]', ["projectDate", "roomId"]],
    ["projectDate, roomId", ["projectDate", "roomId"]],
    [{ projectDate: true, roomId: false }, ["projectDate", "roomId"]],
    ['"projectDate"', ["projectDate"]]
  ])("reads changedFields shape %#", (input, expected) => {
    expect(parseChangedFields(input)).toEqual(expected);
  });

  it("flattens objects but keeps arrays as one business value", () => {
    expect(flattenAuditPayload({ room: { id: 1, name: "Phòng 1" }, seats: ["A1", "A2"] })).toEqual({
      "room.id": 1,
      "room.name": "Phòng 1",
      seats: ["A1", "A2"]
    });
  });

  it("normalizes semantic values without coercing ordinary text codes", () => {
    const booleanDefinition = getFieldDefinition("PlanScreenings", "isOnlineSelling");
    const relationDefinition = getFieldDefinition("PlanScreenings", "roomId");

    expect(areAuditValuesSemanticallyEqual(booleanDefinition, "1", 1)).toBe(true);
    expect(areAuditValuesSemanticallyEqual(relationDefinition, "86", 86)).toBe(true);
    expect(areAuditValuesSemanticallyEqual(undefined, null, "")).toBe(true);
    expect(areAuditValuesSemanticallyEqual(undefined, "001", 1)).toBe(false);
    expect(
      normalizeComparableValue(undefined, {
        z: 1,
        nested: { b: 2, a: 1 }
      })
    ).toEqual({ nested: { a: 1, b: 2 }, z: 1 });
  });

  it("uses changedFields order, adds computed differences, and skips false changes", () => {
    const oldPayload = {
      projectDate: "2026-07-16",
      roomId: "86",
      isOnlineSelling: "1",
      note: null
    };
    const newPayload = {
      projectDate: "2026-07-17",
      roomId: 87,
      isOnlineSelling: 1,
      note: ""
    };

    const result = computeAuditDiff(oldPayload, newPayload, '["roomId"]', "PlanScreenings");
    expect(result.map((item) => item.path)).toEqual(["roomId", "projectDate"]);
    expect(result.every((item) => item.mapped)).toBe(true);
  });

  it("sorts computed differences by business priority after explicit changedFields", () => {
    const result = computeAuditDiff(
      { priceOfPosition2: "T:80000", isOnlineSelling: 0, projectDate: "2026-07-16" },
      { priceOfPosition2: "T:90000", isOnlineSelling: 1, projectDate: "2026-07-17" },
      null,
      "PlanScreenings"
    );

    expect(result.map((item) => item.path)).toEqual([
      "projectDate",
      "isOnlineSelling",
      "priceOfPosition2"
    ]);
  });

  it("canonicalizes aliases declared by a model field definition", () => {
    const result = computeAuditDiff(
      { isActive: 0, isHidden: false },
      { active: 1, hidden: true },
      '["isActive","isHidden"]',
      "Customer"
    );

    expect(result.map((item) => item.path)).toEqual(["active", "hidden"]);
    expect(result.every((item) => item.mapped)).toBe(true);
  });

  it("never exposes sensitive or technical fields in the diff", () => {
    const result = computeAuditDiff(
      { username: "old", password: "secret", createdUser: "admin", id: 1 },
      { username: "new", password: "other", createdUser: "system", id: 2 },
      null,
      "Customer"
    );
    expect(result.map((item) => item.path)).toEqual(["username"]);
  });
});

describe("access history registry", () => {
  it("contains all supported models with business labels", () => {
    expect(MODEL_OPTIONS.map((item) => item.value)).toEqual([
      "Order",
      "Film",
      "Category",
      "Manufacturer",
      "PlanCinema",
      "PlanCinemaFlying",
      "PlanScreenings",
      "DayPart",
      "Room",
      "Position",
      "PaperVoucherBatch",
      "CancelReason",
      "U22PriceConfig",
      "TicketSurchargeConfig",
      "DateInYear",
      "PlanScreeningPricing",
      "PlanScreeningPolicy",
      "SeatIconConfig",
      "RevenueSplitConfig",
      "VnpaySposTerminal",
      "News",
      "TicketPriceContent",
      "Festival",
      "Partner",
      "PartnerCredential",
      "MemberCustomer",
      "Customer",
      "User"
    ]);
    expect(getModelDefinition("PaperVoucherBatch")?.label).toBe("Voucher giấy");
    expect(getModelDefinition("PlanScreenings")?.label).toBe("Lịch chiếu phim");
    expect(getModelDefinition("PlanCinemaFlying")?.label).toBe("Kế hoạch chiếu phim");
    expect(getModelDefinition("Position")?.label).toBe("Hạng ghế");
    expect(getModelDefinition("User")?.label).toBe("Tài khoản người dùng");
    // History only: the module was removed on 15/12/2026, its StaffAuditLog rows stay readable.
    expect(getModelDefinition("RevenueSplitConfig")?.label).toBe(
      "Cấu hình phân chia doanh thu (đã loại bỏ)"
    );
    expect(getModelDefinition("TicketSurchargeConfig")?.label).toBe("Phụ thu giá vé");
  });

  it("supports production aliases and keeps unknown fields unmapped", () => {
    expect(getFieldDefinition("PlanCinema", "desciption")?.label).toBe("Mô tả");
    expect(getFieldDefinition("PlanCinemaFlying", "desciption")?.label).toBe("Mô tả");
    expect(getFieldDefinition("Manufacturer", "acountBank")?.label).toBe("Số tài khoản");
    expect(getFieldDefinition("Customer", "fullname")?.label).toBe("Họ và tên");
    expect(getFieldDefinition("Customer", "isActive")?.label).toBe("Trạng thái tài khoản");
    expect(getFieldDefinition("Customer", "isHidden")?.label).toBe("Trạng thái hiển thị");
    expect(getFieldDefinition("User", "customerFirstName")?.label).toBe("Họ");
    expect(getFieldDefinition("User", "customerLastName")?.label).toBe("Tên");
    expect(getFieldDefinition("Order", "customerFirstName")?.label).toBe("Họ khách hàng");
    expect(getFieldDefinition("Order", "customerLastName")?.label).toBe("Tên khách hàng");
    expect(getFieldDefinition("PlanScreenings", "brandNewBackendField")).toBeUndefined();
  });

  it("classifies technical and sensitive fields", () => {
    expect(isTechnicalAuditField("createdOnUtc")).toBe(true);
    expect(isTechnicalAuditField("filmInfo.pictureId")).toBe(true);
    expect(isTechnicalAuditField("id")).toBe(true);
    // Ảnh/video là nội dung người dùng thấy, không phải trường kỹ thuật.
    expect(isTechnicalAuditField("imageUrl")).toBe(false);
    expect(isTechnicalAuditField("posterUrl")).toBe(false);
    expect(isSensitiveAuditField("passwordSalt")).toBe(true);
    expect(isSensitiveAuditField("payment.cardCvv2")).toBe(true);
    expect(isSensitiveAuditField("mobile")).toBe(false);
  });
});

describe("access history formatters", () => {
  it("uses the configured Vietnamese business timezone", () => {
    expect(BUSINESS_TIMEZONE).toBe("Asia/Ho_Chi_Minh");
    expect(formatAuditDate("2026-07-16")).toBe("16/07/2026");
    expect(formatAuditTime("2026-07-16T20:00:00.000Z")).toBe("20:00");
    expect(formatAuditTime("2026-07-22T20:20:18.000Z")).toBe("20:20");
    expect(formatAuditTimestamp("2026-07-16T14:14:31+07:00")).toEqual({
      text: "14:14 16/07/2026",
      time: "14:14",
      date: "16/07/2026",
      valid: true
    });
    expect(formatAuditTimestamp("not-a-date").valid).toBe(false);
  });

  it("formats Vietnamese money, booleans, and relation fallbacks", () => {
    expect(formatAuditMoney("80000")).toBe("80.000đ");
    expect(
      formatAuditValueDetailed("1", getFieldDefinition("PlanScreenings", "isOnlineSelling")).text
    ).toBe("Đang bật");
    expect(
      formatAuditValueDetailed(11246, getFieldDefinition("PlanScreenings", "filmId")).text
    ).toBe("Phim #11246");
  });

  it("formats known business statuses without exposing technical codes", () => {
    expect(formatAuditValueDetailed(30, getFieldDefinition("Order", "orderStatusId")).text).toBe(
      "Hoàn thành"
    );
    expect(formatAuditValueDetailed(30, getFieldDefinition("Order", "paymentStatusId")).text).toBe(
      "Đã thanh toán"
    );
    expect(formatAuditValueDetailed(2, getFieldDefinition("DayPart", "dateTypeId")).text).toBe(
      "Ngày lễ"
    );
    expect(formatAuditValueDetailed(3, getFieldDefinition("PlanCinema", "status")).text).toBe(
      "Đã duyệt"
    );
    expect(formatAuditValueDetailed("SHOWING", getFieldDefinition("Film", "statusCode")).text).toBe(
      "Đang chiếu"
    );
    expect(formatAuditValueDetailed(999, getFieldDefinition("Order", "orderStatusId")).text).toBe(
      "Không xác định"
    );
  });

  it("formats resolved relations and reports whether the name is current", () => {
    expect(
      formatAuditValueDetailed(86, getFieldDefinition("PlanScreenings", "roomId"), {
        references: {
          room: { "86": { label: "Phòng 1", source: "current" } }
        }
      })
    ).toEqual({ text: "Phòng 1", referenceSource: "current" });
  });

  it("resolves numeric relation ids with leading zeroes from the canonical cache key", () => {
    expect(
      formatAuditValueDetailed("011246", getFieldDefinition("PlanScreenings", "filmId"), {
        references: {
          film: { "11246": { label: "SHREK 5", source: "current" } }
        }
      })
    ).toEqual({ text: "SHREK 5", referenceSource: "current" });
  });

  it("parses and formats dynamic seat-price codes", () => {
    expect(parseTicketPrice("T:80000")).toEqual({ seatCode: "T", amount: 80000 });
    expect(parseTicketPrice("90000")).toEqual({ seatCode: null, amount: 90000 });
    expect(formatTicketPrice("T:80000").text).toBe("Hạng ghế T — 80.000đ");
    expect(
      formatTicketPrice("V:85000", {
        seatType: { V: { label: "Ghế VIP", source: "current" } }
      })
    ).toEqual({ text: "Ghế VIP — 85.000đ", referenceSource: "current" });
  });

  it("redacts secrets recursively and truncates oversized strings", () => {
    expect(
      redactAuditData(
        {
          username: "admin",
          password: "secret",
          nested: { otp: "123456", note: "abcdefgh" }
        },
        { maxStringLength: 5 }
      )
    ).toEqual({
      username: "admin",
      password: "[Đã ẩn]",
      nested: { otp: "[Đã ẩn]", note: "abcde…" }
    });
  });
});

describe("activity view-model presenter", () => {
  const createRecord = {
    id: 8087,
    userId: 0,
    username: "admin",
    model: "PlanScreenings",
    entityId: "408929",
    action: "CREATE",
    oldValues: null,
    newValues: JSON.stringify({
      id: 408929,
      planCinemaId: 12107,
      projectDate: "2026-07-16",
      projectTime: "2026-07-16T20:00:00.000Z",
      filmId: 11246,
      roomId: 86,
      daypartId: 7,
      priceOfPosition1: "",
      priceOfPosition2: "T:80000",
      isOnlineSelling: 1,
      createdUser: "admin",
      deleted: false
    }),
    changedFields: null,
    timestamp: "2026-07-16T14:14:31+07:00"
  };

  it("uses customerFirstName as surname and customerLastName as given name for the actor", () => {
    const result = buildActivityViewModel({
      ...createRecord,
      username: "admin",
      user: {
        username: "admin",
        customerFirstName: "Nguyễn Văn",
        customerLastName: "An"
      }
    });

    expect(result.actorLabel).toBe("Nguyễn Văn An");
    expect(result.fullSentence).toContain("Nguyễn Văn An đã tạo mới lịch chiếu phim");
  });

  it("combines the complete Customer surname and given name for list and drawer data", () => {
    const result = buildActivityViewModel({
      id: 3101,
      userId: 0,
      model: "Customer",
      entityId: 39193156,
      action: "CREATE",
      newValues: JSON.stringify({
        username: "quyen1",
        customerFirstName: "Nguyễn Hải",
        customerLastName: "Quyên",
        active: true
      }),
      timestamp: "2026-05-17T13:11:00+07:00"
    });

    expect(result.entityLabel).toBe("Nguyễn Hải Quyên");
    expect(result.snapshotItems).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          path: "fullName",
          label: "Họ và tên",
          valueText: "Nguyễn Hải Quyên"
        })
      ])
    );
    expect(result.snapshotItems.some((item) => item.path === "customerFirstName")).toBe(false);
    expect(result.snapshotItems.some((item) => item.path === "customerLastName")).toBe(false);
    expect(result.summaryItems.slice(0, 2)).toEqual([
      { type: "snapshot", path: "username", label: "Tên đăng nhập", value: "quyen1" },
      { type: "snapshot", path: "fullName", label: "Họ và tên", value: "Nguyễn Hải Quyên" }
    ]);
  });

  it("uses the resolved complete Customer name when an UPDATE snapshot contains one name part", () => {
    const result = buildActivityViewModel(
      {
        id: 3102,
        model: "Customer",
        entityId: 39193156,
        action: "UPDATE",
        oldValues: JSON.stringify({ customerFirstName: "Nguyễn Hải" }),
        newValues: JSON.stringify({ customerFirstName: "Nguyễn Hoài" }),
        timestamp: "2026-05-17T13:11:00+07:00"
      },
      {
        references: {
          entity: {
            "customer:39193156": { label: "Nguyễn Hoài Quyên", source: "current" }
          }
        }
      }
    );

    expect(result.entityLabel).toBe("Nguyễn Hoài Quyên");
    expect(result.entityLabelSource).toBe("current");
  });

  it("builds a compact, natural CREATE view model", () => {
    const result = buildActivityViewModel(createRecord);

    expect(result.title).toBe("Tạo lịch chiếu phim");
    expect(result.fullSentence).toBe("Admin đã tạo mới lịch chiếu phim lúc 14:14 ngày 16/07/2026.");
    expect(result.detailTitle).toBe("Thông tin đã tạo");
    expect(result.snapshotItems.map((item) => item.path)).toEqual([
      "filmId",
      "projectDate",
      "projectTime",
      "roomId",
      "daypartId",
      "isOnlineSelling",
      "priceOfPosition2",
      "planCinemaId"
    ]);
    expect(result.snapshotItems.find((item) => item.path === "projectTime")?.valueText).toBe(
      "20:00"
    );
    expect(result.snapshotItems.some((item) => item.path === "id")).toBe(false);
    expect(result.snapshotItems.some((item) => item.path === "createdUser")).toBe(false);
    expect(result.snapshotItems.some((item) => item.path === "priceOfPosition1")).toBe(false);
    expect(result.summaryItems).toEqual([
      { type: "snapshot", path: "filmId", label: "Phim", value: "Phim #11246" },
      { type: "snapshot", path: "projectDate", label: "Ngày chiếu", value: "16/07/2026" },
      { type: "snapshot", path: "projectTime", label: "Giờ chiếu", value: "20:00" }
    ]);
    expect(result.summaryItems).toHaveLength(3);
  });

  it("uses lazy current labels and marks that source for the drawer", () => {
    const result = buildActivityViewModel(createRecord, {
      references: {
        film: { "11246": { label: "Mưa đỏ", source: "current" } },
        room: { "86": { label: "Phòng 1", source: "current" } },
        dayPart: { "7": { label: "Buổi tối", source: "current" } },
        seatType: { T: { label: "Ghế thường", source: "current" } }
      }
    });

    expect(result.snapshotItems.find((item) => item.path === "filmId")?.valueText).toBe("Mưa đỏ");
    expect(result.hasResolvedCurrentReferences).toBe(true);
  });

  it("keeps a usable CREATE snapshot when the unrelated old payload is malformed", () => {
    const result = buildActivityViewModel({
      ...createRecord,
      oldValues: "{bad-old-payload"
    });

    expect(result.summaryItems[0]).toEqual({
      type: "snapshot",
      path: "filmId",
      label: "Phim",
      value: "Phim #11246"
    });
    expect(result.diagnostics.map((item) => item.code)).toContain("INVALID_OLD_VALUES");
  });

  it("builds only meaningful UPDATE changes with natural summaries", () => {
    const result = buildActivityViewModel(
      {
        id: 10,
        username: "admin",
        model: "PlanScreenings",
        entityId: 99,
        action: "UPDATE",
        oldValues: JSON.stringify({
          projectDate: "2026-07-16",
          roomId: "86",
          isOnlineSelling: 0,
          priceOfPosition2: "T:80000",
          note: null
        }),
        newValues: JSON.stringify({
          projectDate: "2026-07-17",
          roomId: 87,
          isOnlineSelling: true,
          priceOfPosition2: "T:90000",
          note: ""
        }),
        changedFields: null,
        timestamp: "2026-07-16T15:00:00+07:00"
      },
      {
        references: {
          room: {
            "86": { label: "Phòng 1", source: "current" },
            "87": { label: "Phòng 2", source: "current" }
          },
          seatType: { T: { label: "Ghế thường", source: "current" } }
        }
      }
    );

    expect(result.changes.map((change) => change.path)).toEqual([
      "projectDate",
      "roomId",
      "isOnlineSelling",
      "priceOfPosition2"
    ]);
    expect(result.changes.map((change) => change.summary)).toEqual([
      "Chuyển ngày chiếu từ 16/07/2026 sang 17/07/2026.",
      "Thay đổi phòng chiếu từ Phòng 1 sang Phòng 2.",
      "Bật bán vé online.",
      "Thay đổi giá vé ghế thường từ 80.000đ thành 90.000đ."
    ]);
    expect(result.snapshotItems).toEqual([]);
    expect(result.summaryItems).toEqual([
      {
        type: "update",
        path: "projectDate",
        label: "Ngày chiếu",
        before: "16/07/2026",
        after: "17/07/2026"
      },
      {
        type: "update",
        path: "roomId",
        label: "Phòng chiếu",
        before: "Phòng 1",
        after: "Phòng 2"
      },
      {
        type: "update",
        path: "isOnlineSelling",
        label: "Bán vé online",
        before: "Đang tắt",
        after: "Đang bật"
      }
    ]);
    expect(result.summaryItems).toHaveLength(3);
    expect(result.summaryTotal).toBe(4);
  });

  it("structures boolean and money updates without requiring the table to parse text", () => {
    const result = buildActivityViewModel(
      {
        id: 17,
        action: "UPDATE",
        model: "PlanScreenings",
        oldValues: '{"isOnlineSelling":0,"priceOfPosition2":"T:80000"}',
        newValues: '{"isOnlineSelling":1,"priceOfPosition2":"T:90000"}',
        timestamp: "2026-07-16T16:00:00+07:00"
      },
      {
        references: {
          seatType: { T: { label: "Ghế thường", source: "current" } }
        }
      }
    );

    expect(result.summaryItems).toEqual([
      {
        type: "update",
        path: "isOnlineSelling",
        label: "Bán vé online",
        before: "Đang tắt",
        after: "Đang bật"
      },
      {
        type: "update",
        path: "priceOfPosition2",
        label: "Giá vé ghế thường",
        before: "80.000đ",
        after: "90.000đ"
      }
    ]);
  });

  it("keeps old and new relation names from their respective snapshots", () => {
    const result = buildActivityViewModel({
      id: 11,
      username: "admin",
      model: "PlanScreenings",
      action: "UPDATE",
      oldValues: '{"roomId":86,"roomName":"Phòng 1"}',
      newValues: '{"roomId":87,"roomName":"Phòng 2"}',
      timestamp: "2026-07-16T15:00:00+07:00"
    });

    expect(result.changes.find((change) => change.path === "roomId")?.summary).toBe(
      "Thay đổi phòng chiếu từ Phòng 1 sang Phòng 2."
    );
  });

  it("uses newValues as a legacy DELETE snapshot fallback", () => {
    const result = buildActivityViewModel({
      id: 12,
      username: "admin",
      model: "Room",
      entityId: 86,
      action: "DELETE",
      oldValues: null,
      newValues: '{"id":86,"name":"Phòng 1","deleted":true}',
      timestamp: "2026-07-16T16:00:00+07:00"
    });

    expect(result.detailTitle).toBe("Thông tin đã xóa");
    expect(result.entityLabel).toBe("Phòng 1");
    expect(result.entityLabelSource).toBe("snapshot");
    expect(result.snapshotItems.map((item) => item.valueText)).toContain("Phòng 1");
    expect(result.summaryItems[0]).toEqual({
      type: "snapshot",
      path: "name",
      label: "Tên phòng",
      value: "Phòng 1"
    });
  });

  it("identifies a partially updated Film by model and entityId reference", () => {
    const input = {
      id: 17,
      username: "admin",
      model: "Film",
      entityId: 11269,
      action: "UPDATE",
      oldValues: '{"premieredDay":"2026-07-16"}',
      newValues: '{"premieredDay":"2026-07-17"}',
      timestamp: "2026-07-16T16:00:00+07:00"
    };

    const fallback = buildActivityViewModel(input);
    const resolved = buildActivityViewModel(input, {
      references: {
        entity: {
          "film:11269": { label: "SHREK 5", source: "current" }
        }
      }
    });

    expect(fallback.entityLabel).toBe("Phim #11269");
    expect(resolved.entityLabel).toBe("SHREK 5");
    expect(resolved.entityLabelSource).toBe("current");
    expect(resolved.hasResolvedCurrentReferences).toBe(true);
  });

  it("contains malformed and unsupported records instead of throwing", () => {
    const result = buildActivityViewModel({
      id: 13,
      action: "RESTORE",
      model: "FutureModel",
      oldValues: "{bad",
      newValues: null,
      timestamp: "invalid"
    });

    expect(result.action).toBe("OTHER");
    expect(result.actionLabel).toBe("Hoạt động khác");
    expect(result.modelLabel).toBe("Dữ liệu hệ thống");
    expect(result.summaryItems).toEqual([
      { type: "fallback", message: "Không đọc được chi tiết thay đổi." }
    ]);
    expect(result.diagnostics.map((item) => item.code)).toEqual(
      expect.arrayContaining([
        "INVALID_OLD_VALUES",
        "UNKNOWN_MODEL",
        "UNKNOWN_ACTION",
        "INVALID_TIMESTAMP"
      ])
    );
  });

  it("hides new unmapped fields and exposes only a support diagnostic", () => {
    const result = buildActivityViewModel({
      id: 14,
      username: "admin",
      action: "CREATE",
      model: "PlanScreenings",
      newValues: '{"brandNewBackendField":"secret-looking-business-value"}',
      timestamp: "2026-07-16T16:00:00+07:00"
    });

    expect(result.snapshotItems).toEqual([]);
    expect(result.summaryItems).toEqual([
      { type: "fallback", message: "Có 1 thông tin chưa được hỗ trợ." }
    ]);
    expect(result.diagnostics.find((item) => item.code === "UNKNOWN_FIELDS")?.paths).toEqual([
      "brandNewBackendField"
    ]);
  });

  it("redacts sensitive values from technical data", () => {
    const result = buildActivityViewModel({
      id: 15,
      action: "UPDATE",
      model: "Customer",
      oldValues: '{"username":"admin","password":"old-secret","otp":"123456"}',
      newValues: '{"username":"operator","password":"new-secret","otp":"654321"}',
      timestamp: "2026-07-16T16:00:00+07:00"
    });
    expect(result.technicalData).toMatchObject({
      oldValues: { password: "[Đã ẩn]", otp: "[Đã ẩn]" },
      newValues: { password: "[Đã ẩn]", otp: "[Đã ẩn]" }
    });
  });

  it("never exposes values embedded in changedFields JSON strings", () => {
    const result = buildActivityViewModel({
      id: 16,
      action: "UPDATE",
      model: "Customer",
      changedFields: '{"password":"changed-field-secret","username":"admin"}',
      oldValues: '{"username":"old"}',
      newValues: '{"username":"new"}',
      timestamp: "2026-07-16T16:00:00+07:00"
    });

    expect(result.technicalData).toMatchObject({
      changedFields: ["[Đã ẩn]", "username"]
    });
    expect(JSON.stringify(result.technicalData)).not.toContain("changed-field-secret");
  });
});

describe("paper voucher batch activity (StaffAuditLog rows written by the backend)", () => {
  const baseRecord = {
    userId: 7,
    username: "admin",
    model: "PaperVoucherBatch",
    entityId: "3",
    timestamp: "2026-11-04T09:30:00+07:00"
  };

  it("shows a CREATE with the batch code as name and business fields only", () => {
    const result = buildActivityViewModel({
      ...baseRecord,
      id: 101,
      action: "CREATE",
      newValues: JSON.stringify({
        batchCode: "LÔ-003",
        name: "Voucher 100k",
        faceValue: 100000,
        totalQuantity: 200,
        validFrom: "2026-11-01",
        expiresAt: "2026-12-31",
        isLocked: false,
        note: null,
        images: "front.jpg, back.jpg"
      })
    });

    expect(result.title).toBe("Tạo lô voucher giấy");
    expect(result.modelLabel).toBe("Voucher giấy");
    expect(result.entityLabel).toBe("LÔ-003");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.snapshotItems.find((item) => item.path === "faceValue")?.valueText).toBe(
      formatAuditMoney(100000)
    );
    expect(result.snapshotItems.find((item) => item.path === "expiresAt")?.valueText).toBe(
      "31/12/2026"
    );
  });

  it("shows only the real changes of an UPDATE, not the identity written on both sides", () => {
    const result = buildActivityViewModel({
      ...baseRecord,
      id: 102,
      action: "UPDATE",
      oldValues: JSON.stringify({ batchCode: "LÔ-003", name: "Voucher 100k", isLocked: false }),
      newValues: JSON.stringify({ batchCode: "LÔ-003", name: "Voucher 100k", isLocked: true }),
      changedFields: "isLocked"
    });

    expect(result.entityLabel).toBe("LÔ-003");
    expect(result.changes.map((change) => change.path)).toEqual(["isLocked"]);
    expect(result.changes[0]).toMatchObject({
      label: "Trạng thái khóa",
      beforeText: "Đang mở",
      afterText: "Đã khóa"
    });
  });

  it("shows a soft DELETE with the state before deletion", () => {
    const result = buildActivityViewModel({
      ...baseRecord,
      id: 103,
      action: "DELETE",
      oldValues: JSON.stringify({ batchCode: "LÔ-003", name: "Voucher 100k", faceValue: 100000 })
    });

    expect(result.title).toBe("Xóa lô voucher giấy");
    expect(result.detailTitle).toBe("Thông tin đã xóa");
    expect(result.entityLabel).toBe("LÔ-003");
  });
});

describe("U22 price config activity (StaffAuditLog rows written by PUT /api/pos/u22-price-config)", () => {
  // Dạng bản ghi thật trên CinemaTicketDev (StaffAuditLog 9383): 7 giá theo thứ + version.
  const record = {
    id: 9383,
    userId: 39193040,
    username: "admin",
    model: "U22PriceConfig",
    entityId: "1",
    action: "UPDATE",
    timestamp: "2026-11-09T13:48:01+07:00",
    oldValues: JSON.stringify({
      version: 48,
      priceMon: 55000,
      priceTue: 55000,
      priceWed: 55000,
      priceThu: 55000,
      priceFri: 70000,
      priceSat: 70000,
      priceSun: 70000
    }),
    newValues: JSON.stringify({
      version: 49,
      priceMon: 65000,
      priceTue: 65000,
      priceWed: 65000,
      priceThu: 55000,
      priceFri: 80000,
      priceSat: 80000,
      priceSun: 70000
    }),
    changedFields: "priceMon,priceTue,priceWed,priceThu,priceFri,priceSat,priceSun,version"
  };

  it("names the U22 price change and lists each changed weekday price, without the version", () => {
    const result = buildActivityViewModel(record);

    expect(result.title).toBe("Cập nhật giá vé U22");
    expect(result.modelLabel).toBe("Giá vé U22");
    expect(result.entityLabel).toBe("Giá vé U22");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual([
      "Giá Thứ 2",
      "Giá Thứ 3",
      "Giá Thứ 4",
      "Giá Thứ 6",
      "Giá Thứ 7"
    ]);
    expect(result.changes[0]).toMatchObject({
      beforeText: formatAuditMoney(55000),
      afterText: formatAuditMoney(65000)
    });
    expect(JSON.stringify(result.summaryItems)).not.toContain("chưa được hỗ trợ");
  });

  it("is offered in the model filter", () => {
    expect(getModelDefinition("U22PriceConfig")?.label).toBe("Giá vé U22");
  });
});

describe("DateInYear activity (StaffAuditLog rows written by the holiday routes and Khởi tạo năm)", () => {
  const markRecord = {
    id: 9501,
    userId: 39193040,
    username: "admin",
    model: "DateInYear",
    entityId: "2026-09-02",
    action: "UPDATE",
    timestamp: "2026-11-09T20:10:00+07:00",
    oldValues: JSON.stringify({ isHoliday: false, holidayName: null }),
    newValues: JSON.stringify({ isHoliday: true, holidayName: "Quốc khánh" }),
    changedFields: "isHoliday,holidayName"
  };

  it("names the day and lists the holiday flag and name", () => {
    const result = buildActivityViewModel(markRecord);

    expect(result.modelLabel).toBe("Danh sách ngày");
    expect(result.entityLabel).toContain("2026-09-02");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual(["Ngày lễ", "Tên ngày lễ"]);
  });

  it("labels the holiday price mode change (V3.2 Giá vé áp dụng)", () => {
    const result = buildActivityViewModel({
      ...markRecord,
      id: 9503,
      oldValues: JSON.stringify({ applyHolidayPrice: true }),
      newValues: JSON.stringify({ applyHolidayPrice: false }),
      changedFields: "applyHolidayPrice"
    });

    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual(["Giá vé áp dụng"]);
    expect(JSON.stringify(result.changes)).toContain("Giá ngày lễ");
    expect(JSON.stringify(result.changes)).toContain("Theo giá ngày trong tuần");
  });

  it("describes Khởi tạo năm without unknown fields", () => {
    const result = buildActivityViewModel({
      ...markRecord,
      id: 9502,
      entityId: "2027",
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({
        year: 2027,
        createdDays: 365,
        weekendDays: [0, 5, 6],
        weekendDayCount: 157,
        holidayCount: 1,
        holidays: ["2027-09-02 Quốc khánh"],
        weekdayPriceHolidays: ["2027-10-20 Phụ nữ Việt Nam"]
      }),
      changedFields: null
    });

    expect(result.entityLabel).toContain("2027");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
  });
});

describe("SeatIconConfig activity (StaffAuditLog rows written by /api/pos/seat-icon-configs)", () => {
  const base = {
    id: 9501,
    userId: 39193040,
    username: "admin",
    model: "SeatIconConfig",
    entityId: "3",
    timestamp: "2026-11-30T10:00:00+07:00"
  };
  const snapshot = {
    id: 3,
    targetType: "SOLD",
    scope: "ROOM",
    scopeId: 5,
    scopeName: "P5",
    scopeTargetMissing: false,
    imageUrl: "https://cdn.example/seat-old.png",
    isEnabled: true,
    version: 1,
    createdAt: "2026-11-29T10:00:00+07:00",
    createdBy: "admin",
    updatedAt: null,
    updatedBy: null
  };

  it("names the model and shows image/status changes instead of an unsupported fallback", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "UPDATE",
      oldValues: JSON.stringify(snapshot),
      newValues: JSON.stringify({
        ...snapshot,
        imageUrl: "https://cdn.example/seat-new.png",
        isEnabled: false,
        version: 2,
        updatedAt: "2026-11-30T10:00:00+07:00",
        updatedBy: "admin"
      })
    });

    expect(result.title).toBe("Cập nhật cấu hình icon ghế");
    expect(result.modelLabel).toBe("Cấu hình icon ghế");
    expect(result.entityLabel).toBe("P5");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual(["Ảnh icon", "Trạng thái"]);
    expect(result.changes[1]).toMatchObject({ beforeText: "Đang bật", afterText: "Đang tắt" });
  });

  it("shows business fields when a config is created", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify(snapshot)
    });

    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.snapshotItems.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        "Phạm vi áp dụng",
        "Áp dụng cho",
        "Loại ghế",
        "Ảnh icon",
        "Trạng thái"
      ])
    );
    expect(JSON.stringify(result.snapshotItems)).toContain("Phòng chiếu");
  });

  it("treats imageUrl as content for every model, not as a technical field", () => {
    expect(isTechnicalAuditField("imageUrl")).toBe(false);
    expect(isTechnicalAuditField("imageUrl", "Film")).toBe(false);
    expect(isTechnicalAuditField("imageUrl", "SeatIconConfig")).toBe(false);
    expect(getFieldDefinition("Film", "imageUrl")?.label).toBe("Ảnh");
  });
});

describe("access history model filter options", () => {
  it("drops Order and shows each label once, grouping Customer + User", () => {
    const values = FILTER_MODEL_OPTIONS.map((option) => option.value);
    const labels = FILTER_MODEL_OPTIONS.map((option) => option.label);

    expect(values).not.toContain("Order");
    expect(values).toContain("SeatIconConfig");
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.filter((label) => label === "Tài khoản người dùng")).toHaveLength(1);
    expect(getFilterModels("Customer")).toEqual(["Customer", "User"]);
    expect(getFilterModels("Film")).toEqual(["Film"]);
  });
});

describe("PlanScreeningPolicy activity (StaffAuditLog rows written by buildU22PolicyAudit)", () => {
  const base = {
    id: 9601,
    userId: 39193040,
    username: "admin",
    model: "PlanScreeningPolicy",
    entityId: "408929",
    timestamp: "2026-11-30T10:00:00+07:00",
    changedFields: '["u22Enabled"]'
  };

  it("names the model and shows the U22 switch change", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "UPDATE",
      oldValues: JSON.stringify({ priceMode: "LIST", u22Enabled: true }),
      newValues: JSON.stringify({ priceMode: "LIST", u22Enabled: false })
    });

    expect(result.title).toBe("Cập nhật ưu đãi U22 của suất chiếu");
    expect(result.modelLabel).toBe("Ưu đãi U22 suất chiếu");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes).toEqual([
      expect.objectContaining({
        label: "Áp dụng ưu đãi U22",
        beforeText: "Có áp dụng",
        afterText: "Không áp dụng"
      })
    ]);
  });

  it("shows the switch and price mode when the policy is first created", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({ priceMode: "LEGACY_UNSPECIFIED", u22Enabled: true })
    });

    expect(result.snapshotItems.map((item) => [item.label, item.valueText])).toEqual([
      ["Áp dụng ưu đãi U22", "Có áp dụng"],
      ["Chế độ giá", "Không rõ nguồn"]
    ]);
  });

  it("is offered in the model filter", () => {
    expect(FILTER_MODEL_OPTIONS.map((option) => option.value)).toContain("PlanScreeningPolicy");
  });
});

describe("PlanScreeningPricing activity (price source row written with every new screening)", () => {
  // Dạng bản ghi thật (StaffAuditLog 9891) khi thêm suất trong Lập kế hoạch chiếu phim.
  const record = {
    id: 9891,
    userId: 39193040,
    username: "admin",
    model: "PlanScreeningPricing",
    entityId: "420438",
    action: "CREATE",
    oldValues: null,
    newValues: JSON.stringify({
      priceSource: "LIST",
      u22Enabled: "true",
      priceMode: "LIST",
      reason: null,
      dateValue: "2026-11-30",
      time: "23:00",
      baseDateTypeId: 1,
      isHoliday: "false",
      applyHolidayPrice: null,
      effectiveDateTypeId: 1,
      pricingReason: "BASE",
      daypartId: 7,
      dayPartName: "Từ sau 23:00",
      listPricings: { "2": 75000, "3": 80000 },
      pricingVersion: "v1:abc",
      matchesList: true,
      clientDaypartId: 7,
      clientPricingVersion: "v1:abc",
      priceOfPosition2: "T:75000",
      priceOfPosition3: "V:80000"
    }),
    timestamp: "2026-11-30T11:53:00+07:00"
  };

  it("uses business wording, translated values and no technical fields", () => {
    const result = buildActivityViewModel(record);
    const items = Object.fromEntries(
      result.snapshotItems.map((item) => [item.label, item.valueText])
    );

    expect(result.title).toBe("Tạo giá vé suất chiếu");
    expect(result.modelLabel).toBe("Giá vé suất chiếu");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(items).toMatchObject({
      "Nguồn giá": "Giá bảng",
      "Nhóm giá áp dụng": "Ngày thường",
      "Ngày lễ": "Không",
      "Cách chọn nhóm giá": "Theo ngày trong tuần",
      "So với giá bảng": "Khớp giá bảng",
      "Áp dụng ưu đãi U22": "Có áp dụng",
      "Ngày chiếu": "30/11/2026",
      "Giờ chiếu": "23:00"
    });
    const labels = Object.keys(items);
    for (const hidden of [
      "Chế độ giá",
      "Loại ngày gốc",
      "Giá bảng",
      "Phiên bản giá",
      "Lý do",
      "Giá vé ngày lễ"
    ]) {
      expect(labels).not.toContain(hidden);
    }
    expect(
      JSON.stringify(result.snapshotItems.map((item) => [item.label, item.valueText]))
    ).not.toMatch(/LIST|BASE|DateTypeId/);
    // Tóm tắt ở danh sách bắt đầu bằng nguồn giá và nhóm giá.
    expect(
      result.summaryItems.slice(0, 2).map((item) => item.type === "snapshot" && item.label)
    ).toEqual(["Nguồn giá", "Nhóm giá áp dụng"]);
  });

  it("names the screening on every action, not only on update", () => {
    expect(shouldShowSummaryIdentity("PlanScreeningPricing", "CREATE")).toBe(true);
    expect(shouldShowSummaryIdentity("PlanScreeningPolicy", "CREATE")).toBe(true);
    expect(shouldShowSummaryIdentity("PlanScreenings", "CREATE")).toBe(false);
    expect(shouldShowSummaryIdentity("PlanScreenings", "UPDATE")).toBe(true);
  });

  it("does not list hidden technical fields as changes on update", () => {
    const result = buildActivityViewModel({
      ...record,
      action: "UPDATE",
      oldValues: JSON.stringify({
        priceSource: "LIST",
        pricingVersion: "v1:abc",
        priceOfPosition2: "T:75000"
      }),
      newValues: JSON.stringify({
        priceSource: "MANUAL",
        pricingVersion: "v1:def",
        priceOfPosition2: "T:90000"
      })
    });

    expect(result.changes.map((change) => change.label)).toEqual([
      "Nguồn giá",
      "Giá vé hạng ghế T"
    ]);
    expect(result.changes[0]).toMatchObject({ beforeText: "Giá bảng", afterText: "Giá nhập tay" });
  });
});

describe("Festival activity (StaffAuditLog rows written by utils/festival-audit.ts)", () => {
  const base = {
    id: 9701,
    userId: 990000001,
    username: "qa:festival-e2e",
    model: "Festival",
    entityId: "12",
    timestamp: "2026-12-06T10:00:00+07:00"
  };

  it("labels a hide with impact confirmation and film list changes", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "UPDATE",
      oldValues: JSON.stringify({ isPublished: true, name: "LHP Châu Âu 2026" }),
      newValues: JSON.stringify({
        isPublished: false,
        hiddenFilms: "BOSS (#11504)",
        operation: "UNPUBLISH",
        impactAcknowledged: true,
        name: "LHP Châu Âu 2026"
      }),
      changedFields: JSON.stringify(["isPublished", "hiddenFilms"])
    });

    expect(result.modelLabel).toBe("Liên hoan phim");
    expect(result.entityLabel).toBe("LHP Châu Âu 2026");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_MODEL");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = Object.fromEntries(result.changes.map((change) => [change.label, change]));
    expect(byLabel["Công khai trên website"]).toMatchObject({
      beforeText: "Công khai",
      afterText: "Chưa công khai"
    });
    expect(byLabel["Thao tác"]).toMatchObject({ afterText: "Ẩn khỏi website" });
    expect(byLabel["Phim bị ẩn"]).toMatchObject({ afterText: "BOSS (#11504)" });
    expect(byLabel["Xác nhận ảnh hưởng hiển thị"]).toBeDefined();
  });

  it("shows the snapshot of a created festival", () => {
    const result = buildActivityViewModel({
      ...base,
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({
        name: "LHP Châu Âu 2026",
        description: null,
        bannerUrl: null,
        startDate: "2026-12-10",
        endDate: "2026-12-20",
        displayFrom: "2026-12-06",
        displayTo: "2026-12-22",
        isPublished: true,
        displayOrder: 0,
        filmCount: 2,
        films: "1. BOSS (#11504); 2. Panorama 3 (#11502) [ẩn]"
      })
    });

    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.snapshotItems.map((item) => item.label)).toEqual(
      expect.arrayContaining([
        "Tên Liên hoan phim",
        "Công khai trên website",
        "Hiển thị từ ngày",
        "Hiển thị đến hết ngày",
        "Ngày bắt đầu sự kiện",
        "Danh sách phim",
        "Số phim"
      ])
    );
  });

  it("names the event display order row and labels banner / order fields (Phase 2)", () => {
    const result = buildActivityViewModel({
      ...base,
      entityId: "display-order",
      action: "UPDATE",
      oldValues: JSON.stringify({ festivalOrder: "1. LHP A (#31); 2. LHP B (#32)" }),
      newValues: JSON.stringify({ festivalOrder: "1. LHP B (#32); 2. LHP A (#31)" }),
      changedFields: JSON.stringify(["festivalOrder"])
    });

    expect(result.entityLabel).toBe("Thứ tự hiển thị Liên hoan phim");
    expect(result.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes).toEqual([
      expect.objectContaining({
        label: "Thứ tự hiển thị sự kiện",
        beforeText: "1. LHP A (#31); 2. LHP B (#32)",
        afterText: "1. LHP B (#32); 2. LHP A (#31)"
      })
    ]);

    const edit = buildActivityViewModel({
      ...base,
      action: "UPDATE",
      oldValues: JSON.stringify({
        name: "LHP Châu Âu 2026",
        bannerUrl: null,
        filmOrder: "1. BOSS (#11504); 2. Panorama 3 (#11502)"
      }),
      newValues: JSON.stringify({
        name: "LHP Châu Âu 2026",
        bannerUrl: "https://res.anvui.vn/dwi5f2bje/image/upload/v1/attachments_ncc/admin/b.png",
        filmOrder: "1. Panorama 3 (#11502); 2. BOSS (#11504)",
        hiddenFilms: "BOSS (#11504)"
      }),
      changedFields: JSON.stringify(["bannerUrl", "filmOrder", "hiddenFilms"])
    });
    expect(edit.entityLabel).toBe("LHP Châu Âu 2026");
    expect(edit.diagnostics.map((item) => item.code)).not.toContain("UNKNOWN_FIELDS");
    expect(edit.changes.map((change) => change.label)).toEqual(
      expect.arrayContaining(["Banner", "Thứ tự phim", "Phim bị ẩn"])
    );
    expect(getFieldDefinition("Festival", "bannerUrl")?.label).toBe("Banner");
  });

  it("labels the FESTIVAL film status", () => {
    expect(getFieldDefinition("Film", "statusCode")?.valueLabels?.FESTIVAL).toBe("Liên hoan phim");
  });
});

describe("ticket price content activity (StaffAuditLog rows written by api/pos/news/ticket-price)", () => {
  // Dạng bản ghi thật trên CinemaTicketDev (QA 23/12/2026, Backend nhánh feat/develop/ticket-price-content).
  const base = {
    id: 11608,
    userId: 1,
    username: "admin",
    model: "TicketPriceContent",
    entityId: "12",
    action: "UPDATE",
    timestamp: "2026-12-23T01:31:00+07:00"
  };
  const codes = (result: ReturnType<typeof buildActivityViewModel>) =>
    result.diagnostics.map((item) => item.code);

  it("shows title and effective date before/after and only says the content was edited", () => {
    const result = buildActivityViewModel({
      ...base,
      oldValues: JSON.stringify({
        title: "Giá vé",
        effectiveDate: "2023-06-01",
        body: "[HTML 10302 ký tự]"
      }),
      newValues: JSON.stringify({
        title: "Giá vé 2027",
        effectiveDate: "2027-01-01",
        body: "[HTML 10403 ký tự]"
      }),
      changedFields: "title,effectiveDate,body"
    });

    expect(result.modelLabel).toBe("Nội dung Giá vé");
    expect(codes(result)).not.toContain("UNKNOWN_MODEL");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual([
      "Tiêu đề",
      "Ngày áp dụng",
      "Nội dung"
    ]);
    expect(result.changes[0]).toMatchObject({ beforeText: "Giá vé", afterText: "Giá vé 2027" });
    expect(result.changes[1]).toMatchObject({ beforeText: "01/06/2023", afterText: "01/01/2027" });
    expect(result.changes[2]).toMatchObject({ afterText: "Đã chỉnh sửa nội dung" });
    // Chuỗi "[HTML n ký tự]" của BE chỉ nằm ở giá trị thô, không hiện ở chữ hiển thị.
    const shown = result.changes.flatMap((change) => [
      change.beforeText,
      change.afterText,
      change.summary
    ]);
    expect(shown.some((text) => String(text).includes("[HTML"))).toBe(false);
  });
});

describe("news activity (StaffAuditLog rows written by api/pos/news)", () => {
  // Dạng bản ghi thật trên CinemaTicketDev (StaffAuditLog 10270, 10271).
  const base = {
    id: 10270,
    userId: 1,
    username: "admin",
    model: "News",
    entityId: "9615",
    action: "UPDATE",
    timestamp: "2026-12-09T13:48:00+07:00"
  };
  const codes = (result: ReturnType<typeof buildActivityViewModel>) =>
    result.diagnostics.map((item) => item.code);

  it("shows a content change as Nội dung and hides the end date the backend writes on its own", () => {
    const result = buildActivityViewModel({
      ...base,
      oldValues: JSON.stringify({ endDate: "2027-04-02T00:00:00", full: "[HTML 3150 ký tự]" }),
      newValues: JSON.stringify({ endDate: "2099-12-31T23:59:59", full: "[HTML 3162 ký tự]" }),
      changedFields: "endDate,full"
    });

    expect(result.modelLabel).toBe("Bài viết");
    expect(codes(result)).not.toContain("UNKNOWN_MODEL");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual(["Nội dung"]);
    // Không hiện chuỗi "[HTML n ký tự]" của BE: chỉ báo đã sửa nội dung.
    expect(result.changes[0]).toMatchObject({
      beforeText: "—",
      afterText: "Đã chỉnh sửa nội dung",
      summary: "Đã chỉnh sửa nội dung."
    });
    expect(result.summaryItems).toEqual([
      { type: "snapshot", path: "full", label: "Nội dung", value: "Đã chỉnh sửa nội dung" }
    ]);
  });

  it("shows a new cover image as Ảnh đại diện without the old picture id", () => {
    const result = buildActivityViewModel({
      ...base,
      id: 10271,
      entityId: "9614",
      oldValues: JSON.stringify({ imageUrl: null, pictureId: 1234 }),
      newValues: JSON.stringify({
        imageUrl:
          "https://res.anvui.vn/dwi5f2bje/image/upload/v1/attachments_ncc/admin/news/cover.png",
        pictureId: null
      }),
      changedFields: "imageUrl,pictureId"
    });

    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    expect(result.changes.map((change) => change.label)).toEqual(["Ảnh đại diện"]);
  });

  it("labels publishing with the article statuses", () => {
    const result = buildActivityViewModel({
      ...base,
      oldValues: JSON.stringify({ published: false, endDate: "2027-04-02T00:00:00" }),
      newValues: JSON.stringify({ published: true, endDate: "2099-12-31T23:59:59" }),
      changedFields: "published,endDate"
    });

    expect(result.changes.map((change) => change.label)).toEqual(["Trạng thái"]);
  });

  it("shows only the fields of the POS form when an article is created", () => {
    const result = buildActivityViewModel({
      ...base,
      id: 10300,
      entityId: "9700",
      action: "CREATE",
      newValues: JSON.stringify({
        title: "Bài mới",
        short: "",
        full: "[HTML 20 ký tự]",
        zoneId: 3,
        published: false,
        startDate: "2026-12-09T15:00:00",
        endDate: "2099-12-31T23:59:59",
        orderNo: 0,
        allowComments: false,
        isHot: false,
        isFocus: false,
        metaKeywords: null,
        metaDescription: null,
        metaTitle: null,
        pictureId: null,
        pictureIds: null,
        imageUrl: null
      })
    });

    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    expect(result.entityLabel).toContain("Bài mới");
    const labels = result.snapshotItems.map((item) => item.label);
    expect(labels).toEqual(
      expect.arrayContaining(["Tiêu đề", "Nội dung", "Nhóm bài viết", "Trạng thái"])
    );
    expect(result.snapshotItems.find((item) => item.path === "full")?.valueText).toBe(
      "Đã soạn nội dung"
    );
    for (const hidden of [
      "Ngày kết thúc",
      "Thứ tự hiển thị",
      "Cho phép bình luận",
      "Tiêu điểm",
      "Ảnh (cũ)"
    ]) {
      expect(labels).not.toContain(hidden);
    }
  });
});

describe("partner activity (StaffAuditLog rows written by the partner admin API)", () => {
  // Dạng bản ghi của BE `partner-admin.service.ts`, `partner-connection-admin.service.ts`,
  // `partner-credential-admin.service.ts` (EntityId = Id đại lý, kể cả dòng API Key).
  const base = {
    id: 12001,
    userId: 1,
    username: "admin",
    entityId: "12",
    timestamp: "2026-12-10T09:00:00+07:00"
  };
  const codes = (result: ReturnType<typeof buildActivityViewModel>) =>
    result.diagnostics.map((item) => item.code);
  const changesByLabel = (result: ReturnType<typeof buildActivityViewModel>) =>
    Object.fromEntries(result.changes.map((change) => [change.label, change]));
  const snapshotByLabel = (result: ReturnType<typeof buildActivityViewModel>) =>
    Object.fromEntries(result.snapshotItems.map((item) => [item.label, item.valueText]));

  it("shows the snapshot of a created partner with its business labels", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "Partner",
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({
        code: "ZALOPAY",
        status: "PENDING_INTEGRATION",
        name: "ZaloPay",
        contactName: "Nguyễn Văn A",
        contactEmail: "a@zalopay.example.vn",
        contactPhone: "0901234567",
        note: null,
        licensedDomains: ["zalopay.vn", "ZaloPay iOS"],
        redistributionAllowed: false,
        redistributionNote: null,
        ipWhitelistEnabled: true
      }),
      changedFields: JSON.stringify([
        "code",
        "status",
        "name",
        "contactName",
        "contactEmail",
        "contactPhone",
        "note",
        "licensedDomains",
        "redistributionAllowed",
        "redistributionNote",
        "ipWhitelistEnabled"
      ])
    });

    expect(result.modelLabel).toBe("Đại lý");
    expect(result.title).toBe("Tạo đại lý");
    expect(result.entityLabel).toBe("ZaloPay");
    expect(codes(result)).not.toContain("UNKNOWN_MODEL");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = snapshotByLabel(result);
    expect(byLabel["Mã đại lý"]).toBe("ZALOPAY");
    expect(byLabel["Trạng thái"]).toBe("Chờ tích hợp");
    expect(byLabel["Email liên hệ"]).toBe("a@zalopay.example.vn");
    expect(byLabel["Tên miền/ứng dụng được cấp phép"]).toBe("zalopay.vn, ZaloPay iOS");
    expect(byLabel["Cho phép phân phối lại"]).toBe("Không");
    expect(byLabel["Bật IP Whitelist"]).toBe("Bật");
  });

  it("labels a suspension of new sales with its reason", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "Partner",
      action: "UPDATE",
      oldValues: JSON.stringify({ status: "ACTIVE", statusReason: null }),
      newValues: JSON.stringify({ status: "SUSPENDED", statusReason: "Đối soát lệch" }),
      changedFields: JSON.stringify(["status", "statusReason"])
    });

    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = changesByLabel(result);
    expect(byLabel["Trạng thái"]).toMatchObject({
      beforeText: "Hoạt động",
      afterText: "Tạm dừng bán vé mới"
    });
    expect(byLabel["Lý do đổi trạng thái"]).toMatchObject({ afterText: "Đối soát lệch" });
  });

  it("shows IP Whitelist lists and the rate limit of a security change", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "Partner",
      action: "UPDATE",
      oldValues: JSON.stringify({ allowedIps: ["203.0.113.10"], rateLimitPerMinute: null }),
      newValues: JSON.stringify({
        allowedIps: ["203.0.113.10", "2001:db8::/48"],
        rateLimitPerMinute: 300
      }),
      changedFields: JSON.stringify(["allowedIps", "rateLimitPerMinute"])
    });

    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = changesByLabel(result);
    expect(byLabel["Danh sách IP được phép"]).toMatchObject({
      beforeText: "203.0.113.10",
      afterText: "203.0.113.10, 2001:db8::/48"
    });
    expect(byLabel["Giới hạn request/phút"]).toMatchObject({ afterText: "300" });
  });

  it("shows a connection lock with its reason and the pending orders at that time", () => {
    const lock = buildActivityViewModel({
      ...base,
      model: "Partner",
      action: "UPDATE",
      oldValues: JSON.stringify({ connectionLocked: false }),
      newValues: JSON.stringify({
        connectionLocked: true,
        connectionLockReason: "Nghi lộ Secret Key",
        pendingOrderCount: 3
      }),
      changedFields: JSON.stringify([
        "connectionLocked",
        "connectionLockReason",
        "pendingOrderCount"
      ])
    });
    const unlock = buildActivityViewModel({
      ...base,
      model: "Partner",
      action: "UPDATE",
      oldValues: JSON.stringify({
        connectionLocked: true,
        connectionLockReason: "Nghi lộ Secret Key"
      }),
      newValues: JSON.stringify({ connectionLocked: false, unlockReason: "Đã thay API Key" }),
      changedFields: JSON.stringify(["connectionLocked", "connectionLockReason", "unlockReason"])
    });

    expect(codes(lock)).not.toContain("UNKNOWN_FIELDS");
    expect(codes(unlock)).not.toContain("UNKNOWN_FIELDS");
    expect(changesByLabel(lock)["Khoá kết nối"]).toMatchObject({
      beforeText: "Không khoá",
      afterText: "Đã khoá"
    });
    expect(changesByLabel(lock)["Lý do khoá"]).toMatchObject({ afterText: "Nghi lộ Secret Key" });
    expect(changesByLabel(lock)["Số đơn đang giữ ghế khi khoá"]).toMatchObject({ afterText: "3" });
    expect(changesByLabel(unlock)["Khoá kết nối"]).toMatchObject({
      beforeText: "Đã khoá",
      afterText: "Không khoá"
    });
    expect(changesByLabel(unlock)["Lý do mở khoá"]).toMatchObject({
      afterText: "Đã thay API Key"
    });
  });

  it("names an issued API key “Credential #Id” and never shows a secret", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "PartnerCredential",
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({
        credentialId: 31,
        environment: "SANDBOX",
        expiresAt: "2027-06-30T16:59:59.000Z",
        note: "Bàn giao kỹ thuật"
      }),
      changedFields: JSON.stringify(["credentialId", "environment", "expiresAt", "note"])
    });

    expect(result.modelLabel).toBe("API Key đại lý");
    expect(result.title).toBe("Tạo API Key đại lý");
    expect(result.entityLabel).toBe("Credential #31");
    expect(result.entityLabelSource).toBe("snapshot");
    expect(shouldShowSummaryIdentity("PartnerCredential", "CREATE")).toBe(true);
    expect(getModelDefinition("PartnerCredential")?.summaryIdentityLabel).toBe("API Key");
    expect(codes(result)).not.toContain("UNKNOWN_MODEL");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = snapshotByLabel(result);
    expect(byLabel["Môi trường"]).toBe("Sandbox");
    expect(byLabel["Hết hạn"]).toContain("30/06/2027");
    expect(byLabel["Ghi chú"]).toBe("Bàn giao kỹ thuật");
    expect(Object.keys(byLabel)).not.toContain("Credential");
    expect(isSensitiveAuditField("secretKey")).toBe(true);
    expect(isSensitiveAuditField("secretCiphertext")).toBe(true);
  });

  it("shows a rotation as the new credential replacing the old one", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "PartnerCredential",
      action: "CREATE",
      oldValues: null,
      newValues: JSON.stringify({
        credentialId: 32,
        environment: "SANDBOX",
        replaces: 31,
        graceHours: 24,
        note: null
      }),
      changedFields: JSON.stringify([
        "credentialId",
        "environment",
        "replaces",
        "graceHours",
        "note"
      ])
    });

    expect(result.entityLabel).toBe("Credential #32");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = snapshotByLabel(result);
    expect(byLabel["Thay thế cho"]).toBe("Credential #31");
    expect(byLabel["Thời gian chuyển tiếp (giờ)"]).toBe("24");
  });

  it("shows a revocation as status change plus reason on “Credential #Id”", () => {
    const result = buildActivityViewModel({
      ...base,
      model: "PartnerCredential",
      action: "UPDATE",
      oldValues: JSON.stringify({ credentialId: 31, status: "ACTIVE" }),
      newValues: JSON.stringify({ credentialId: 31, status: "REVOKED", reason: "Lộ Secret Key" }),
      changedFields: JSON.stringify(["credentialId", "status", "reason"])
    });

    expect(result.entityLabel).toBe("Credential #31");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const byLabel = changesByLabel(result);
    expect(byLabel["Trạng thái"]).toMatchObject({
      beforeText: "Hiệu lực",
      afterText: "Đã thu hồi"
    });
    expect(byLabel["Lý do thu hồi"]).toMatchObject({ afterText: "Lộ Secret Key" });
    expect(Object.keys(byLabel)).not.toContain("Credential");
  });

  it("is offered in the model filter", () => {
    const values = FILTER_MODEL_OPTIONS.map((option) => option.value);
    expect(values).toContain("Partner");
    expect(values).toContain("PartnerCredential");
  });
});

describe("access history of member customers (Quản lý khách hàng)", () => {
  const view = (action: string, oldValues: object | null, newValues: object, changed?: string) =>
    buildActivityViewModel({
      id: 13001,
      userId: 7,
      username: "letan01",
      entityId: "2912345",
      timestamp: "2026-12-16T09:00:00+07:00",
      model: "MemberCustomer",
      action,
      oldValues: oldValues && JSON.stringify(oldValues),
      newValues: JSON.stringify(newValues),
      changedFields: changed ?? null
    });
  const codes = (result: ReturnType<typeof view>) => result.diagnostics.map((item) => item.code);
  const changes = (result: ReturnType<typeof view>) =>
    result.changes.map(({ label, beforeText, afterText }) => [label, beforeText, afterText]);

  it("names the customer and never calls them a staff account", () => {
    const result = view("CREATE", null, {
      fullName: "Nguyễn Văn An",
      mobile: "0912•••001",
      email: null,
      birthDay: "2005-06-15",
      sex: true,
      idCard: "0792••••1234",
      studentIdCard: null,
      address: "Hà Nội"
    });

    expect(result.title).toBe("Tạo khách hàng");
    expect(result.entityLabel).toBe("Nguyễn Văn An");
    expect(codes(result)).not.toContain("UNKNOWN_MODEL");
    expect(codes(result)).not.toContain("UNKNOWN_FIELDS");
    const shown = Object.fromEntries(
      result.snapshotItems.map((item) => [item.label, item.valueText])
    );
    expect(shown["Số điện thoại"]).toBe("0912•••001");
    expect(shown["Giới tính"]).toBe("Nam");
  });

  it("tells an approval from a refusal, with the end date or the reason", () => {
    const fullName = "Nguyễn Văn An";
    const approved = view(
      "UPDATE",
      { fullName, u22: "PENDING" },
      { fullName, u22: "APPROVED", validUntil: "2027-06-15" },
      "u22,validUntil"
    );
    const refused = view(
      "UPDATE",
      { fullName, u22: "PENDING" },
      { fullName, u22: "REJECTED", reason: "Giấy tờ đã hết hạn" },
      "u22,reason"
    );

    expect(approved.entityLabel).toBe("Nguyễn Văn An");
    expect(changes(approved)[0]).toEqual(["Yêu cầu U22", "Chờ duyệt", "Đã duyệt"]);
    expect(changes(approved)[1].slice(0, 3)).toEqual([
      "U22 hết hạn",
      expect.anything(),
      "15/06/2027"
    ]);
    expect(changes(refused)[0]).toEqual(["Yêu cầu U22", "Chờ duyệt", "Đã từ chối"]);
    expect(changes(refused)[1][2]).toBe("Giấy tờ đã hết hạn");
    // Tên khách đi kèm chỉ để gọi tên, không phải một thay đổi
    expect(changes(approved).map(([label]) => label)).not.toContain("Họ và tên");
  });

  it("tells a lock from an unlock, with the reason of each", () => {
    const fullName = "Nguyễn Văn An";
    const lock = view(
      "UPDATE",
      { fullName, accountLocked: false },
      { fullName, accountLocked: true, lockReason: "Khách báo mất tài khoản" },
      "accountLocked,lockReason"
    );
    const unlock = view(
      "UPDATE",
      { fullName, accountLocked: true },
      { fullName, accountLocked: false, lockReason: "Đã xác minh" },
      "accountLocked,lockReason"
    );

    expect(changes(lock)[0]).toEqual(["Tài khoản", "Không khóa", "Đã khóa"]);
    expect(changes(lock)[1][0]).toBe("Lý do khóa, mở khóa");
    expect(changes(lock)[1][2]).toBe("Khách báo mất tài khoản");
    expect(changes(unlock)[0]).toEqual(["Tài khoản", "Đã khóa", "Không khóa"]);
    expect(codes(lock)).not.toContain("UNKNOWN_FIELDS");
  });
});
