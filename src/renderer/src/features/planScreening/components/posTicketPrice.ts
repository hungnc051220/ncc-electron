import axios from "axios";
import type { ListSeat, PlanScreeningDetailProps } from "@shared/types";
import { getApiErrorCode, getApiErrorStatus } from "@renderer/lib/apiError";
import { formatMoney } from "@renderer/lib/utils";

/** 409 của `POST /api/pos/order` khi giá ghế đã đổi so với `expectedTicketAmount`: chưa tạo đơn, chưa giữ ghế. */
export const POS_PRICE_CHANGED = "PRICE_CHANGED";

/** Tổng giá ghế trước giảm đang hiển thị cho thu ngân; gửi làm `expectedTicketAmount` để backend đối chiếu. */
export const getTicketAmount = (seats: ListSeat[]) =>
  seats.reduce((total, seat) => total + (seat.price || 0), 0);

export const isPosPriceChangedError = (error: unknown) =>
  getApiErrorStatus(error) === 409 && getApiErrorCode(error) === POS_PRICE_CHANGED;

const readAmount = (error: unknown, field: "expectedTicketAmount" | "currentTicketAmount") => {
  if (!axios.isAxiosError<Record<string, unknown>>(error)) return undefined;
  const value = error.response?.data?.[field];
  return typeof value === "number" && Number.isFinite(value) ? value : undefined;
};

/** Thông báo cho thu ngân: giá cũ → giá mới (khi backend trả đủ), đơn chưa được tạo. */
export const getPosPriceChangedMessage = (error: unknown) => {
  const expected = readAmount(error, "expectedTicketAmount");
  const current = readAmount(error, "currentTicketAmount");
  const change =
    expected !== undefined && current !== undefined
      ? `Tổng tiền vé vừa đổi từ ${formatMoney(expected)} thành ${formatMoney(current)}.`
      : "Giá vé của suất chiếu vừa thay đổi.";
  return `${change} Chưa tạo đơn. Đã cập nhật giá mới, vui lòng kiểm tra lại số tiền rồi thanh toán lại.`;
};

const seatKey = (seat: ListSeat) => `${seat.floor}-${seat.seat}`;

/** Ghế đang chọn mang giá của sơ đồ ghế vừa tải lại; ghế không còn trong sơ đồ giữ nguyên. */
export const withFreshSeatPrices = (
  selectedSeats: ListSeat[],
  detail: Pick<PlanScreeningDetailProps, "listSeats">
): ListSeat[] => {
  const priceByKey = new Map(detail.listSeats.flat().map((seat) => [seatKey(seat), seat.price]));
  return selectedSeats.map((seat) => {
    const price = priceByKey.get(seatKey(seat));
    return price === undefined || price === seat.price ? seat : { ...seat, price };
  });
};
