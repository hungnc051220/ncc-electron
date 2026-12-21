import { describe, expect, it } from "vitest";
import { parseRoleIds, sameRoleIds } from "./userRoleIds";

describe("parseRoleIds", () => {
  it("đọc chuỗi id nhóm của backend thành mảng số", () => {
    expect(parseRoleIds("1,3")).toEqual([1, 3]);
    expect(parseRoleIds(" 1 , 3 ,")).toEqual([1, 3]);
  });

  it("chuỗi rỗng hoặc không có giá trị → mảng rỗng (không sinh nhóm 0)", () => {
    expect(parseRoleIds("")).toEqual([]);
    expect(parseRoleIds(null)).toEqual([]);
    expect(parseRoleIds(undefined)).toEqual([]);
  });

  it("bỏ giá trị không phải id nhóm hợp lệ", () => {
    expect(parseRoleIds("a,0,-2,4.5,7")).toEqual([7]);
  });
});

describe("sameRoleIds", () => {
  it("so sánh theo tập hợp, không phụ thuộc thứ tự hay phần tử lặp", () => {
    expect(sameRoleIds([1, 3], [3, 1])).toBe(true);
    expect(sameRoleIds([1, 3, 3], [3, 1])).toBe(true);
    expect(sameRoleIds([], [])).toBe(true);
  });

  it("khác nhau khi thêm, bớt hoặc thay nhóm", () => {
    expect(sameRoleIds([3], [1, 3])).toBe(false);
    expect(sameRoleIds([1, 3, 7], [1, 3])).toBe(false);
    expect(sameRoleIds([1, 7], [1, 3])).toBe(false);
  });
});
