import AutoHeightTable from "@renderer/components/AutoHeightTable";
import { TotalRevenueOnlineProps, TotalRevenueProps } from "@shared/types";
import { Table } from "antd";
import {
  Row,
  SummaryGroup,
  RevenueColumnMode,
  buildPaperVoucherColumns,
  buildSurchargeColumn,
  getActualRemittance,
  getPaperVoucherReportAmounts,
  getSurchargeReportAmounts,
  renderSurcharge,
  SMART_POS_COLUMN_TITLE,
  getTotalRevenue,
  getTotalRevenueAfterDiscount,
  getTotalTicketAndContract
} from ".";
import type { TableProps } from "antd";
import dayjs from "dayjs";
import { formatMoney, formatNumber } from "@renderer/lib/utils";

export type SummaryRow = {
  key: string;
  projectDate: string;
  isOnline: boolean;
  totalPlanScreen: number;
  pricesMap: Record<number, number>;
  totalQuantity: number;
  totalInvitationQuantity: number;
  totalContractQuantity: number;
  totalSale: number;
  saleVnPayQr: number;
  saleVietQr: number;
  saleSmartPos: number;
  actualSale: number;
  discountOffline: number;
  discountOnline: number;
  discountPartner: number;
  discountTotal: number;
  internalDiscountTotal: number;
  paperVoucherQuantity: number;
  paperVoucherExcess: number;
  paperVoucherApplied: number;
  allocatedSurcharge: number;
  surchargeLegacyQuantity: number;
  surchargeUnknownQuantity: number;
  surchargePendingDiscountQuantity: number;
};

interface TabSummaryProps {
  summaryByDate: Record<string, SummaryGroup>;
  isFetching: boolean;
  totalRevenue?: TotalRevenueProps;
  totalRevenueOnline?: TotalRevenueOnlineProps;
  totalRevenueOffline?: TotalRevenueOnlineProps;
  columnMode: RevenueColumnMode;
  /** Thêm 2 cột voucher giấy (khi không lọc theo hãng phim). */
  showPaperVoucherColumns?: boolean;
  /** Thêm cột "Phụ thu" (bảng nội bộ NCC, cả khi lọc theo hãng phim). */
  showSurchargeColumn?: boolean;
}

const TabSummary = ({
  summaryByDate,
  isFetching,
  totalRevenue,
  totalRevenueOnline,
  totalRevenueOffline,
  columnMode,
  showPaperVoucherColumns = false,
  showSurchargeColumn = false
}: TabSummaryProps) => {
  const hasPaperVoucherColumns = showPaperVoucherColumns && columnMode !== "manufacturer";
  const paperVoucherColumns = hasPaperVoucherColumns ? buildPaperVoucherColumns<SummaryRow>() : [];
  const hasSurchargeColumn = showSurchargeColumn;
  const surchargeColumns = hasSurchargeColumn ? [buildSurchargeColumn<SummaryRow>(150)] : [];
  const sumGroup = (rows: Row[]) => {
    const prices: Record<number, number> = {};
    let totalPlanScreen = 0;
    let totalQuantity = 0;
    let totalInvitationQuantity = 0;
    let totalContractQuantity = 0;
    let totalSale = 0;
    let saleVnPayQr = 0;
    let saleVietQr = 0;
    let saleSmartPos = 0;
    let actualSale = 0;
    let discountOffline = 0;
    let discountOnline = 0;
    let discountPartner = 0;
    let discountTotal = 0;
    let internalDiscountTotal = 0;
    let paperVoucherQuantity = 0;
    let paperVoucherExcess = 0;
    let paperVoucherApplied = 0;
    let allocatedSurcharge = 0;
    let surchargeLegacyQuantity = 0;
    let surchargeUnknownQuantity = 0;
    let surchargePendingDiscountQuantity = 0;

    rows.forEach((r) => {
      totalPlanScreen += 1;
      totalQuantity += r.totalQuantity;
      totalInvitationQuantity += r.totalInvitationQuantity;
      totalContractQuantity += r.totalContractQuantity;
      totalSale += r.totalSale;
      saleVnPayQr += r.saleVnPayQr;
      saleVietQr += r.saleVietQr;
      saleSmartPos += r.saleSmartPos;
      actualSale += r.actualSale;
      discountOffline += r.discountOffline;
      discountOnline += r.discountOnline;
      discountPartner += r.discountPartner;
      discountTotal += r.discountTotal;
      internalDiscountTotal += r.internalDiscountTotal;
      paperVoucherQuantity += r.paperVoucherQuantity;
      paperVoucherExcess += r.paperVoucherExcess;
      paperVoucherApplied += r.paperVoucherApplied;
      allocatedSurcharge += r.allocatedSurcharge;
      surchargeLegacyQuantity += r.surchargeLegacyQuantity;
      surchargeUnknownQuantity += r.surchargeUnknownQuantity;
      surchargePendingDiscountQuantity += r.surchargePendingDiscountQuantity;

      Object.entries(r.pricesMap).forEach(([price, qty]) => {
        const p = Number(price);
        prices[p] = (prices[p] ?? 0) + qty;
      });
    });

    return {
      prices,
      totalPlanScreen,
      totalQuantity,
      totalInvitationQuantity,
      totalContractQuantity,
      totalSale,
      saleVnPayQr,
      saleVietQr,
      saleSmartPos,
      actualSale,
      discountOffline,
      discountOnline,
      discountPartner,
      discountTotal,
      internalDiscountTotal,
      paperVoucherQuantity,
      paperVoucherExcess,
      paperVoucherApplied,
      allocatedSurcharge,
      surchargeLegacyQuantity,
      surchargeUnknownQuantity,
      surchargePendingDiscountQuantity
    };
  };

  const tableData: SummaryRow[] = [];

  Object.entries(summaryByDate).forEach(([date, group]) => {
    const offSum = sumGroup(group.off);
    const onSum = sumGroup(group.on);

    tableData.push({
      key: `${date}-off`,
      projectDate: date,
      isOnline: false,
      totalPlanScreen: offSum.totalPlanScreen,
      pricesMap: offSum.prices,
      totalQuantity: offSum.totalQuantity,
      totalInvitationQuantity: offSum.totalInvitationQuantity,
      totalContractQuantity: offSum.totalContractQuantity,
      totalSale: offSum.totalSale,
      saleVnPayQr: offSum.saleVnPayQr,
      saleVietQr: offSum.saleVietQr,
      saleSmartPos: offSum.saleSmartPos,
      actualSale: offSum.actualSale,
      discountOffline: offSum.discountOffline,
      discountOnline: offSum.discountOnline,
      discountPartner: offSum.discountPartner,
      discountTotal: offSum.discountTotal,
      internalDiscountTotal: offSum.internalDiscountTotal,
      paperVoucherQuantity: offSum.paperVoucherQuantity,
      paperVoucherExcess: offSum.paperVoucherExcess,
      paperVoucherApplied: offSum.paperVoucherApplied,
      allocatedSurcharge: offSum.allocatedSurcharge,
      surchargeLegacyQuantity: offSum.surchargeLegacyQuantity,
      surchargeUnknownQuantity: offSum.surchargeUnknownQuantity,
      surchargePendingDiscountQuantity: offSum.surchargePendingDiscountQuantity
    });

    tableData.push({
      key: `${date}-on`,
      projectDate: date,
      isOnline: true,
      totalPlanScreen: onSum.totalPlanScreen,
      pricesMap: onSum.prices,
      totalQuantity: onSum.totalQuantity,
      totalInvitationQuantity: onSum.totalInvitationQuantity,
      totalContractQuantity: onSum.totalContractQuantity,
      totalSale: onSum.totalSale,
      saleVnPayQr: onSum.saleVnPayQr,
      saleVietQr: onSum.saleVietQr,
      saleSmartPos: onSum.saleSmartPos,
      actualSale: onSum.actualSale,
      discountOffline: onSum.discountOffline,
      discountOnline: onSum.discountOnline,
      discountPartner: onSum.discountPartner,
      discountTotal: onSum.discountTotal,
      internalDiscountTotal: onSum.internalDiscountTotal,
      paperVoucherQuantity: onSum.paperVoucherQuantity,
      paperVoucherExcess: onSum.paperVoucherExcess,
      paperVoucherApplied: onSum.paperVoucherApplied,
      allocatedSurcharge: onSum.allocatedSurcharge,
      surchargeLegacyQuantity: onSum.surchargeLegacyQuantity,
      surchargeUnknownQuantity: onSum.surchargeUnknownQuantity,
      surchargePendingDiscountQuantity: onSum.surchargePendingDiscountQuantity
    });
  });

  const columns: TableProps<SummaryRow>["columns"] = [
    {
      title: "Ngày",
      key: "projectDate",
      dataIndex: "projectDate",
      width: 110,
      render: (value: string) => dayjs(value, "YYYY-MM-DD").format("DD/MM/YYYY"),
      fixed: "left"
    },
    {
      title: "Loại",
      key: "isOnline",
      dataIndex: "isOnline",
      width: 60,
      render: (value: boolean) => (value ? "On" : "Off"),
      fixed: "left"
    },
    {
      title: "Tổng ca chiếu",
      key: "totalPlanScreen",
      dataIndex: "totalPlanScreen",
      width: 120,
      align: "right",
      render: (value: number) => formatNumber(value),
      fixed: "left"
    },
    // {
    //   title: "Loại giá vé (Đơn vị tính: 1.000 đồng)",
    //   children: priceColumns
    // },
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
      render: (_: number, row: SummaryRow) => formatNumber(getTotalTicketAndContract(row))
    },
    {
      title: "Tổng doanh thu",
      key: "totalRevenue",
      render: (_: number, row: SummaryRow) => formatMoney(getTotalRevenue(row)),
      align: "right",
      width: 150
    },
    ...(columnMode === "manufacturer"
      ? surchargeColumns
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
            width: 150,
            align: "right" as const,
            render: (value: number) => formatMoney(value)
          },
          ...surchargeColumns,
          ...(columnMode === "user"
            ? [
                {
                  title: "VNPayQR",
                  key: "saleVnPayQr",
                  dataIndex: "saleVnPayQr",
                  width: 150,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                {
                  title: "VietQR",
                  key: "saleVietQr",
                  dataIndex: "saleVietQr",
                  width: 150,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                {
                  title: SMART_POS_COLUMN_TITLE,
                  key: "saleSmartPos",
                  dataIndex: "saleSmartPos",
                  width: 150,
                  align: "right" as const,
                  render: (value: number) => formatMoney(value)
                },
                ...paperVoucherColumns,
                {
                  title: "Thực nộp",
                  key: "actualRemittance",
                  width: 170,
                  align: "right" as const,
                  render: (_: number, row: SummaryRow) => formatMoney(getActualRemittance(row))
                }
              ]
            : [
                {
                  title: "Tổng doanh thu sau KM",
                  key: "totalRevenueAfterDiscount",
                  width: 200,
                  align: "right" as const,
                  render: (_: number, row: SummaryRow) =>
                    formatMoney(getTotalRevenueAfterDiscount(row))
                },
                ...paperVoucherColumns
              ])
        ])
  ];

  return (
    <AutoHeightTable
      dataSource={tableData}
      columns={columns}
      bordered
      size="small"
      loading={isFetching}
      pagination={false}
      summary={() => {
        const summaryRows = [
          { label: "Online", value: totalRevenueOnline },
          { label: "Offline", value: totalRevenueOffline },
          { label: "Tổng cộng", value: totalRevenue }
        ].filter((item) => !!item.value);

        if (summaryRows.length === 0) {
          return null;
        }

        return (
          <Table.Summary fixed>
            {summaryRows.map(({ label, value }) => (
              <Table.Summary.Row key={label}>
                {(() => {
                  const crmDiscount = value?.crmDiscount ?? {};
                  const internalDiscount = value?.internalDiscount ?? {};
                  const crmDiscountTotal = crmDiscount.discountTotal ?? value?.discountTotal ?? 0;
                  const totalPlanCount =
                    label === "Tổng cộng"
                      ? formatNumber((value as TotalRevenueProps | undefined)?.totalPlanCount || 0)
                      : "";
                  const actualSale = value?.actualSale || 0;
                  const totalRevenue = getTotalRevenue({
                    actualSale,
                    discountTotal: crmDiscountTotal
                  });
                  const totalRevenueAfterDiscount = getTotalRevenueAfterDiscount({ actualSale });
                  const paperVoucher = getPaperVoucherReportAmounts(value);
                  const actualRemittance = getActualRemittance({
                    actualSale,
                    saleVietQr: value?.saleVietQr || 0,
                    saleVnPayQr: value?.saleVnPayQr || 0,
                    saleSmartPos: value?.saleSmartPos || 0,
                    paperVoucherApplied: paperVoucher.paperVoucherApplied
                  });
                  const totalQuantity = value?.totalQuantity || 0;
                  const surcharge = {
                    ...getSurchargeReportAmounts(value, totalQuantity),
                    totalQuantity
                  };
                  // Ô "Phụ thu" ngay sau "Giảm giá": các ô sau dịch thêm 1.
                  const surchargeCellCount = hasSurchargeColumn ? 1 : 0;
                  const afterDiscountIndex = 10 + surchargeCellCount;
                  // Hai ô voucher giấy: trước "Thực nộp" (lọc theo nhân viên: sau VNPayQR, VietQR, SmartPOS), sau
                  // "Tổng doanh thu sau KM".
                  const paperVoucherCellIndex =
                    afterDiscountIndex + (columnMode === "user" ? 3 : 1);
                  const paperVoucherCellCount = hasPaperVoucherColumns ? 2 : 0;
                  const paperVoucherCells = hasPaperVoucherColumns && (
                    <>
                      <Table.Summary.Cell index={paperVoucherCellIndex} align="right">
                        <strong>{formatNumber(paperVoucher.paperVoucherQuantity)}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={paperVoucherCellIndex + 1} align="right">
                        <strong>{formatMoney(paperVoucher.paperVoucherExcess)}</strong>
                      </Table.Summary.Cell>
                    </>
                  );

                  return (
                    <>
                      <Table.Summary.Cell index={0} colSpan={2}>
                        <strong>{label}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={2} align="right">
                        <strong>{totalPlanCount}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={3} align="right">
                        <strong>{formatNumber(value?.totalQuantity || 0)}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={4} align="right">
                        <strong>{formatNumber(value?.totalInvitationQuantity || 0)}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={5} align="right">
                        <strong>{formatNumber(value?.totalContractQuantity || 0)}</strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={6} align="right">
                        <strong>
                          {formatNumber(
                            (value?.totalQuantity || 0) + (value?.totalContractQuantity || 0)
                          )}
                        </strong>
                      </Table.Summary.Cell>
                      <Table.Summary.Cell index={7} align="right">
                        <strong>{formatMoney(totalRevenue)}</strong>
                      </Table.Summary.Cell>
                      {columnMode === "manufacturer" && hasSurchargeColumn && (
                        <Table.Summary.Cell index={8} align="right">
                          <strong>{renderSurcharge(surcharge)}</strong>
                        </Table.Summary.Cell>
                      )}
                      {columnMode !== "manufacturer" && (
                        <>
                          <Table.Summary.Cell index={8} align="right">
                            <strong>{formatMoney(crmDiscountTotal)}</strong>
                          </Table.Summary.Cell>
                          <Table.Summary.Cell index={9} align="right">
                            <strong>{formatMoney(internalDiscount.discountTotal ?? 0)}</strong>
                          </Table.Summary.Cell>
                          {hasSurchargeColumn && (
                            <Table.Summary.Cell index={10} align="right">
                              <strong>{renderSurcharge(surcharge)}</strong>
                            </Table.Summary.Cell>
                          )}
                          {columnMode === "user" ? (
                            <>
                              <Table.Summary.Cell index={afterDiscountIndex} align="right">
                                <strong>{formatMoney(value?.saleVnPayQr || 0)}</strong>
                              </Table.Summary.Cell>
                              <Table.Summary.Cell index={afterDiscountIndex + 1} align="right">
                                <strong>{formatMoney(value?.saleVietQr || 0)}</strong>
                              </Table.Summary.Cell>
                              <Table.Summary.Cell index={afterDiscountIndex + 2} align="right">
                                <strong>{formatMoney(value?.saleSmartPos || 0)}</strong>
                              </Table.Summary.Cell>
                              {paperVoucherCells}
                              <Table.Summary.Cell
                                index={paperVoucherCellIndex + paperVoucherCellCount}
                                align="right"
                              >
                                <strong>{formatMoney(actualRemittance)}</strong>
                              </Table.Summary.Cell>
                            </>
                          ) : (
                            <>
                              <Table.Summary.Cell index={afterDiscountIndex} align="right">
                                <strong>{formatMoney(totalRevenueAfterDiscount)}</strong>
                              </Table.Summary.Cell>
                              {paperVoucherCells}
                            </>
                          )}
                        </>
                      )}
                    </>
                  );
                })()}
              </Table.Summary.Row>
            ))}
          </Table.Summary>
        );
      }}
    />
  );
};

export default TabSummary;
