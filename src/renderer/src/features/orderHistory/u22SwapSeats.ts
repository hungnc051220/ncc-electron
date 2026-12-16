// Đổi ghế của vé U22 trong CÙNG suất chiếu (mọi bảng giá), cùng quy tắc backend: đúng 1 ghế thường hoặc VIP, giữ nguyên
// giá đã bán, không thu chênh lệch loại ghế. Đổi sang suất khác và vé không phải U22: theo luồng đổi ghế chung.
import { getSurchargeSeatKind } from "@renderer/features/ticketPrices/priceMatrix/surchargedPrice";
import type { ListSeat, OrderItem, SeatTypeProps } from "@shared/types";

export const U22_SWAP_SINGLE_SEAT_MESSAGE = "Vé U22 chỉ đổi được cho đơn có đúng 1 ghế.";
export const U22_SWAP_SEAT_TYPE_MESSAGE =
  "Vé U22 chỉ đổi được sang ghế thường hoặc ghế VIP, không đổi sang ghế đôi.";

interface U22SwapInput {
  order?: {
    voucherCode?: string | null;
    /** API chi tiết đơn chỉ trả suất chiếu ở từng vé, không trả ở đơn. */
    items: Pick<
      OrderItem,
      "planScreenId" | "quantity" | "priceInclTax" | "discountAmountInclTax"
    >[];
  };
  planScreeningId: number;
  selectedSeats: Pick<ListSeat, "positionId">[];
  seatTypes: Pick<SeatTypeProps, "id" | "positionCode">[];
}

export interface U22SwapState {
  /** Lý do không đổi được ghế đang chọn; `null` khi được đổi (backend vẫn kiểm tra lại). */
  blockedMessage: string | null;
  /** Giá vé U22 giữ nguyên sau khi đổi; `null` khi vé không còn giá U22 (đã từng đổi sang suất khác). */
  keptPrice: number | null;
}

/** `null` khi không phải đổi ghế U22 trong cùng suất: giữ nguyên luồng đổi ghế chung. */
export const getU22SwapState = ({
  order,
  planScreeningId,
  selectedSeats,
  seatTypes
}: U22SwapInput): U22SwapState | null => {
  if (!order || order.voucherCode !== "U22Ticket") return null;
  if (order.items.some((item) => item.planScreenId !== planScreeningId)) return null;

  const seatCount = order.items.reduce((total, item) => total + item.quantity, 0);
  const isU22Priced = order.items.length === 1 && order.items[0].discountAmountInclTax > 0;
  const keptPrice = isU22Priced ? order.items[0].priceInclTax : null;
  if (seatCount !== 1 || selectedSeats.length > 1) {
    return { blockedMessage: U22_SWAP_SINGLE_SEAT_MESSAGE, keptPrice };
  }

  // Chưa tải được loại ghế: không kết luận ở giao diện, backend từ chối nếu ghế không hợp lệ.
  const hasRefusedSeat = selectedSeats.some((seat) => {
    const seatType = seatTypes.find((item) => item.id === seat.positionId);
    if (!seatType) return false;
    const kind = getSurchargeSeatKind(seatType.positionCode);
    return kind !== "NORMAL" && kind !== "VIP";
  });
  return { blockedMessage: hasRefusedSeat ? U22_SWAP_SEAT_TYPE_MESSAGE : null, keptPrice };
};
