import { useReportRevenueByFilm } from "@renderer/hooks/reports/useReportRevenueByFilm";
import RefreshButton from "@renderer/components/RefreshButton";
import { filterEmptyValues, formatMoney, formatNumber } from "@renderer/lib/utils";
import FullHeightTabs from "@renderer/components/FullHeightTabs";
import type { PlanScreen, RevenuesByFilmProps, SurchargeReportAmounts } from "@shared/types";
import { Tooltip, type TabsProps } from "antd";
import { ColumnsType } from "antd/es/table";
import dayjs from "dayjs";
import { useMemo, useState } from "react";
import DateRangeRequiredEmptyState from "../DateRangeRequiredEmptyState";
import ExportRevenueExcelButton from "./ExportExcel";
import Filter from "./Filter";
import TabRevenue from "./TabRevenue";
import TabSummary from "./TabSummary";

export interface ValuesProps {
  userId?: number;
  userName?: string;
  manufacturerId?: number;
  manufacturerName?: string;
  filmId?: number;
  dateRange?: [string, string];
}
export type SummaryGroup = {
  off: Row[];
  on: Row[];
};

export type Row = {
  key: string;
  filmName: string;
  isSummary?: boolean;
  projectDate: string;
  projectTime: string;
  isOnline: boolean;
  pricesMap: Record<number, number>; // price -> quantity
  roomName: string;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  saleVietQr: number;
  /** Cột "SmartPOS": tiền thanh toán trên máy VNPay SmartPOS (thẻ hoặc QR). */
  saleSmartPos: number;
  actualSale: number;
  filmRowSpan?: number;
  dateRowSpan?: number;
  onlineRowSpan?: number;
  discountOffline: number;
  discountOnline: number;
  discountPartner: number;
  discountTotal: number;
  internalDiscountTotal: number;
  /** Số tờ voucher giấy (cột "Số lượng Voucher"). */
  paperVoucherQuantity: number;
  /** Mệnh giá voucher vượt giá trị đơn, không hoàn lại (cột "Tiền thừa Voucher"). */
  paperVoucherExcess: number;
  /** Phần đơn trả bằng voucher giấy: không phải cột, chỉ để tính "Thực nộp". */
  paperVoucherApplied: number;
  /** Cột "Phụ thu": phụ thu phân bổ NCC của các vé cơ chế mới đã phân bổ (backend tính). */
  allocatedSurcharge: number;
  /** Số vé cơ chế cũ (không tách phụ thu): không tính vào `allocatedSurcharge`. */
  surchargeLegacyQuantity: number;
  /** Số vé chưa xác định được phụ thu phân bổ (không tính vào `allocatedSurcharge`). */
  surchargeUnknownQuantity: number;
  /** Phần của số trên: vé có khuyến mại chưa có quy tắc phân bổ phụ thu. */
  surchargePendingDiscountQuantity: number;
  children?: Row[];
};

export type RevenueColumnMode = "default" | "user" | "manufacturer";

type PaperVoucherAmountSource = Pick<
  PlanScreen,
  "paperVoucherQuantity" | "paperVoucherExcess" | "paperVoucherApplied"
>;

/** Trường voucher giấy của báo cáo; backend cũ không trả thì coi như 0. */
export const getPaperVoucherReportAmounts = (source?: PaperVoucherAmountSource) => ({
  paperVoucherQuantity: source?.paperVoucherQuantity ?? 0,
  paperVoucherExcess: source?.paperVoucherExcess ?? 0,
  paperVoucherApplied: source?.paperVoucherApplied ?? 0
});

/** Hai cột voucher giấy (chỉ thêm đúng hai cột; `paperVoucherApplied` không hiển thị). */
export const PAPER_VOUCHER_COLUMN_TITLES = ["Số lượng Voucher", "Tiền thừa Voucher"] as const;

export const buildPaperVoucherColumns = <
  T extends Pick<Row, "paperVoucherQuantity" | "paperVoucherExcess">
>(): ColumnsType<T> => [
  {
    title: PAPER_VOUCHER_COLUMN_TITLES[0],
    key: "paperVoucherQuantity",
    dataIndex: "paperVoucherQuantity",
    width: 140,
    align: "right",
    render: (value?: number) => formatNumber(value ?? 0)
  },
  {
    title: PAPER_VOUCHER_COLUMN_TITLES[1],
    key: "paperVoucherExcess",
    dataIndex: "paperVoucherExcess",
    width: 150,
    align: "right",
    render: (value?: number) => formatMoney(value ?? 0)
  }
];

type SurchargeFields =
  | "allocatedSurcharge"
  | "surchargeLegacyQuantity"
  | "surchargeUnknownQuantity"
  | "surchargePendingDiscountQuantity";
type SurchargeAmounts = Pick<Row, SurchargeFields | "totalQuantity">;

export const SURCHARGE_COLUMN_TITLE = "Phụ thu";
export const SURCHARGE_COLUMN_TOOLTIP =
  "Phụ thu phân bổ NCC của các vé được ghi nhận doanh thu: phụ thu sau Discount (Thiết lập giảm giá, NCC và chủ phim " +
  "cùng chịu); Promotion (chiến dịch CRM, voucher khuyến mại, đổi điểm) do NCC chịu và voucher giấy không làm giảm. " +
  "Vé theo cơ chế cũ không tách phụ thu.";

/**
 * Trường "Phụ thu" (phụ thu phân bổ NCC) của báo cáo. Backend cũ không trả `allocatedSurcharge`: mọi vé tính
 * doanh thu coi là chưa xác định phụ thu (không hiển thị 0).
 */
export const getSurchargeReportAmounts = (
  source: SurchargeReportAmounts | undefined,
  totalQuantity: number
): Pick<Row, SurchargeFields> =>
  source?.allocatedSurcharge === undefined || source?.allocatedSurcharge === null
    ? {
        allocatedSurcharge: 0,
        surchargeLegacyQuantity: 0,
        surchargeUnknownQuantity: totalQuantity || 0,
        surchargePendingDiscountQuantity: 0
      }
    : {
        allocatedSurcharge: source.allocatedSurcharge,
        surchargeLegacyQuantity: source.surchargeLegacyQuantity ?? 0,
        surchargeUnknownQuantity: source.surchargeUnknownQuantity ?? 0,
        surchargePendingDiscountQuantity: source.surchargePendingDiscountQuantity ?? 0
      };

/**
 * Giá trị ô "Phụ thu": null khi không vé nào được phân bổ phụ thu (toàn vé cơ chế cũ hoặc chưa xác định: hiển thị
 * "—", Excel để trống), còn lại là phụ thu phân bổ NCC của các vé đã phân bổ (kèm cảnh báo khi còn vé khác).
 */
export const getSurchargeValue = (row: SurchargeAmounts): number | null => {
  const excludedQuantity = (row.surchargeLegacyQuantity ?? 0) + (row.surchargeUnknownQuantity ?? 0);
  const isNothingAllocated =
    excludedQuantity > 0 &&
    row.allocatedSurcharge === 0 &&
    excludedQuantity >= (row.totalQuantity || 0);
  return isNothingAllocated ? null : row.allocatedSurcharge;
};

/**
 * Ghi chú khi có vé không nằm trong số tiền (tooltip, ghi chú ô Excel): vé cơ chế cũ (không tách phụ thu), vé chưa
 * xác định (thiếu snapshot / không rõ cơ chế) và vé có khoản giảm chưa có quy tắc phân bổ.
 */
export const getSurchargeNote = (row: SurchargeAmounts): string | undefined => {
  const legacyQuantity = row.surchargeLegacyQuantity ?? 0;
  const unknownQuantity = row.surchargeUnknownQuantity ?? 0;
  if (legacyQuantity <= 0 && unknownQuantity <= 0) return undefined;
  const pendingQuantity = Math.min(row.surchargePendingDiscountQuantity ?? 0, unknownQuantity);
  const missingQuantity = unknownQuantity - pendingQuantity;
  const reasons = [
    legacyQuantity > 0
      ? `${formatNumber(legacyQuantity)} vé theo cơ chế cũ (suất định giá trước khi áp dụng tách phụ thu, không tách phụ thu)`
      : null,
    missingQuantity > 0
      ? `${formatNumber(missingQuantity)} vé chưa xác định được phụ thu (cơ chế mới nhưng thiếu snapshot hoặc ` +
        "không theo giá bảng, hoặc chưa xác định được cơ chế)"
      : null,
    pendingQuantity > 0
      ? `${formatNumber(pendingQuantity)} vé có khoản giảm chưa có quy tắc phân bổ phụ thu`
      : null
  ].filter(Boolean);
  return `Không tính vào phụ thu: ${reasons.join("; ")}.`;
};

export const renderSurcharge = (row: SurchargeAmounts) => {
  const value = getSurchargeValue(row);
  const note = getSurchargeNote(row);
  const text = value === null ? "—" : formatMoney(value);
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

/** Cột "Phụ thu": ngay trước "Tổng doanh thu sau KM" (lọc theo nhân viên: trước nhóm thanh toán). */
export const buildSurchargeColumn = <T extends SurchargeAmounts>(
  width = 130
): ColumnsType<T>[number] => ({
  title: (
    <Tooltip title={SURCHARGE_COLUMN_TOOLTIP}>
      <span className="cursor-help">{SURCHARGE_COLUMN_TITLE}</span>
    </Tooltip>
  ),
  key: "allocatedSurcharge",
  width,
  align: "right",
  render: (_: unknown, row: T) => renderSurcharge(row)
});

export const getRevenueColumnMode = (filterValues: ValuesProps): RevenueColumnMode => {
  if (filterValues.manufacturerId) {
    return "manufacturer";
  }

  if (filterValues.userId) {
    return "user";
  }

  return "default";
};

/**
 * "Thực nộp" = tiền mặt vật lý: doanh thu trừ tiền QR thực nhận, tiền thanh toán trên máy SmartPOS và phần đơn trả
 * bằng voucher giấy. Thiếu `saleSmartPos` / `paperVoucherApplied` (backend cũ) thì coi như 0.
 */
export const getActualRemittance = (
  row: Pick<Row, "actualSale" | "saleVietQr" | "saleVnPayQr"> & {
    saleSmartPos?: number;
    paperVoucherApplied?: number;
  }
) =>
  row.actualSale -
  row.saleVietQr -
  row.saleVnPayQr -
  (row.saleSmartPos ?? 0) -
  (row.paperVoucherApplied ?? 0);

/** Tiêu đề cột thanh toán trên máy VNPay SmartPOS (lọc theo nhân viên), cạnh VNPayQR / VietQR. */
export const SMART_POS_COLUMN_TITLE = "SmartPOS";

export const getTotalRevenue = (row: Pick<Row, "actualSale" | "discountTotal">) =>
  row.actualSale + row.discountTotal;

export const getTotalRevenueAfterDiscount = (row: Pick<Row, "actualSale">) => row.actualSale;

export const getTotalTicketAndContract = (
  row: Pick<Row, "totalQuantity" | "totalContractQuantity">
) => row.totalQuantity + row.totalContractQuantity;

/** Dòng phim (tổng của phim từ backend) kèm các dòng suất chiếu đã sắp xếp. */
export const buildRevenueByFilmRows = (revenuesByFilm: RevenuesByFilmProps[] = []): Row[] =>
  revenuesByFilm.map((film) => {
    const sortedScreens = [...film.planScreens].sort((a, b) => {
      if (a.projectDate !== b.projectDate) {
        return a.projectDate.localeCompare(b.projectDate);
      }
      if (a.projectTime !== b.projectTime) {
        return new Date(a.projectTime).getTime() - new Date(b.projectTime).getTime();
      }
      return Number(a.isOnline) - Number(b.isOnline);
    });

    const children: Row[] = sortedScreens.map((p) => {
      const pricesMap: Record<number, number> = {};
      p.prices.forEach((pr) => {
        pricesMap[pr.price] = pr.totalQuantity;
      });

      const crmDiscount = p.crmDiscount ?? {};
      const internalDiscount = p.internalDiscount ?? {};

      return {
        key: `${film.filmId}-${p.planScreenId}-${p.isOnline}`,
        filmName: film.filmName,
        projectDate: p.projectDate,
        projectTime: p.projectTime,
        roomName: p.roomName,
        isOnline: p.isOnline,
        pricesMap,
        totalInvitationQuantity: p.totalInvitationQuantity,
        totalContractQuantity: p.totalContractQuantity,
        totalQuantity: p.totalQuantity,
        totalSale: p.totalSale,
        saleVnPayQr: p.saleVnPayQr,
        saleVietQr: p.saleVietQr,
        saleSmartPos: p.saleSmartPos ?? 0,
        actualSale: p.actualSale || 0,
        discountOffline: crmDiscount.discountOffline ?? p.discountOffline ?? 0,
        discountOnline: crmDiscount.discountOnline ?? p.discountOnline ?? 0,
        discountPartner: crmDiscount.discountPartner ?? p.discountPartner ?? 0,
        discountTotal: crmDiscount.discountTotal ?? p.discountTotal ?? 0,
        internalDiscountTotal: internalDiscount.discountTotal ?? 0,
        ...getPaperVoucherReportAmounts(p),
        ...getSurchargeReportAmounts(p, p.totalQuantity)
      };
    });

    const pricesMap = children.reduce<Record<number, number>>((acc, row) => {
      Object.entries(row.pricesMap).forEach(([price, quantity]) => {
        const numericPrice = Number(price);
        acc[numericPrice] = (acc[numericPrice] ?? 0) + quantity;
      });
      return acc;
    }, {});

    return {
      key: `film-${film.filmId}`,
      filmName: film.filmName,
      isSummary: true,
      projectDate: "",
      projectTime: "",
      roomName: "",
      isOnline: false,
      pricesMap,
      totalInvitationQuantity: film.totalInvitationQuantity,
      totalContractQuantity: film.totalContractQuantity,
      totalQuantity: film.totalQuantity,
      totalSale: film.totalSale,
      saleVnPayQr: film.saleVnPayQr,
      saleVietQr: film.saleVietQr,
      saleSmartPos: film.saleSmartPos ?? 0,
      actualSale: film.actualSale || 0,
      discountOffline: children.reduce((sum, row) => sum + row.discountOffline, 0),
      discountOnline: children.reduce((sum, row) => sum + row.discountOnline, 0),
      discountPartner: children.reduce((sum, row) => sum + row.discountPartner, 0),
      discountTotal: children.reduce((sum, row) => sum + row.discountTotal, 0),
      internalDiscountTotal: children.reduce((sum, row) => sum + row.internalDiscountTotal, 0),
      ...getPaperVoucherReportAmounts(film),
      ...getSurchargeReportAmounts(film, film.totalQuantity),
      children
    };
  });

const RevenueByFilm = ({ dateType }: { dateType: number }) => {
  const defaultFilterValues = useMemo<ValuesProps>(
    () => ({
      dateRange: [dayjs().startOf("day").format(), dayjs().endOf("day").format()]
    }),
    []
  );
  const [filterValues, setFilterValues] = useState<ValuesProps>(defaultFilterValues);

  const params = useMemo(() => {
    const filtered = filterEmptyValues({
      userId: filterValues.userId,
      manufacturerId: filterValues.manufacturerId,
      filmId: filterValues.filmId
    } as Record<string, unknown>);

    filtered.dateType = dateType;

    if (filterValues.dateRange && filterValues.dateRange.length === 2) {
      filtered.fromDate = dayjs(filterValues.dateRange[0]).startOf("day").format();
      filtered.toDate = dayjs(filterValues.dateRange[1]).endOf("day").format();
    }

    return filtered;
  }, [filterValues, dateType]);

  const hasDateRange = filterValues.dateRange?.length === 2;
  const { data, isFetching, refetch } = useReportRevenueByFilm(params, hasDateRange);
  const reportData = hasDateRange ? data : undefined;

  const allPrices = Array.from(
    new Set(
      reportData?.revenuesByFilm.flatMap((f) =>
        f.planScreens.flatMap((p) => p.prices.map((x) => x.price))
      ) as number[]
    )
  ).sort((a, b) => b - a);

  const tableData: Row[] = buildRevenueByFilmRows(reportData?.revenuesByFilm);

  const detailRows = tableData.flatMap((row) => row.children || []);
  const columnMode = getRevenueColumnMode(filterValues);

  const summaryByDate = detailRows.reduce<Record<string, SummaryGroup>>((acc, row) => {
    const projectDate = row.projectDate;

    if (!acc[projectDate]) {
      acc[projectDate] = { off: [], on: [] };
    }
    row.isOnline ? acc[projectDate].on.push(row) : acc[projectDate].off.push(row);
    return acc;
  }, {});

  const filmColumn = {
    title: "Phim / Ngày",
    dataIndex: "filmName",
    fixed: "left" as const,
    width: 260,
    render: (_: unknown, row: Row) =>
      row.isSummary ? <strong>{row.filmName}</strong> : dayjs(row.projectDate).format("DD/MM/YYYY")
  };

  const columns: ColumnsType<Row> = [
    filmColumn,
    {
      title: "Nội dung chi tiết",
      children: [
        {
          title: "Giờ",
          key: "projectTime",
          dataIndex: "projectTime",
          width: 80
        },
        {
          title: "Phòng",
          key: "roomName",
          dataIndex: "roomName",
          width: 60
        },
        {
          title: "Loại",
          key: "isOnline",
          dataIndex: "isOnline",
          width: 60,
          render: (value: boolean, row: Row) => (row.isSummary ? "" : value ? "On" : "Off")
        }
      ],
      fixed: "left"
    },
    {
      title: "Tổng vé",
      key: "totalQuantity",
      dataIndex: "totalQuantity",
      align: "right",
      render: (value: number) => formatNumber(value)
    },
    {
      title: "Giấy mời",
      key: "totalInvitationQuantity",
      dataIndex: "totalInvitationQuantity",
      render: (value: number) => formatNumber(value),
      align: "right"
    },
    {
      title: "Hợp đồng",
      key: "totalContractQuantity",
      dataIndex: "totalContractQuantity",
      render: (value: number) => formatNumber(value),
      align: "right"
    },
    {
      title: "Vé bán + HĐ",
      key: "totalTicketAndContract",
      align: "right",
      render: (_: number, row: Row) => formatNumber(getTotalTicketAndContract(row))
    },
    {
      title: "Tổng doanh thu",
      key: "totalRevenue",
      render: (_: number, row: Row) => formatMoney(getTotalRevenue(row)),
      align: "right",
      width: 150
    },
    // Bảng trên POS là báo cáo nội bộ NCC kể cả khi lọc theo hãng phim: có "Phụ thu" (sau "Tổng doanh thu", chế độ
    // này không có cột KM / Tổng doanh thu sau KM). Excel cho chủ phim dựng riêng từ projection của backend.
    ...(columnMode === "manufacturer"
      ? [buildSurchargeColumn<Row>()]
      : [
          {
            title: "Khuyến mại",
            key: "discountTotal",
            dataIndex: "discountTotal",
            width: 150,
            align: "right" as const,
            render: (value: number) => formatMoney(value)
          },
          {
            title: "Giảm giá",
            key: "internalDiscountTotal",
            dataIndex: "internalDiscountTotal",
            width: 110,
            align: "right" as const,
            render: (value: number) => formatMoney(value)
          },
          // "Phụ thu" ngay trước "Tổng doanh thu sau KM"; lọc theo nhân viên (không có cột đó): trước nhóm thanh toán.
          buildSurchargeColumn<Row>(),
          ...(columnMode === "user"
            ? [
                {
                  title: "VNPayQR",
                  key: "saleVnPayQr",
                  dataIndex: "saleVnPayQr",
                  width: 140,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                {
                  title: "VietQR",
                  key: "saleVietQr",
                  dataIndex: "saleVietQr",
                  width: 140,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                {
                  title: SMART_POS_COLUMN_TITLE,
                  key: "saleSmartPos",
                  dataIndex: "saleSmartPos",
                  width: 140,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                // Voucher giấy là một nguồn thanh toán: cạnh QR, trước cột tổng kết tiền mặt.
                ...buildPaperVoucherColumns<Row>(),
                {
                  title: "Thực nộp",
                  key: "actualRemittance",
                  width: 160,
                  align: "right" as const,
                  render: (_: number, row: Row) => formatMoney(getActualRemittance(row))
                }
              ]
            : [
                {
                  title: "Tổng doanh thu sau KM",
                  key: "totalRevenueAfterDiscount",
                  width: 180,
                  align: "right" as const,
                  render: (_: number, row: Row) => formatMoney(getTotalRevenueAfterDiscount(row))
                },
                // Không có nhóm thanh toán: sau cột tổng kết, không chen giữa doanh thu và khuyến mại.
                ...buildPaperVoucherColumns<Row>()
              ])
        ])
  ];

  const items: TabsProps["items"] = [
    {
      key: "1",
      label: "Chi tiết",
      forceRender: true,
      children: hasDateRange ? (
        <div className="flex h-full min-h-0 flex-col">
          <TabRevenue tableData={tableData} columns={columns} isFetching={isFetching} />
        </div>
      ) : (
        <DateRangeRequiredEmptyState />
      )
    },
    {
      key: "2",
      label: "Tổng hợp",
      forceRender: true,
      children: hasDateRange ? (
        <div className="flex h-full min-h-0 flex-col">
          <TabSummary
            summaryByDate={summaryByDate}
            isFetching={isFetching}
            totalRevenue={reportData?.totalRevenue}
            totalRevenueOnline={reportData?.totalRevenueOnline}
            totalRevenueOffline={reportData?.totalRevenueOffline}
            columnMode={columnMode}
            showPaperVoucherColumns
            showSurchargeColumn
          />
        </div>
      ) : (
        <DateRangeRequiredEmptyState />
      )
    }
  ];

  const onSearch = (values: ValuesProps) => {
    const nextValues = filterEmptyValues(values as Record<string, unknown>) as ValuesProps;
    setFilterValues(Object.keys(nextValues).length === 0 ? defaultFilterValues : nextValues);
  };

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <FullHeightTabs
        items={items}
        defaultActiveKey="1"
        tabBarExtraContent={
          <div className="flex justify-end gap-3 mr-2">
            <Filter filterValues={filterValues} onSearch={onSearch} />
            <RefreshButton
              disabled={!hasDateRange}
              loading={isFetching}
              onRefresh={() => refetch()}
            />
            {filterValues.dateRange?.length === 2 && (
              <ExportRevenueExcelButton
                tableData={detailRows}
                allPrices={allPrices as number[]}
                summaryByDate={summaryByDate}
                totalPlanCount={reportData?.totalRevenue?.totalPlanCount}
                fromDate={filterValues.dateRange[0]}
                toDate={filterValues.dateRange[1]}
                dateType={dateType}
                employeeName={filterValues?.userName}
                manufacturerName={filterValues?.manufacturerName}
                columnMode={columnMode}
                filmOwnerRequest={params}
              />
            )}
          </div>
        }
      />
    </div>
  );
};

export default RevenueByFilm;
