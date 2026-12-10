import type { PartnerCredential, PermissionAction } from "@shared/types";
import { AxiosError, AxiosHeaders } from "axios";
import dayjs from "dayjs";
import { describe, expect, it } from "vitest";
import {
  classifyPartnerError,
  countUsableCredentials,
  formatPartnerDateTime,
  formatTokenTtl,
  getCredentialActions,
  getCredentialState,
  getPartnerStatusChanges,
  isStalePartnerError,
  isTransactionRangeValid,
  isValidAllowlistEntry,
  maskSecretHint,
  normalizePartnerCode,
  parseAllowlistInput,
  resolvePartnerPermissions,
  toCreatePartnerDto,
  toTransactionWindow,
  toUpdatePartnerDto,
  validateAllowlistInput,
  validatePartnerCode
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
  clientId: "ncc_sbx_zalopay_3f9a12bc",
  secretHint: "x9Qa",
  status: "ACTIVE",
  usable: true,
  allowedIps: [],
  expiresAt: null,
  replacedById: null,
  note: null,
  lastTokenIssuedAt: null,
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

  it("does not give credential rights from the partners key", () => {
    const permissions = resolvePartnerPermissions(
      grants({ partners: ["access", "list", "view", "create", "update", "approve"] })
    );

    expect(permissions.canApprove).toBe(true);
    expect(permissions.credentials.canView).toBe(false);
  });
});

describe("partner status changes", () => {
  it("follows the backend transition table", () => {
    expect(getPartnerStatusChanges("PENDING_INTEGRATION").map((change) => change.target)).toEqual([
      "ACTIVE"
    ]);
    expect(getPartnerStatusChanges("ACTIVE")).toEqual([
      expect.objectContaining({ kind: "suspend", target: "SUSPENDED", reasonRequired: true })
    ]);
    expect(getPartnerStatusChanges("SUSPENDED")).toEqual([
      expect.objectContaining({ kind: "resume", target: "ACTIVE" })
    ]);
  });
});

describe("partner form", () => {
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

  it("sends every information field, blanks as null (backend overwrites omitted fields)", () => {
    const values = {
      code: "zalopay",
      name: " ZaloPay ",
      contactName: "  ",
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: undefined,
      note: ""
    };

    expect(toCreatePartnerDto(values)).toEqual({
      code: "ZALOPAY",
      name: "ZaloPay",
      contactName: null,
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: null,
      note: null
    });
    expect(toUpdatePartnerDto(values, 4)).toEqual({
      version: 4,
      name: "ZaloPay",
      contactName: null,
      contactEmail: "tech@zalopay.example.vn",
      contactPhone: null,
      note: null
    });
  });
});

describe("partner credentials", () => {
  it("derives the credential state", () => {
    expect(getCredentialState(credential())).toBe("active");
    expect(
      getCredentialState(
        credential({ replacedById: 32, expiresAt: "2026-12-11T09:00:00+07:00", usable: true })
      )
    ).toBe("grace");
    expect(
      getCredentialState(credential({ usable: false, expiresAt: "2026-12-09T09:00:00+07:00" }))
    ).toBe("expired");
    expect(getCredentialState(credential({ status: "REVOKED", usable: false }))).toBe("revoked");
  });

  it("allows rotation only for an active credential of this server's environment", () => {
    expect(getCredentialActions(credential(), "SANDBOX")).toEqual({
      canRotate: true,
      canEditIps: true,
      canRevoke: true
    });
    expect(getCredentialActions(credential(), "PRODUCTION").canRotate).toBe(false);
    expect(
      getCredentialActions(
        credential({ replacedById: 32, expiresAt: "2026-12-11T09:00:00+07:00" }),
        "SANDBOX"
      )
    ).toEqual({ canRotate: false, canEditIps: true, canRevoke: true });
    expect(
      getCredentialActions(credential({ status: "REVOKED", usable: false }), "SANDBOX")
    ).toEqual({ canRotate: false, canEditIps: false, canRevoke: false });
  });

  it("counts usable credentials per environment (limit 2)", () => {
    const items = [
      credential(),
      credential({ id: 32, usable: false }),
      credential({ id: 33, environment: "PRODUCTION" })
    ];

    expect(countUsableCredentials(items, "SANDBOX")).toBe(1);
    expect(countUsableCredentials(items, "PRODUCTION")).toBe(1);
    expect(countUsableCredentials(items, null)).toBe(0);
  });

  it("only shows the last 4 characters of the secret", () => {
    expect(maskSecretHint("x9Qa")).toBe("••••x9Qa");
  });
});

describe("partner IP allowlist", () => {
  it("accepts IPv4, IPv4 CIDR /8–/32 and IPv6", () => {
    expect(isValidAllowlistEntry("203.0.113.10")).toBe(true);
    expect(isValidAllowlistEntry("198.51.100.0/24")).toBe(true);
    expect(isValidAllowlistEntry("10.0.0.0/8")).toBe(true);
    expect(isValidAllowlistEntry("2001:db8::1")).toBe(true);
    expect(isValidAllowlistEntry("10.0.0.0/7")).toBe(false);
    expect(isValidAllowlistEntry("0.0.0.0/0")).toBe(false);
    expect(isValidAllowlistEntry("256.1.1.1")).toBe(false);
    expect(isValidAllowlistEntry("2001:db8::/32")).toBe(false);
    expect(isValidAllowlistEntry("partner.example.com")).toBe(false);
  });

  it("parses one entry per line (also commas), dedupes and reports invalid entries", () => {
    expect(parseAllowlistInput("203.0.113.10\n203.0.113.10, 2001:DB8::1;\n")).toEqual({
      entries: ["203.0.113.10", "2001:db8::1"],
      invalid: [],
      tooMany: false
    });
    expect(validateAllowlistInput("203.0.113.10\nabc")).toContain("Không hợp lệ: abc");
    expect(validateAllowlistInput("")).toBeNull();
    const many = Array.from({ length: 21 }, (_, index) => `203.0.113.${index + 1}`).join("\n");
    expect(validateAllowlistInput(many)).toBe("Tối đa 20 địa chỉ IP");
  });
});

describe("partner dates", () => {
  it("formats backend timestamps in Vietnam time", () => {
    expect(formatPartnerDateTime("2026-12-10T02:05:00Z")).toBe("09:05 10/12/2026");
    expect(formatPartnerDateTime("2026-12-10T09:05:07+07:00", { seconds: true })).toBe(
      "09:05:07 10/12/2026"
    );
    expect(formatPartnerDateTime(null)).toBe("—");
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

  it("formats the token lifetime", () => {
    expect(formatTokenTtl(3600)).toBe("60 phút");
    expect(formatTokenTtl(90)).toBe("90 giây");
    expect(formatTokenTtl(null)).toBe("—");
  });
});

describe("classifyPartnerError", () => {
  it("names the missing permission from the 403 details", () => {
    const error = apiError(403, {
      statusCode: 403,
      code: "PARTNER_PERMISSION_DENIED",
      message: "You do not have permission for this action.",
      details: { permissionKey: "partner_credentials", action: "create" }
    });

    expect(classifyPartnerError(error, "Không cấp được")).toEqual({
      kind: "permission",
      message:
        "Bạn không có quyền “Thêm” của mục “Thông tin kết nối đại lý”. Liên hệ quản trị viên nếu cần."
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
        apiError(422, {
          code: "PARTNER_ALLOWED_IPS_INVALID",
          details: { entries: ["abc", "1.2.3.4/4"] }
        }),
        "Không lưu được"
      )
    ).toMatchObject({ kind: "allowedIpsInvalid", entries: ["abc", "1.2.3.4/4"] });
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
        apiError(503, { code: "PARTNER_ENVIRONMENT_NOT_CONFIGURED" }),
        "Không cấp được"
      ).message
    ).toContain("PARTNER_API_ENVIRONMENT");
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
