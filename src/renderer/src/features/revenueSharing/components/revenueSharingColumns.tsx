import { formatMoney, formatNumber } from "@renderer/lib/utils";
import type {
  RevenueSharingAmounts,
  RevenueSharingFilmProps,
  RevenueSharingIssue
} from "@shared/types";
import { Tooltip } from "antd";

/**
 * Cột số vé và cột tiền của "Phân chia doanh thu": một khai báo cho cả bảng và Excel nội bộ. Giá trị lấy nguyên từ backend
 * (`revenue-sharing/by-film`), không tính lại ở đây; `null` = chưa xác định được, hiện "—".
 */
export type RevenueSharingAmountKey = Exclude<
  keyof RevenueSharingAmounts,
  "legacyTickets" | "configTickets"
>;

export interface RevenueSharingAmountColumn {
  key: RevenueSharingAmountKey;
  title: string;
  description: string;
  width: number;
}

const TOTAL_TICKETS: RevenueSharingAmountColumn = {
  key: "totalTickets",
  title: "Số vé",
  description: "Vé bán thành công. Không gồm vé đã hủy, vé mời và vé hợp đồng.",
  width: 80
};

const TOTAL_REVENUE: RevenueSharingAmountColumn = {
  key: "totalRevenue",
  title: "Tổng doanh thu",
  description: "Doanh thu bán vé, cộng lại khuyến mại CRM (như báo cáo doanh thu).",
  width: 135
};

/** Các cột trên màn hình, theo đúng thứ tự hiển thị. */
export const REVENUE_SHARING_AMOUNT_COLUMNS: RevenueSharingAmountColumn[] = [
  TOTAL_TICKETS,
  TOTAL_REVENUE,
  {
    key: "allocatedSurcharge",
    title: "Phụ thu",
    description:
      "Phụ thu loại ghế, phiên bản, phim dài NCC giữ, sau phần giảm giá hai bên cùng chịu. " +
      "Không chia cho chủ phim. Vé giá cũ không tách phụ thu.",
    width: 105
  },
  {
    key: "shareableRevenue",
    title: "Doanh thu căn cứ chia",
    description:
      "Giá vé cơ bản sau phần giảm giá hai bên cùng chịu. Khuyến mại và voucher giấy không làm giảm. " +
      "Vé giá cũ: tổng doanh thu như trước đây.",
    width: 180
  },
  {
    key: "sharedRevenue",
    title: "Doanh thu chủ phim",
    description: "Doanh thu căn cứ chia × tỷ lệ chia của từng giai đoạn.",
    width: 165
  },
  {
    key: "nccRevenue",
    title: "Doanh thu NCC",
    description:
      "Phần NCC được phân bổ: doanh thu căn cứ chia − doanh thu chủ phim + phụ thu, chưa trừ khuyến mại.",
    width: 135
  },
  {
    key: "promotionDiscount",
    title: "KM NCC chịu",
    description:
      "Khuyến mại NCC chịu toàn bộ, không trừ vào phần chủ phim: chiến dịch, voucher khuyến mại, đổi điểm.",
    width: 125
  },
  {
    key: "nccActualRevenue",
    title: "NCC thực nhận",
    description:
      "Doanh thu NCC − khuyến mại NCC chịu. Doanh thu chủ phim + NCC thực nhận = doanh thu thực tế của vé.",
    width: 135
  }
];

/** Excel nội bộ có thêm doanh thu thực tế để đối soát, ngay sau "Tổng doanh thu". */
export const REVENUE_SHARING_EXCEL_COLUMNS: RevenueSharingAmountColumn[] = [
  TOTAL_TICKETS,
  TOTAL_REVENUE,
  {
    key: "netRevenue",
    title: "Doanh thu thực tế",
    description: "Số tiền thực thu của vé, gồm phần trả bằng voucher giấy.",
    width: 145
  },
  ...REVENUE_SHARING_AMOUNT_COLUMNS.slice(2)
];

/** Số của ô; `null` = để trống ("—"): chưa xác định, hoặc cột Phụ thu khi mọi vé đều theo giá cũ. */
export const getRevenueSharingValue = (
  row: RevenueSharingAmounts,
  key: RevenueSharingAmountKey
): number | null =>
  key === "allocatedSurcharge" && row[key] === 0 && row.legacyTickets > 0 && row.configTickets === 0
    ? null
    : row[key];

/** Ghi chú của ô Phụ thu khi có vé giá cũ; không có ghi chú khi mọi vé đã tách phụ thu. */
export const getLegacyTicketNote = (row: RevenueSharingAmounts): string | undefined =>
  row.legacyTickets > 0 && row.allocatedSurcharge !== null
    ? `${formatNumber(row.legacyTickets)} vé theo giá cũ, không tách phụ thu.`
    : undefined;

export const renderRevenueSharingAmount = (
  row: RevenueSharingAmounts,
  key: RevenueSharingAmountKey
) => {
  const value = getRevenueSharingValue(row, key);
  if (key === "totalTickets") return formatNumber(row.totalTickets);

  const text = value === null ? "—" : formatMoney(value);
  const note = key === "allocatedSurcharge" ? getLegacyTicketNote(row) : undefined;
  if (!note) return text;

  return (
    <Tooltip title={note}>
      <span className="cursor-help">
        {text}
        {value !== null && <span className="text-amber-600">*</span>}
      </span>
    </Tooltip>
  );
};

export const getBlockingIssues = (
  film: Pick<RevenueSharingFilmProps, "issues">
): RevenueSharingIssue[] => film.issues.filter((issue) => issue.severity === "BLOCKING");
