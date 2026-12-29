// Giải thích giá bảng của ca chiếu khi backend tính theo "Cấu hình phụ thu vé": giá vé cơ bản + phụ thu loại ghế
// + phụ thu phiên bản phim + phụ thu phim dài = giá cuối cùng. Chỉ hiển thị số của backend (plan-pricing). Khung bên
// ngoài nêu căn cứ của giá: loại ngày, khung giờ, bảng giá, cách tính.
import type { PlanPricingProps } from "@shared/types";
import { Popover, Typography } from "antd";
import { InfoIcon } from "lucide-react";
import { Fragment } from "react";
import { priceTableLabel } from "@renderer/features/ticketPrices/components/priceTables/priceTables";
import {
  getPlanPriceBreakdownRows,
  getPlanPriceFacts,
  getPlanPriceTableRange
} from "./planPricing";

const { Text } = Typography;

const money = (value: number) => `${Number(value).toLocaleString("vi-VN")}đ`;

const PlanPriceBreakdown = ({
  pricing,
  dayOnly
}: {
  pricing?: PlanPricingProps | null;
  /** Giá nhập tay không theo bảng giá: chỉ nêu loại ngày và khung giờ. */
  dayOnly?: boolean;
}) => {
  const rows = dayOnly ? [] : getPlanPriceBreakdownRows(pricing);
  const facts = getPlanPriceFacts(pricing).filter(
    (fact) => !dayOnly || fact.key === "day" || fact.key === "slot"
  );
  if (!rows.length && !facts.length) return null;
  const table = pricing?.priceTable;
  const tableRange = getPlanPriceTableRange(table);
  const tableInfo = table ? (
    <div className="mb-2 flex flex-col text-sm" data-testid="plan-price-table-info">
      <span>
        <strong>{priceTableLabel(table)}</strong>
        {tableRange ? ` · ${tableRange}` : ""}
      </span>
      {pricing?.dateValue && (
        <span>Ngày chiếu: {pricing.dateValue.split("-").reverse().join("/")}</span>
      )}
    </div>
  ) : null;
  const content = (
    <div>
      {tableInfo}
      <table
        className="text-sm"
        aria-label="Chi tiết giá vé theo phụ thu"
        data-testid="plan-price-breakdown"
      >
        <thead>
          <tr className="text-left">
            <th className="pr-3 pb-1">Loại ghế</th>
            <th className="pr-3 pb-1 text-right">Giá vé cơ bản</th>
            <th className="pr-3 pb-1 text-right">Phụ thu loại ghế</th>
            <th className="pr-3 pb-1 text-right">Phụ thu phiên bản</th>
            <th className="pr-3 pb-1 text-right">Phụ thu phim dài</th>
            <th className="pb-1 text-right">Giá cuối cùng</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.code}>
              <td className="pr-3 py-0.5">{row.label}</td>
              <td className="pr-3 py-0.5 text-right">{money(row.basePrice)}</td>
              <td className="pr-3 py-0.5 text-right">{money(row.seatSurcharge)}</td>
              <td className="pr-3 py-0.5 text-right">{money(row.versionSurcharge)}</td>
              <td className="pr-3 py-0.5 text-right">{money(row.durationSurcharge)}</td>
              <td className="py-0.5 text-right font-semibold">
                {money(row.finalPrice)}
                {row.pairPrice !== null && (
                  <Text type="secondary" className="block text-xs font-normal">
                    /vé · cặp 2 vé {money(row.pairPrice)}
                  </Text>
                )}
                {!row.surchargeApplicable && (
                  <Text type="secondary" className="block text-xs font-normal">
                    giá riêng, không phụ thu
                  </Text>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
  return (
    <div
      className="flex flex-col gap-1.5 rounded-lg bg-(--ant-color-fill-quaternary) px-3 py-2 text-xs"
      data-testid="plan-price-table"
    >
      {facts.length > 0 && (
        <dl className="m-0 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1">
          {facts.map((fact) => (
            <Fragment key={fact.key}>
              <dt className="text-(--ant-color-text-secondary)">{fact.label}</dt>
              <dd className="m-0 min-w-0 text-app-text">{fact.value}</dd>
            </Fragment>
          ))}
        </dl>
      )}
      {rows.length > 0 && (
        <Popover
          title="Giá bảng đã gồm phụ thu (Cấu hình phụ thu vé)"
          content={content}
          placement="topLeft"
        >
          <button
            type="button"
            className="inline-flex w-fit cursor-pointer items-center gap-1 border-0 bg-transparent p-0 text-(--ant-color-link)"
            data-testid="plan-price-breakdown-trigger"
          >
            <InfoIcon className="size-3.5" />
            Giá bảng đã gồm phụ thu: xem chi tiết
          </button>
        </Popover>
      )}
    </div>
  );
};

export default PlanPriceBreakdown;
