import type { PartnerCredential, PermissionAction } from "@shared/types";
import { AxiosError, AxiosHeaders } from "axios";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
  classifyPartnerError,
  countUsableCredentials,
  formatClockSkew,
  formatPartnerByline,
  formatPartnerDateTime,
  getCredentialActions,
  getPartnerStatusChanges,
  getUnavailableMessage,
  isCredentialExpiryAllowed,
  isStalePartnerError,
  isTransactionRangeValid,
  isValidWhitelistEntry,
  normalizeIp,
  normalizeLicensedDomains,
  normalizePartnerCode,
  parseWhitelistInput,
  partnerLockImpactText,
  resolvePartnerPermissions,
  toCreatePartnerDto,
  toCredentialExpiry,
  toTransactionWindow,
  toUpdatePartnerDto,
  toUpdateSecurityDto,
  validateLicensedDomains,
  validatePartnerCode,
  validateWhitelistInput
} from "./partner.utils";

const apiError = (status: number, data: unknown) =>
  new AxiosError("Request failed", "ERR_BAD_REQUEST", undefined, undefined, {
    status,
    statusText: "",
    headers: {},
    config: { headers: new AxiosHeaders() },
    data
  });

const grants =
  (grantsByKey: Record<string, PermissionAction[]>) => (key: string, action: PermissionAction) =>
    grantsByKey[key]?.includes(action) ?? false;

const credential = (overrides: Partial<PartnerCredential> = {}): PartnerCredential => ({
  id: 31,
  environment: "SANDBOX",
  apiKey: "ncc_sbx_zalopay_3f9a12bc",
  secretHint: "x9Qa",
  status: "ACTIVE",
  state: "ACTIVE",
  usable: true,
  expiresAt: null,
  replacedById: null,
  note: null,
  lastUsedAt: null,
  lastUsedIp: null,
  createdAt: "2026-12-10T09:00:00+07:00",
  createdBy: "admin",
  revokedAt: null,
  revokedBy: null,
  revokeReason: null,
  ...overrides
});

describe("partner permissions", () => {
  it("reads with any read action and maps credential actions", () => {
    const permissions = resolvePartnerPermissions(
      grants({ partners: ["list"], partner_credentials: ["view", "update"] })
    );

    expect(permissions).toMatchObject({
      canRead: true,
      canView: false,
      canCreate: false,
      canUpdate: false,
      canApprove: false,
      credentials: { canView: true, canIssue: false, canUpdate: true, canRevoke: false }
    });
  });

  it("fails closed without assignments", () => {
    const permissions = resolvePartnerPermissions(grants({}));

    expect(permissions.canRead).toBe(false);
    expect(Object.values(permissions.credentials).some(Boolean)).toBe(false);
  });

  it("does not give connection security rights from the partners key", () => {
    const permissions = resolvePartnerPermissions(
      grants({ partners: ["access", "list", "view", "create", "update", "approve"] })
    );

    expect(permissions.canApprove).toBe(true);
    expect(permissions.credentials).toEqual({
      canView: false,
      canIssue: false,
      canUpdate: false,
      canRevoke: false
    });
  });
});

describe("partner status changes", () => {
  it("follows the backend transition table with the new sale labels", () => {
    expect(getPartnerStatusChanges("PENDING_INTEGRATION")).toEqual([
      expect.objectContaining({ kind: "activate", target: "ACTIVE", label: "Kích hoạt" })
    ]);
    expect(getPartnerStatusChanges("ACTIVE")).toEqual([
      expect.objectContaining({
        kind: "suspend",
        target: "SUSPENDED",
        label: "Tạm dừng bán vé mới",
        reasonRequired: true
      })
    ]);
    expect(getPartnerStatusChanges("SUSPENDED")).toEqual([
      expect.objectContaining({ kind: "resume", target: "ACTIVE", label: "Tiếp tục bán vé mới" })
    ]);
  });
});

describe("partner general information", () => {
  it("normalizes and validates the permanent code", () => {
    expect(normalizePartnerCode(" zalo pay ")).toBe("ZALOPAY");
    expect(validatePartnerCode("ZALOPAY")).toBeNull();
    expect(validatePartnerCode("sample_2")).toBeNull();
    expect(validatePartnerCode("")).toBe("Vui lòng nhập mã đại lý");
    expect(validatePartnerCode("Z")).toBe("Mã đại lý dài 2–30 ký tự");
    expect(validatePartnerCode("2GO")).toBe("Mã đại lý phải bắt đầu bằng chữ cái (A–Z)");
    expect(validatePartnerCode("ZALO-PAY")).toContain("Mã chỉ gồm chữ in hoa");
    expect(validatePartnerCode("A".repeat(31))).toBe("Mã đại lý dài 2–30 ký tự");
  });

  it("sends every field (blanks as null, no domains as []); redistribution is off by default", () => {
    const values = {
      code: "zalopay",
      name: " ZaloPay ",
      contactName: "  ",
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: undefined,
      note: "",
      redistributionNote: "Không dùng khi tắt"
    };

    expect(toCreatePartnerDto(values)).toEqual({
      code: "ZALOPAY",
      name: "ZaloPay",
      contactName: null,
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: null,
      note: null,
      licensedDomains: [],
      redistributionAllowed: false,
      redistributionNote: null
    });
    expect(
      toUpdatePartnerDto(
        {
          ...values,
          licensedDomains: [" zalopay.vn ", "ZaloPay  iOS", "ZALOPAY.VN"],
          redistributionAllowed: true,
          redistributionNote: " Phụ lục 02/2026 "
        },
        4
      )
    ).toEqual({
      version: 4,
      name: "ZaloPay",
      contactName: null,
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: null,
      note: null,
      licensedDomains: ["zalopay.vn", "ZaloPay iOS"],
      redistributionAllowed: true,
      redistributionNote: "Phụ lục 02/2026"
    });
  });

  it("normalizes licensed domains like the backend (NFC, spaces, case-insensitive dedupe)", () => {
    expect(normalizeLicensedDomains(["  App   NCC ", "", "app ncc", "Cinéma"])).toEqual([
      "App NCC",
      "Cinéma"
    ]);
    expect(normalizeLicensedDomains(undefined)).toEqual([]);
  });

  it("limits licensed domains to 20 entries of 150 characters without control characters", () => {
    expect(validateLicensedDomains(["zalopay.vn"])).toBeNull();
    expect(validateLicensedDomains(Array.from({ length: 21 }, (_, i) => `d${i}.vn`))).toBe(
      "Tối đa 20 mục"
    );
    expect(validateLicensedDomains(["a".repeat(151)])).toBe(
      "Mỗi mục tối đa 150 ký tự (1 mục quá dài)"
    );
    expect(validateLicensedDomains(["zalo\u0007pay.vn"])).toBe("Có mục chứa ký tự điều khiển");
  });
});

describe("partner API keys", () => {
  it("rotates only an ACTIVE key of this server's environment; revokes any not revoked of that environment", () => {
    expect(getCredentialActions(credential(), "SANDBOX")).toEqual({
      canRotate: true,
      canRevoke: true
    });
    expect(getCredentialActions(credential(), "PRODUCTION")).toEqual({
      canRotate: false,
      canRevoke: false
    });
    expect(getCredentialActions(credential(), null)).toEqual({ canRotate: false, canRevoke: false });
    expect(
      getCredentialActions(
        credential({ state: "GRACE_PERIOD", replacedById: 32, expiresAt: "2026-12-11T09:00:00Z" }),
        "SANDBOX"
      )
    ).toEqual({ canRotate: false, canRevoke: true });
    expect(
      getCredentialActions(credential({ state: "EXPIRED", usable: false }), "SANDBOX")
    ).toEqual({ canRotate: false, canRevoke: true });
    expect(
      getCredentialActions(
        credential({ status: "REVOKED", state: "REVOKED", usable: false }),
        "SANDBOX"
      )
    ).toEqual({ canRotate: false, canRevoke: false });
  });

  it("counts usable keys per environment (limit 2)", () => {
    const items = [
      credential(),
      credential({ id: 32, usable: false }),
      credential({ id: 33, environment: "PRODUCTION" })
    ];

    expect(countUsableCredentials(items, "SANDBOX")).toBe(1);
    expect(countUsableCredentials(items, "PRODUCTION")).toBe(1);
    expect(countUsableCredentials(items, null)).toBe(0);
  });

  it("sends the end of the chosen day in Vietnam time, in the future and at most 730 days", () => {
    const now = dayjs("2026-12-10T10:00:00+07:00");

    expect(toCredentialExpiry(dayjs("2027-06-30"))).toBe("2027-06-30T23:59:59+07:00");
    expect(isCredentialExpiryAllowed(dayjs("2026-12-10"), now)).toBe(true);
    expect(isCredentialExpiryAllowed(dayjs("2026-12-09"), now)).toBe(false);
    // 730 × 24 giờ sau 10:00 10/12/2026 là 10:00 09/12/2028: 23:59:59 ngày 08/12/2028 còn trong hạn.
    expect(isCredentialExpiryAllowed(dayjs("2028-12-08"), now)).toBe(true);
    expect(isCredentialExpiryAllowed(dayjs("2028-12-09"), now)).toBe(false);
  });
});

describe("partner IP Whitelist", () => {
  it("accepts IPv4 / IPv6 addresses and CIDR IPv4 /16–/32, IPv6 /48–/128", () => {
    for (const entry of [
      "203.0.113.10",
      "198.51.100.0/24",
      "10.1.0.0/16",
      "203.0.113.10/32",
      "2001:db8::1",
      "2001:db8::/48",
      "2001:db8::1/128",
      "::ffff:203.0.113.10"
    ])
      expect(isValidWhitelistEntry(entry), entry).toBe(true);
  });

  it("rejects wide ranges, the unspecified address, malformed entries and host names", () => {
    for (const entry of [
      "10.0.0.0/15",
      "10.0.0.0/8",
      "0.0.0.0",
      "0.0.0.0/16",
      "::",
      "::/48",
      "2001:db8::/47",
      "203.0.113.10/33",
      "2001:db8::/129",
      "256.1.1.1",
      "01.2.3.4",
      "203.0.113.10/2a",
      "203.0.113.10/24/1",
      "partner.example.com",
      ""
    ])
      expect(isValidWhitelistEntry(entry), entry).toBe(false);
  });

  it("normalizes case and IPv4-mapped IPv6 like the backend", () => {
    expect(normalizeIp(" 2001:DB8::1 ")).toBe("2001:db8::1");
    expect(normalizeIp("::FFFF:203.0.113.10")).toBe("203.0.113.10");
  });

  it("parses one entry per line (also commas / semicolons), dedupes and reports problems", () => {
    expect(parseWhitelistInput("203.0.113.10\n::ffff:203.0.113.10, 2001:DB8::1;\n")).toEqual({
      entries: ["203.0.113.10", "2001:db8::1"],
      invalid: [],
      tooMany: false
    });
    expect(validateWhitelistInput("203.0.113.10\nabc\n0.0.0.0")).toBe(
      "Không hợp lệ: abc, 0.0.0.0. Mỗi dòng một IPv4 / IPv6 hoặc dải CIDR (IPv4 /16–/32, IPv6 /48–/128)."
    );
    expect(validateWhitelistInput("")).toBeNull();
    const many = Array.from({ length: 21 }, (_, index) => `203.0.113.${index + 1}`).join("\n");
    expect(validateWhitelistInput(many)).toBe("Tối đa 20 mục");
  });
});

describe("partner connection security", () => {
  it("replaces the whole setting: note only when disabled, blank rate limit = server default", () => {
    expect(
      toUpdateSecurityDto(
        {
          ipWhitelistEnabled: true,
          allowedIps: "203.0.113.10\n2001:DB8::/48",
          ipWhitelistNote: "bỏ qua khi bật",
          rateLimitPerMinute: 300
        },
        5
      )
    ).toEqual({
      version: 5,
      ipWhitelistEnabled: true,
      allowedIps: ["203.0.113.10", "2001:db8::/48"],
      ipWhitelistNote: null,
      rateLimitPerMinute: 300
    });
    expect(
      toUpdateSecurityDto(
        {
          ipWhitelistEnabled: false,
          allowedIps: "203.0.113.10",
          ipWhitelistNote: " Đại lý dùng IP động, NCC duyệt 10/12 ",
          rateLimitPerMinute: null
        },
        6
      )
    ).toEqual({
      version: 6,
      ipWhitelistEnabled: false,
      allowedIps: ["203.0.113.10"],
      ipWhitelistNote: "Đại lý dùng IP động, NCC duyệt 10/12",
      rateLimitPerMinute: null
    });
  });

  it("states the lock impact verbatim with the pending order count", () => {
    expect(partnerLockImpactText(3)).toBe(
      "Mọi server từ chối request Partner API của đại lý chậm nhất sau 60 giây (thường ngay lập tức). Vé/đơn đã thanh toán KHÔNG bị huỷ, không hoàn tiền tự động. Hiện có 3 đơn đang giữ ghế: nếu khoá, đại lý không xác nhận được và các đơn này sẽ hết hạn theo thời gian giữ ghế. Khuyến nghị: Tạm dừng bán vé mới trước, chờ hết thời gian giữ ghế rồi mới khoá (trừ trường hợp khẩn cấp)."
    );
  });

  it("explains why Partner API is unavailable on this server", () => {
    // Backend cũ (trước ADR-29) còn trả "DISABLED": câu chung, không nhắc biến đã bỏ.
    expect(getUnavailableMessage("DISABLED")).toBe(
      "Partner API chưa sẵn sàng trên máy chủ này: đại lý chưa gọi được API."
    );
    expect(getUnavailableMessage("ENVIRONMENT_NOT_SET")).toContain("PARTNER_API_ENVIRONMENT");
    expect(getUnavailableMessage("ENCRYPTION_KEYS_INVALID")).toContain(
      "PARTNER_SECRET_ENCRYPTION_KEYS"
    );
    expect(getUnavailableMessage("TRUSTED_PROXIES_INVALID")).toContain("PARTNER_TRUSTED_PROXIES");
    expect(getUnavailableMessage("SOMETHING_NEW")).toBe(
      "Partner API chưa sẵn sàng trên máy chủ này: đại lý chưa gọi được API."
    );
  });
});

describe("partner dates", () => {
  it("formats backend timestamps in Vietnam time", () => {
    expect(formatPartnerDateTime("2026-12-10T02:05:00Z")).toBe("09:05 10/12/2026");
    expect(formatPartnerDateTime("2026-12-10T09:05:07+07:00", { seconds: true })).toBe(
      "09:05:07 10/12/2026"
    );
    expect(formatPartnerDateTime(null)).toBe("—");
    expect(formatPartnerByline("2026-12-10T02:05:00Z", "admin")).toBe("09:05 10/12/2026 · admin");
    expect(formatPartnerByline(null, "admin")).toBe("—");
  });

  it("turns calendar days into the backend [from, to) window with offset, max 31 days", () => {
    const start = dayjs("2026-12-01");
    const end = dayjs("2026-12-31");

    expect(toTransactionWindow(start, end)).toEqual({
      from: "2026-12-01T00:00:00+07:00",
      to: "2027-01-01T00:00:00+07:00"
    });
    expect(isTransactionRangeValid(start, end)).toBe(true);
    expect(isTransactionRangeValid(start, dayjs("2027-01-01"))).toBe(false);
    expect(isTransactionRangeValid(end, start)).toBe(false);
  });

  it("formats the allowed clock skew", () => {
    expect(formatClockSkew(300)).toBe("300 giây (5 phút)");
    expect(formatClockSkew(45)).toBe("45 giây");
    expect(formatClockSkew(null)).toBe("—");
  });
});

describe("classifyPartnerError", () => {
  it("names the missing permission from the 403 details", () => {
    const error = apiError(403, {
      statusCode: 403,
      code: "PARTNER_PERMISSION_DENIED",
      message: "You do not have permission for this action.",
      details: { permissionKey: "partner_credentials", action: "update" }
    });

    expect(classifyPartnerError(error, "Không khoá được")).toEqual({
      kind: "permission",
      message:
        "Bạn không có quyền “Sửa” của mục “Bảo mật kết nối đại lý”. Liên hệ quản trị viên nếu cần."
    });
  });

  it("maps business codes to Vietnamese messages and form fields", () => {
    const conflict = classifyPartnerError(
      apiError(409, { code: "PARTNER_VERSION_CONFLICT", message: "changed" }),
      "Không lưu được"
    );
    expect(conflict.kind).toBe("versionConflict");
    expect(conflict.message).toContain("tải lại");
    expect(isStalePartnerError(conflict)).toBe(true);

    expect(
      classifyPartnerError(apiError(409, { code: "PARTNER_CODE_EXISTS" }), "Không thêm được")
    ).toMatchObject({ kind: "codeExists", field: "code" });
    expect(
      classifyPartnerError(apiError(422, { code: "PARTNER_NAME_RESERVED" }), "Không thêm được")
    ).toMatchObject({ kind: "nameReserved", field: "name" });
    expect(
      classifyPartnerError(apiError(409, { code: "PARTNER_CREDENTIAL_LIMIT" }), "Không cấp được")
        .message
    ).toContain("thu hồi bớt");
    expect(
      classifyPartnerError(
        apiError(409, {
          code: "PARTNER_CREDENTIAL_ENVIRONMENT_MISMATCH",
          details: { environment: "PRODUCTION" }
        }),
        "Không thay được"
      ).message
    ).toContain("môi trường Production");
    expect(
      classifyPartnerError(apiError(503, { code: "PARTNER_SCHEMA_MISSING" }), "Không tải được").kind
    ).toBe("schemaMissing");
    expect(
      classifyPartnerError(
        apiError(503, { code: "PARTNER_ENCRYPTION_NOT_CONFIGURED" }),
        "Không cấp được"
      ).message
    ).toContain("PARTNER_SECRET_ENCRYPTION_KEYS");
    expect(
      classifyPartnerError(
        apiError(503, { code: "PARTNER_SECURITY_CACHE_UNAVAILABLE" }),
        "Không lưu được"
      ).message
    ).toContain("chưa áp dụng thay đổi nào");
  });

  it("lists the IP Whitelist entries the backend rejected under the IP field", () => {
    const error = classifyPartnerError(
      apiError(422, {
        code: "PARTNER_IP_WHITELIST_INVALID",
        details: { entries: ["abc", "10.0.0.0/8", "more than 20 entries"] }
      }),
      "Không lưu được"
    );

    expect(error).toMatchObject({
      kind: "ipWhitelistInvalid",
      field: "allowedIps",
      entries: ["abc", "10.0.0.0/8", "more than 20 entries"],
      message:
        "IP không hợp lệ: abc, 10.0.0.0/8. Tối đa 20 mục. Chấp nhận IPv4 / IPv6 hoặc dải CIDR (IPv4 /16–/32, IPv6 /48–/128)."
    });
  });

  it("shows rejected licensed domains readably under their field", () => {
    expect(
      classifyPartnerError(
        apiError(422, {
          code: "PARTNER_LICENSED_DOMAINS_INVALID",
          details: { entries: ["zalo\u0007pay.vn", " "] }
        }),
        "Không lưu được"
      )
    ).toMatchObject({
      kind: "licensedDomainsInvalid",
      field: "licensedDomains",
      message: "Mục không hợp lệ: “zalo�pay.vn”, (mục trống)."
    });
  });

  it("puts VALIDATION_ERROR with details.field under the right input", () => {
    expect(
      classifyPartnerError(
        apiError(422, { code: "VALIDATION_ERROR", details: { field: "ipWhitelistNote" } }),
        "Không lưu được"
      )
    ).toMatchObject({ kind: "validation", field: "ipWhitelistNote" });
    expect(
      classifyPartnerError(
        apiError(422, { code: "VALIDATION_ERROR", details: { field: "expiresAt" } }),
        "Không cấp được"
      ).message
    ).toBe("Ngày hết hạn phải sau thời điểm hiện tại và không quá 730 ngày.");
    expect(
      classifyPartnerError(
        apiError(422, { code: "VALIDATION_ERROR", details: { field: "redistributionNote" } }),
        "Không lưu được"
      )
    ).toMatchObject({ field: "redistributionNote" });
  });

  it("treats lock races as stale data", () => {
    const alreadyLocked = classifyPartnerError(
      apiError(409, { code: "PARTNER_ALREADY_LOCKED" }),
      "Không khoá được"
    );
    const notLocked = classifyPartnerError(
      apiError(409, { code: "PARTNER_NOT_LOCKED" }),
      "Không mở khoá được"
    );

    expect(alreadyLocked.message).toContain("đã bị khoá");
    expect(notLocked.message).toContain("không bị khoá");
    expect(isStalePartnerError(alreadyLocked)).toBe(true);
    expect(isStalePartnerError(notLocked)).toBe(true);
  });

  it("reports a backend without the partner module and hides raw 5xx messages", () => {
    expect(
      classifyPartnerError(apiError(404, { message: "Cannot GET" }), "Không tải được")
    ).toEqual(expect.objectContaining({ kind: "unsupported" }));
    const serverError = classifyPartnerError(
      apiError(500, { message: "Invalid object name 'dbo.PartnerCredential'" }),
      "Không tải được"
    );
    expect(serverError.kind).toBe("other");
    expect(serverError.message).not.toContain("dbo.");
    expect(classifyPartnerError(new AxiosError("Network Error"), "Không tải được").kind).toBe(
      "network"
    );
  });
});
