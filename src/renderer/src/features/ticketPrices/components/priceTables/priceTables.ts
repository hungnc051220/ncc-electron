// Bảng giá của tab "Giá vé thường": bảng giá mới (giá cơ bản + Cấu hình phụ thu vé, dùng lâu dài) và bảng giá cũ (chỉ giữ
// cho giai đoạn chuyển giao, dữ liệu lịch sử). Backend vẫn quản lý theo phiên bản bảng giá và TỰ chọn chính sách theo
// ngày suất chiếu; màn hình chỉ chọn bảng để XEM / SỬA giá. Hai bảng được xác định từ metadata của API (cơ chế giá, ngày
// hiệu lực), không theo Id hay tên; dữ liệu bất thường thì không tự chọn để tránh sửa nhầm bảng.
import type { PriceTableRef, PricingVersionList, PricingVersionProps } from "@shared/types";

/** Bảng đang xem trên giao diện: "current" = bảng giá mới (mặc định), "legacy" = bảng giá cũ. */
export type PriceTableView = "current" | "legacy";

export interface PriceTables {
  /** Bảng giá mới; null khi chưa khởi tạo hoặc dữ liệu không hợp lệ. */
  current: PricingVersionProps | null;
  /** Bảng giá cũ; null khi dữ liệu không hợp lệ. */
  legacy: PricingVersionProps | null;
  /** Dữ liệu bảng giá bất thường (màn hình không tự chọn bảng); null khi bình thường. */
  problem: string | null;
}

export interface PriceTableNotice {
  key: string;
  type: "error" | "warning" | "info";
  text: string;
}

/** "2027-01-01" → "01/01/2027". */
export const formatBusinessDate = (date: string | null | undefined) =>
  date ? date.split("-").reverse().join("/") : "";

/** Nhãn hiển thị của một bảng giá (không dùng tên phiên bản hay thuật ngữ kỹ thuật). */
export const priceTableLabel = (table: Pick<PriceTableRef, "priceMechanism"> | null | undefined) =>
  table?.priceMechanism === "CONFIG" ? "Bảng giá mới" : "Bảng giá cũ";

/**
 * Bảng giá mới = phiên bản duy nhất có cơ chế giá cơ bản + phụ thu (có ngày áp dụng); bảng giá cũ = phiên bản duy nhất
 * có cơ chế giá cũ, bắt đầu trước bảng giá mới. Nhiều hơn một bảng cùng loại, thiếu ngày hoặc sai thứ tự ngày: báo lỗi,
 * không chọn bảng nào của loại đó.
 */
export const resolvePriceTables = (versions: PricingVersionProps[] | undefined): PriceTables => {
  const list = versions ?? [];
  const newTables = list.filter((version) => version.priceMechanism === "CONFIG");
  const oldTables = list.filter((version) => version.priceMechanism === "LEGACY");
  const problems: string[] = [];
  let current = newTables.length === 1 ? newTables[0] : null;
  let legacy = oldTables.length === 1 ? oldTables[0] : null;
  if (newTables.length > 1) {
    const dates = newTables.map((table) => formatBusinessDate(table.effectiveFrom)).join(", ");
    problems.push(`có ${newTables.length} bảng giá mới (áp dụng từ ${dates})`);
  }
  if (oldTables.length !== 1) {
    problems.push(oldTables.length ? `có ${oldTables.length} bảng giá cũ` : "không có bảng giá cũ");
  }
  if (current && !current.effectiveFrom) {
    problems.push("bảng giá mới chưa có ngày áp dụng");
    current = null;
  }
  if (
    current?.effectiveFrom &&
    legacy?.effectiveFrom &&
    legacy.effectiveFrom >= current.effectiveFrom
  ) {
    problems.push("bảng giá cũ bắt đầu sau bảng giá mới");
    current = null;
    legacy = null;
  }
  return {
    current,
    legacy,
    problem: problems.length
      ? `Dữ liệu bảng giá không như dự kiến: ${problems.join("; ")}. Màn hình không tự chọn bảng giá để tránh sửa nhầm, vui lòng liên hệ quản trị hệ thống.`
      : null
  };
};

/** Phạm vi áp dụng của bảng giá cũ (lấy từ dữ liệu backend, không cố định ngày trên giao diện). */
export const legacyRangeText = (tables: PriceTables): string =>
  tables.legacy?.effectiveTo
    ? `Áp dụng đến hết ${formatBusinessDate(tables.legacy.effectiveTo)}`
    : "Đang áp dụng (chưa có bảng giá mới)";

/** Diễn giải lỗi tương thích giữa bảng giá và Cấu hình phụ thu vé (mã từ backend) cho nhân viên NCC. */
const policyIssueText = (
  table: PricingVersionProps,
  tables: PriceTables,
  surcharge: PricingVersionList["surcharge"]
): string => {
  const issue = table.policyIssue as NonNullable<PricingVersionProps["policyIssue"]>;
  const from = formatBusinessDate(tables.current?.effectiveFrom);
  const surchargeFrom = formatBusinessDate(surcharge?.effectiveFrom);
  switch (issue.code) {
    case "SURCHARGE_DISABLED":
      return `Cấu hình phụ thu vé đang tắt: suất chiếu từ ${from} chưa xác nhận được giá (không dùng giá cơ bản thiếu phụ thu, không tự quay về giá cũ). Bật lại ở tab Cấu hình phụ thu vé.`;
    case "SURCHARGE_DATE_MISSING":
      return `Cấu hình phụ thu vé chưa có ngày bắt đầu áp dụng: chọn ngày ${from} ở tab Cấu hình phụ thu vé.`;
    case "SURCHARGE_STARTS_LATER":
      return `Ngày bắt đầu áp dụng phụ thu (${surchargeFrom}) khác ngày áp dụng bảng giá mới (${from}): suất chiếu trong khoảng lệch chưa xác nhận được giá. Sửa ở tab Cấu hình phụ thu vé.`;
    case "SURCHARGE_ON_LEGACY_TABLE":
      return `Phụ thu đang áp dụng từ ${surchargeFrom}, trước ngày áp dụng bảng giá mới: suất chiếu thuộc bảng giá cũ từ ngày đó chưa xác nhận được giá (tránh cộng phụ thu vào giá cũ). Sửa ở tab Cấu hình phụ thu vé.`;
    default:
      return issue.message;
  }
};

/**
 * Cảnh báo ngắn dưới thanh bảng giá: lệch giữa bảng giá và Cấu hình phụ thu vé (của bất kỳ bảng nào, vì đều chặn xác
 * nhận giá) và bảng giá mới còn thiếu ô giá.
 */
export const priceTableNotices = (
  view: PriceTableView,
  tables: PriceTables,
  surcharge: PricingVersionList["surcharge"]
): PriceTableNotice[] => {
  const notices: PriceTableNotice[] = [];
  for (const table of [tables.current, tables.legacy]) {
    if (table?.policyIssue) {
      notices.push({
        key: `policy-${table.id}`,
        type: "error",
        text: policyIssueText(table, tables, surcharge)
      });
    }
  }
  if (view === "current" && tables.current && tables.current.missingCellCount > 0) {
    notices.push({
      key: "missing-cells",
      type: "warning",
      text: `Bảng giá mới còn thiếu ${tables.current.missingCellCount} mức giá: suất chiếu từ ${formatBusinessDate(tables.current.effectiveFrom)} cần các mức giá này chưa xác nhận được giá. Bấm vào ô trống hoặc nút Thêm giá vé để nhập.`
    });
  }
  return notices;
};

export interface SurchargeDateHint {
  type: "info" | "warning";
  message: string;
  /** Ngày áp dụng của bảng giá mới để chọn nhanh. */
  suggest?: string;
}

/**
 * Liên kết "Ngày bắt đầu áp dụng" của Cấu hình phụ thu vé với ngày áp dụng của bảng giá mới (hai ngày phải trùng nhau,
 * nếu không backend chặn xác nhận giá các suất trong khoảng lệch); tắt phụ thu khi đã có bảng giá mới cũng bị chặn.
 */
export const surchargeDateHint = (params: {
  isEnabled: boolean;
  effectiveFrom: string | null;
  tables: PriceTables;
}): SurchargeDateHint | null => {
  const { current, problem } = params.tables;
  const from = current?.effectiveFrom ?? null;
  if (!params.isEnabled) {
    return from
      ? {
          type: "warning",
          message: `Bảng giá mới áp dụng từ ${formatBusinessDate(from)}: khi tắt phụ thu, suất chiếu từ ngày đó bị chặn xác nhận giá (không dùng giá cơ bản thiếu phụ thu, không tự quay về giá cũ).`
        }
      : null;
  }
  if (!from) {
    return {
      type: "warning",
      message:
        problem ??
        "Chưa có bảng giá mới (giá cơ bản). Suất chiếu từ ngày bắt đầu áp dụng phụ thu vẫn thuộc bảng giá cũ nên bị chặn xác nhận giá (tránh cộng phụ thu vào giá cũ). Liên hệ quản trị hệ thống để khởi tạo bảng giá mới."
    };
  }
  if (params.effectiveFrom === from) return null;
  return {
    type: "warning",
    message: `Bảng giá mới áp dụng từ ${formatBusinessDate(from)}: ngày bắt đầu áp dụng phụ thu phải trùng ngày này.`,
    suggest: from
  };
};

/** Lỗi chặn lưu: đang bật phụ thu với ngày khác ngày áp dụng của bảng giá mới. */
export const surchargeDateMismatchError = (params: {
  isEnabled: boolean;
  effectiveFrom: string | null;
  tables: PriceTables;
}): string | null => {
  const from = params.tables.current?.effectiveFrom;
  if (!params.isEnabled || !from || !params.effectiveFrom || params.effectiveFrom === from)
    return null;
  return `Phải trùng ngày áp dụng bảng giá mới (${formatBusinessDate(from)})`;
};
