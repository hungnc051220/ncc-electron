import { describe, expect, it } from "vitest";
import { extractAuditImageUrls, isAuditImageUrl } from "./accessHistory.images";

describe("audit image detection", () => {
  it("detects a single image URL, ignoring query strings", () => {
    expect(extractAuditImageUrls("https://cdn.example/seat.png?v=2")).toEqual([
      "https://cdn.example/seat.png?v=2"
    ]);
    expect(isAuditImageUrl("data:image/png;base64,AAAA")).toBe(true);
  });

  it("detects JSON arrays of URLs or of objects with url (paper voucher images)", () => {
    expect(
      extractAuditImageUrls(
        '[{"url":"https://cdn.example/a.jpg","fileName":"a.jpg"},{"url":"https://cdn.example/b.webp"}]'
      )
    ).toEqual(["https://cdn.example/a.jpg", "https://cdn.example/b.webp"]);
    expect(extractAuditImageUrls('["https://cdn.example/a.jpg"]')).toEqual([
      "https://cdn.example/a.jpg"
    ]);
    expect(
      extractAuditImageUrls("https://cdn.example/a.jpg, https://cdn.example/b.png")
    ).toHaveLength(2);
  });

  it("keeps non-image values as text", () => {
    expect(extractAuditImageUrls("Đang bật")).toEqual([]);
    expect(extractAuditImageUrls("https://ncc.vn/lich-chieu")).toEqual([]);
    expect(extractAuditImageUrls("https://cdn.example/a.png ghi chú")).toEqual([]);
    expect(extractAuditImageUrls('["https://cdn.example/a.png", 1]')).toEqual([
      "https://cdn.example/a.png"
    ]);
    expect(extractAuditImageUrls("[không phải json")).toEqual([]);
    expect(extractAuditImageUrls("")).toEqual([]);
  });
});
