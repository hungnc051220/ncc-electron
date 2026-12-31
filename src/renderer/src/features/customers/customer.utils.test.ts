import { navConfig } from "@renderer/components/navConfig";
import { PERMISSION_CATALOG } from "@renderer/permissions/definitions";
import routerSource from "@renderer/router.tsx?raw";
import type { CustomerResyncResult, CustomerSync, CustomerSyncLogItem } from "@shared/types";
import { AxiosError, type AxiosResponse } from "axios";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
  classifyCustomerError,
  describeResync,
  describeSync,
  describeSyncLog,
  formatDateTime,
  formatDay,
  hasCustomerChanges,
  isValidIdCard,
  isValidPhone,
  normalizePhone,
  resolveCustomerPermissions,
  standardPhone,
  toCustomerFormValues,
  toUpdateCustomerDto
} from "./customer.utils";
import { customerDetail } from "./customerTestUtils";

describe("customer management wiring", () => {
  it("declares the six permission keys of the backend migrations (20261217_02, 20261222_02)", () => {
    const declared = PERMISSION_CATALOG.filter(({ module }) => module === "Quản lý khách hàng").map(
      ({ key, label, actions }) => ({ key, label, actions })
    );
    expect(declared).toEqual([
      {
        key: "customers",
        label: "Danh sách khách hàng",
        actions: ["access", "list", "view", "create", "update"]
      },
      {
        key: "customer_u22",
        label: "Duyệt U22",
        actions: ["access", "list", "view", "approve"]
      },
      {
        key: "customer_sync",
        label: "Đồng bộ với CRM",
        actions: ["access", "view", "update"]
      },
      {
        key: "customer_lock",
        label: "Khóa tài khoản khách hàng",
        actions: ["access", "update"]
      },
      {
        key: "customer_delete",
        label: "Xóa khách hàng",
        actions: ["access", "list", "delete", "update"]
      },
      {
        key: "customer_password",
        label: "Đặt lại mật khẩu khách hàng",
        actions: ["access", "update"]
      }
    ]);
  });

  it("guards every route with the permission of its menu item", () => {
    const group = navConfig.find(({ key }) => key === "customer-management");
    expect(group?.children?.map(({ to, permissionKey }) => [to, permissionKey])).toEqual([
      ["/customers", "customers"],
      ["/customers/u22-requests", "customer_u22"],
      ["/customers/deleted", "customer_delete"]
    ]);
    const guards: [path: string, permission: string, element: string][] = [
      ["/customers", "customers", "CustomersPage"],
      ["/customers/:id", "customers", "CustomerDetailPage"],
      ["/customers/u22-requests", "customer_u22", "U22RequestsPage"],
      ["/customers/deleted", "customer_delete", "DeletedCustomersPage"]
    ];
    for (const [path, permission, element] of guards) {
      expect(routerSource).toMatch(
        new RegExp(
          `path:\\s*"${path}",\\s*element:\\s*withAccess\\("${permission}",\\s*<${element} />\\)`
        )
      );
    }
    // Đứng trước `/customers/:id` để "u22-requests" không bị hiểu là mã khách hàng
    expect(routerSource.indexOf('"/customers/u22-requests"')).toBeLessThan(
      routerSource.indexOf('"/customers/:id"')
    );
    expect(routerSource.indexOf('"/customers/deleted"')).toBeLessThan(
      routerSource.indexOf('"/customers/:id"')
    );
  });

  it("gives nothing when a key is missing, and never derives one right from another", () => {
    const only = (key: string, action: string) =>
      resolveCustomerPermissions((k, a) => k === key && a === action);

    expect(Object.values(resolveCustomerPermissions(() => false)).some(Boolean)).toBe(false);
    expect(only("customers", "access")).toMatchObject({ canList: false, canView: false });
    expect(only("customer_u22", "list")).toMatchObject({ canListU22: true, canApproveU22: false });
    expect(only("customer_sync", "view")).toMatchObject({ canViewSync: true, canResync: false });
    expect(only("customers", "update")).toMatchObject({ canUpdate: true, canLock: false });
    expect(only("customer_lock", "update")).toMatchObject({ canLock: true, canUpdate: false });
  });
});

describe("dates", () => {
  it("shows UTC times and wall-clock times of the cinema the same way", () => {
    expect(formatDateTime("2026-12-16T18:30:00.000Z")).toBe("01:30 17/12/2026");
    expect(formatDateTime("2026-12-16T18:30:00")).toBe("18:30 16/12/2026");
    expect(formatDateTime(null)).toBe("—");
    expect(formatDay("2005-06-15")).toBe("15/06/2005");
  });
});

describe("profile form", () => {
  it.each([
    ["0912 345 678", "0912345678", true],
    ["+84912345678", "0912345678", true],
    ["84912345678", "0912345678", true],
    ["912345678", "0912345678", true],
    ["12345", "12345", false]
  ])("reads phone %s like the backend", (input, expected, valid) => {
    expect(normalizePhone(input)).toBe(expected);
    expect(isValidPhone(input)).toBe(valid);
  });

  it("accepts CCCD, old CMND and passports", () => {
    expect(["079 205 001 234", "012345678", "B1234567", "12"].map(isValidIdCard)).toEqual([
      true,
      true,
      true,
      false
    ]);
  });

  it.each([
    ["973589637", "0973589637"],
    ["+84976128597", "0976128597"],
    ["84975981895", "0975981895"],
    ["0985611949", "0985611949"],
    ["12345", "12345"],
    [null, null]
  ])("shows the stored phone %s as %s", (stored, shown) => {
    expect(standardPhone(stored)).toBe(shown);
  });

  it("sends the phone again when the stored one lacks its leading 0, and only then", () => {
    const old = customerDetail({ phone: "973589637" });
    const values = toCustomerFormValues(old);
    const current = customerDetail({ phone: "0973589637" });

    expect(values.phone).toBe("0973589637");
    expect(toUpdateCustomerDto(values, old)).toEqual({ revision: "rev-1", phone: "0973589637" });
    expect(toUpdateCustomerDto({ ...values, phone: "+84 973 589 637" }, current)).toEqual({
      revision: "rev-1"
    });
  });

  it("sends only the fields that were changed, so old data in other fields never blocks a save", () => {
    const customer = customerDetail({ phone: "12345", studentIdCard: "SV1" });
    const values = toCustomerFormValues(customer);

    expect(toUpdateCustomerDto(values, customer)).toEqual({ revision: "rev-1" });
    expect(hasCustomerChanges(toUpdateCustomerDto(values, customer))).toBe(false);
    expect(
      toUpdateCustomerDto(
        { ...values, address: "  Huế ", studentIdCard: " ", birthDay: dayjs("2005-06-16") },
        customer
      )
    ).toEqual({
      revision: "rev-1",
      address: "Huế",
      studentIdCard: null,
      birthDay: "2005-06-16"
    });
  });
});

describe("sex", () => {
  it("is preselected as male only for a new customer", () => {
    expect(toCustomerFormValues(null).sex).toBe(true);
  });

  it.each([null, true, false])(
    "of an existing customer stays %s when another field is saved",
    (sex) => {
      const customer = customerDetail({ sex });
      const values = toCustomerFormValues(customer);

      expect(values.sex).toBe(sex);
      expect(toUpdateCustomerDto({ ...values, address: "Đà Nẵng" }, customer)).toEqual({
        revision: customer.revision,
        address: "Đà Nẵng"
      });
    }
  );
});

describe("CRM synchronisation texts", () => {
  const sync = (overrides: Partial<CustomerSync>): CustomerSync => ({
    ...customerDetail().sync,
    ...overrides
  });
  const log = (outcome: string, detail: string | null): CustomerSyncLogItem => ({
    id: 1,
    direction: "TO_CRM",
    outcome,
    detail,
    attempt: 1,
    actorName: null,
    createdAt: "2026-12-16T03:00:00.000Z"
  });

  it("says what to do, and nothing when there is nothing to do", () => {
    expect(describeSync(sync({}))).toBeNull();
    expect(describeSync(sync({ status: "NEEDS_ATTENTION", errorCode: "PHONE_IN_USE" }))).toContain(
      "Số điện thoại đang thuộc khách hàng khác"
    );
    expect(describeSync(sync({ errorCode: "TOO_LONG", errorField: "address" }))).toBe(
      "CRM không nhận địa chỉ của khách hàng này."
    );
    expect(describeSync(sync({ warning: "CARD_CODE_MISMATCH" }))).toContain("Mã thẻ trên CRM khác");
    expect(describeSync(sync({ status: "NOT_SYNCED" }))).toContain("Hệ thống tự gửi");
    expect(describeSync(sync({ status: "NOT_SYNCED", state: "NOT_APPLICABLE" }))).toBe(
      "Chưa có hạng nên chưa gửi sang CRM. Không cần xử lý."
    );
  });

  it("never shows a technical code to staff", () => {
    const rows = [
      log("CONFLICT", "PHONE_IN_USE phone"),
      log("RETRY", "CRM_UNREACHABLE"),
      log("CONFLICT", "CRM_HTTP_400"),
      log("TIER_MISMATCH", "CARD_CODE_DIFFERS: NCC VIP, CRM MEMBER"),
      log("TIER_CHANGED", "MEMBER → VIP"),
      log("SOMETHING_NEW", "NEW_CODE")
    ].map(describeSyncLog);

    expect(rows.map(({ label }) => label)).toEqual([
      "CRM chưa nhận",
      "Chưa gửi được",
      "CRM chưa nhận",
      "Chưa cập nhật được hạng",
      "Đổi hạng theo CRM",
      "Đồng bộ"
    ]);
    expect(rows[3].detail).toBe("Mã thẻ trên CRM khác NCC. NCC VIP, CRM MEMBER");
    expect(rows.map(({ detail }) => detail).join(" ")).not.toMatch(/[A-Z]+_[A-Z0-9_]+/);
  });
});

describe("Đồng bộ lại", () => {
  const result = (change: Partial<CustomerResyncResult> = {}): CustomerResyncResult => ({
    profile: "SYNCED",
    profileErrorCode: null,
    loyalty: "UPDATED",
    crmTierCode: "VVIP",
    completed: true,
    ...change
  });

  it.each([
    [result(), "success", "Đã đồng bộ thông tin khách hàng. Đã đồng bộ hạng thành viên VVIP."],
    [
      result({ loyalty: "AGREED", crmTierCode: "VIP" }),
      "success",
      "Đã đồng bộ thông tin khách hàng. Hạng thành viên VIP đã khớp với CRM."
    ],
    [
      result({ loyalty: "SHADOW" }),
      "warning",
      "Đã đồng bộ thông tin khách hàng. Hệ thống đang chạy thử đồng bộ hạng, chưa cập nhật hạng thành viên theo CRM."
    ],
    [
      result({ loyalty: "MISMATCH" }),
      "warning",
      "Đã đồng bộ thông tin khách hàng. Chưa cập nhật được hạng thành viên vì thông tin khách trên CRM cần kiểm tra lại."
    ],
    [
      result({ loyalty: "NOT_READY", crmTierCode: null }),
      "warning",
      "Đã đồng bộ thông tin khách hàng. CRM chưa sẵn sàng đồng bộ hạng thành viên."
    ],
    [
      result({ loyalty: "OFF", crmTierCode: null }),
      "warning",
      "Đã đồng bộ thông tin khách hàng. Hệ thống chưa bật đồng bộ hạng thành viên từ CRM."
    ],
    [
      result({
        profile: "FAILED",
        profileErrorCode: "CRM_UNREACHABLE",
        loyalty: "FAILED",
        crmTierCode: null
      }),
      "error",
      "Không thể kết nối CRM. Vui lòng thử lại."
    ],
    [
      result({ profile: "FAILED", profileErrorCode: "CRM_UNREACHABLE" }),
      "warning",
      "Không thể kết nối CRM. Vui lòng thử lại. Đã đồng bộ hạng thành viên VVIP."
    ],
    [
      result({ loyalty: "FAILED", crmTierCode: null }),
      "warning",
      "Đã đồng bộ thông tin khách hàng. Không thể kết nối CRM. Vui lòng thử lại."
    ],
    [
      result({
        profile: "REJECTED",
        profileErrorCode: "PHONE_IN_USE",
        loyalty: "NOT_IN_CRM",
        crmTierCode: null
      }),
      "warning",
      "Số điện thoại đang thuộc khách hàng khác trên CRM. CRM chưa có khách hàng này nên chưa đọc được hạng thành viên."
    ],
    [
      result({ profile: "IN_PROGRESS", loyalty: "BUSY", crmTierCode: null, completed: false }),
      "info",
      "Đang đồng bộ dữ liệu khách hàng."
    ],
    [
      result({ loyalty: "BUSY", crmTierCode: null, completed: false }),
      "info",
      "Đã đồng bộ thông tin khách hàng. Đang đồng bộ dữ liệu khách hàng."
    ]
  ])("%#: never says success before both ways are done", (input, type, content) => {
    expect(describeResync(input)).toEqual({ type, content });
  });

  it("shows a tier lowered by the CRM like any other change", () => {
    const log: CustomerSyncLogItem = {
      id: 1,
      direction: "FROM_CRM",
      outcome: "TIER_CHANGED",
      detail: "VIP → MEMBER",
      attempt: null,
      actorName: null,
      createdAt: "2026-12-20T03:00:00.000Z"
    };
    expect(describeSyncLog(log)).toEqual({ label: "Đổi hạng theo CRM", detail: "VIP → MEMBER" });
  });

  it("names the customer in the list, and works with a backend that only queues", () => {
    expect(describeResync(result(), "Nguyễn Văn An").content).toMatch(/^Nguyễn Văn An: Đã đồng bộ/);
    expect(describeResync(undefined)).toEqual({
      type: "info",
      content: "Đã gửi yêu cầu đồng bộ lại."
    });
  });

  it("never shows a technical word to staff", () => {
    const statuses = [
      "UPDATED",
      "AGREED",
      "SHADOW",
      "MISMATCH",
      "RESENT",
      "OFF",
      "NOT_READY",
      "NOT_IN_CRM",
      "BUSY",
      "FAILED"
    ] as const;
    const profiles = ["SYNCED", "IN_PROGRESS", "REJECTED", "INCOMPLETE", "FAILED"] as const;
    for (const loyalty of statuses)
      for (const profile of profiles)
        for (const profileErrorCode of [
          null,
          "MISSING_PHONE",
          "CRM_UNAUTHORIZED",
          "SOMETHING_NEW"
        ]) {
          const { content } = describeResync(
            result({ loyalty, profile, profileErrorCode, crmTierCode: "VIP" })
          );
          expect(content).not.toMatch(
            /[A-Z]{2,}_[A-Z_]+|NO_BASELINE|shadow|CRM_LOYALTY|feature|flag/
          );
        }
  });
});

describe("classifyCustomerError", () => {
  const failure = (status: number, data: unknown) =>
    new AxiosError("Request failed", "ERR", undefined, {}, {
      status,
      data
    } as AxiosResponse);

  it("keeps the Vietnamese sentence, the field and the other customer of a business refusal", () => {
    const error = failure(409, {
      code: "CUSTOMER_PHONE_IN_USE",
      message: "Số điện thoại này đã có khách hàng sử dụng.",
      details: { field: "phone", customerId: 7 }
    });
    expect(classifyCustomerError(error, "Lỗi")).toEqual({
      kind: "contactInUse",
      message: "Số điện thoại này đã có khách hàng sử dụng.",
      field: "phone",
      customerId: 7
    });
  });

  it.each([
    [404, {}, "unsupported", "Máy chủ đang kết nối chưa có chức năng Quản lý khách hàng."],
    [422, { message: ["phone must be a string"] }, "invalid", "Có thông tin chưa hợp lệ"],
    [403, { message: "Forbidden" }, "permission", "Bạn không có quyền"],
    [500, { message: "Invalid object name 'dbo.X'" }, "other", "Không tải được"]
  ])("hides the server text of a %i without a business code", (status, data, kind, message) => {
    const actual = classifyCustomerError(failure(status, data), "Không tải được");
    expect(actual.kind).toBe(kind);
    expect(actual.message).toContain(message);
    expect(actual.message).not.toContain("dbo.X");
  });

  it("says when the server cannot be reached", () => {
    expect(classifyCustomerError(new AxiosError("Network Error"), "Không lưu được").kind).toBe(
      "network"
    );
  });
});
