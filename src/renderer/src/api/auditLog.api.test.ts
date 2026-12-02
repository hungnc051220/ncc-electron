import { api } from "@renderer/api/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { auditLogApi } from "./auditLog.api";

describe("auditLogApi", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("includes userId 0 in the existing audit filter", async () => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: {
        data: [],
        pageCount: 0,
        totalCount: 0
      }
    });

    await auditLogApi.getAll({
      current: 1,
      pageSize: 20,
      userId: 0
    });

    const requestedUrl = getSpy.mock.calls[0][0];
    const query = new URL(requestedUrl, "https://ncc.local").searchParams;

    expect(requestedUrl).toContain("/pos/audit-log?");
    expect(JSON.parse(query.get("filter") ?? "{}")).toEqual({ userId: 0 });
    expect(query.get("current")).toBe("1");
    expect(query.get("pageSize")).toBe("20");
    expect(query.get("sort")).toBe("timestamp.desc");
  });
});

describe("auditLogApi model filter", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const requestFilter = async (model: string | string[]) => {
    const getSpy = vi.spyOn(api, "get").mockResolvedValue({
      data: { data: [], pageCount: 0, totalCount: 0 }
    });
    await auditLogApi.getAll({ current: 1, pageSize: 20, model });
    const query = new URL(getSpy.mock.calls[0][0], "https://ncc.local").searchParams;
    return JSON.parse(query.get("filter") ?? "{}");
  };

  it("uses `in` for grouped models and a plain value for a single model", async () => {
    expect(await requestFilter(["Customer", "User"])).toEqual({
      model: { in: ["Customer", "User"] }
    });
    expect(await requestFilter(["Film"])).toEqual({ model: "Film" });
    expect(await requestFilter("Film")).toEqual({ model: "Film" });
  });
});
