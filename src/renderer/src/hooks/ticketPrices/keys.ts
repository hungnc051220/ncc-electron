import { TicketPriceByPlanDto } from "@renderer/api/ticketPrices.api";

export const ticketPricesKeys = {
  all: ["ticket-prices"] as const,
  /** Toàn bộ cấu hình giá vé thường (mọi trang), nằm dưới `all` để mutation invalidate được. */
  allPages: ["ticket-prices", "all-pages"] as const,
  getDetail: (id: number) => ["ticket-price", id] as const,
  allByPlan: ["ticket-price-by-plan"] as const,
  getByPlan: (dto: TicketPriceByPlanDto) => ["ticket-price-by-plan", dto] as const,
  u22Config: ["u22-price-config"] as const,
  surchargeConfig: ["ticket-surcharge-settings"] as const,
  rules: ["pricing-rules"] as const
};
