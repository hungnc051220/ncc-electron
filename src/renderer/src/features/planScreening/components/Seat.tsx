import { cn } from "@renderer/lib/utils";
import type { ListSeat } from "@shared/types";
import { memo, useCallback, useState } from "react";

const colorMap: { [key: string]: string } = {
  0: "bg-jiren text-trunks",
  1: "bg-krillin text-white",
  2: "bg-chichi text-white",
  12: "bg-transparent"
};

const contrastTextColorCache = new Map<string, string>();

const getContrastTextColor = (backgroundColor: string) => {
  const normalized = backgroundColor.trim().toLowerCase();
  const cachedColor = contrastTextColorCache.get(normalized);
  if (cachedColor) return cachedColor;

  if (!normalized || normalized === "transparent") {
    return "#374151";
  }

  // Explicit light seat colors from business data
  if (normalized === "#ffffff" || normalized === "#ffff00" || normalized === "#ffd700") {
    return "#111827";
  }

  let r = 0;
  let g = 0;
  let b = 0;

  const parseRgbText = (value: string) => {
    const parts = value.match(/\d+(\.\d+)?/g);
    if (!parts || parts.length < 3) return null;
    return {
      r: Number(parts[0]),
      g: Number(parts[1]),
      b: Number(parts[2])
    };
  };

  if (normalized.startsWith("#")) {
    const hex = normalized.slice(1);
    if (hex.length === 3) {
      r = parseInt(hex[0] + hex[0], 16);
      g = parseInt(hex[1] + hex[1], 16);
      b = parseInt(hex[2] + hex[2], 16);
    } else if (hex.length >= 6) {
      r = parseInt(hex.slice(0, 2), 16);
      g = parseInt(hex.slice(2, 4), 16);
      b = parseInt(hex.slice(4, 6), 16);
    }
  } else if (normalized.startsWith("rgb")) {
    const rgb = parseRgbText(normalized);
    if (rgb) {
      r = rgb.r;
      g = rgb.g;
      b = rgb.b;
    }
  } else if (typeof window !== "undefined" && typeof document !== "undefined") {
    // Resolve CSS keywords / hsl / named colors (white, gold, yellow...) to rgb.
    const temp = document.createElement("span");
    temp.style.color = normalized;
    temp.style.position = "absolute";
    temp.style.visibility = "hidden";
    temp.style.pointerEvents = "none";
    document.body.appendChild(temp);
    const computed = window.getComputedStyle(temp).color;
    document.body.removeChild(temp);
    const rgb = parseRgbText(computed);
    if (rgb) {
      r = rgb.r;
      g = rgb.g;
      b = rgb.b;
    }
  }

  // Perceived luminance
  const luminance = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
  const contrastColor = luminance >= 0.6 ? "#111827" : "#ffffff";
  contrastTextColorCache.set(normalized, contrastColor);
  return contrastColor;
};

interface SeatProps {
  seat: ListSeat;
  isSelected: boolean;
  onSelect: (seat: ListSeat) => void;
  size: number;
  canSelect: boolean;
  isPendingPayment?: boolean;
  isBlockedOnline?: boolean;
  isSelectingByOther?: boolean;
  isSelectionPending?: boolean;
  isSelectionConflicted?: boolean;
  seatColor?: string;
  seatUniqueKey?: string;
  isDimmed?: boolean;
  isSpotlighted?: boolean;
  isCancelRelated?: boolean;
  isCancelPrimary?: boolean;
  onHover?: (seat: ListSeat, e: React.MouseEvent<HTMLDivElement>) => void;
  onLeave?: () => void;
  /**
   * Ảnh icon hiệu lực của ghế đã bán thông thường (`null`/`undefined` = giao diện hiện tại). Sơ đồ không
   * truyền ở chế độ chọn ghế để hủy vé.
   */
  soldIconUrl?: string | null;
}

const Seat = ({
  seat,
  isSelected,
  onSelect,
  size,
  canSelect,
  isPendingPayment,
  isBlockedOnline,
  isSelectingByOther,
  isSelectionPending,
  isSelectionConflicted,
  seatColor,
  seatUniqueKey,
  isDimmed,
  isSpotlighted,
  isCancelRelated,
  isCancelPrimary,
  onHover,
  onLeave,
  soldIconUrl
}: SeatProps) => {
  // Ảnh lỗi riêng ô này ⇒ quay về giao diện hiện tại (màu + mã ghế).
  const [failedIconUrl, setFailedIconUrl] = useState<string | null>(null);
  // Chỉ ghế đã bán thông thường: không giữ chỗ, chờ thanh toán, hợp đồng, vé mời, lối đi, đang chọn,
  // không thuộc đơn đang chọn để hủy.
  const isSoldIconShown =
    !!soldIconUrl &&
    failedIconUrl !== soldIconUrl &&
    seat.status === 1 &&
    !isPendingPayment &&
    !seat.isHold &&
    !seat.isContract &&
    !seat.isInvitation &&
    seat.type !== 12 &&
    !isSelected &&
    !isCancelRelated &&
    !isCancelPrimary;

  const handleClick = useCallback(() => {
    if (canSelect && (!isSelectingByOther || isSelected)) {
      onSelect(seat);
    }
  }, [canSelect, isSelected, isSelectingByOther, onSelect, seat]);

  const shouldShowPositionColor =
    !!seatColor &&
    !isSelected &&
    !seat.isHold &&
    !isPendingPayment &&
    !seat.isContract &&
    !seat.isInvitation &&
    !isBlockedOnline &&
    seat.status !== 1 &&
    seat.type !== 12;

  // Viền loại ghế (VIP/đôi) của ghế đã bán giữ nguyên khi có ảnh: ảnh `absolute inset-0` nằm trong
  // padding box nên không che viền (ô ghế là border-box).
  const shouldShowSoldSeatTypeBorder =
    !!seatColor &&
    seat.status === 1 &&
    !isSelected &&
    !seat.isHold &&
    !isPendingPayment &&
    !seat.isContract &&
    !seat.isInvitation &&
    seat.type !== 12;

  return (
    <div
      className={cn(
        "seat-cell relative rounded-sm flex items-center justify-center",
        canSelect && (!isSelectingByOther || isSelected) && "selectable-seat",
        colorMap[seat.type],
        canSelect && "cursor-pointer",
        isBlockedOnline && "bg-trunks/50 dark:bg-gray-500",
        seat.status === 1 && !isPendingPayment && "bg-trunks dark:bg-gray-700 text-white",
        seat.isContract && "bg-raditz text-white",
        seat.isHold && "bg-roshi text-white",
        // Đơn đang chờ thanh toán: màu cam riêng + nhấp nháy (khác ghế đã bán và ghế giữ chỗ). Không nhấp nháy khi
        // ghế đang được chọn / làm mờ / đánh dấu hủy để các trạng thái đó vẫn đọc được.
        isPendingPayment && "bg-orange-500 text-white",
        isPendingPayment &&
          !isSelected &&
          !isDimmed &&
          !isCancelRelated &&
          !isCancelPrimary &&
          "seat-pending-payment",
        seat.isInvitation && "bg-red-500 text-white",
        !canSelect && "cursor-not-allowed",
        isSelected && "bg-whis text-white",
        isSelectingByOther && !isSelected && "ring-1 ring-primary/70 dark:ring-white",
        isSelectionPending && isSelected && "ring-1 ring-sky-300",
        isSelectionConflicted && isSelected && "ring-2 ring-red-500",
        isDimmed && "opacity-30 saturate-50",
        isSpotlighted && "ring-2 ring-white/90 shadow-[0_0_0_2px_rgba(59,130,246,0.55)] z-10",
        isSpotlighted && !isSelected && "opacity-100 saturate-100",
        isCancelRelated &&
          "opacity-100 saturate-100 bg-red-400 text-white ring-2 ring-red-200/80 z-10 dark:bg-red-700 dark:ring-red-300/60",
        isCancelPrimary &&
          "bg-red-600 text-white ring-2 ring-red-100 shadow-[0_0_0_3px_rgba(220,38,38,0.45),0_6px_16px_rgba(127,29,29,0.35)] z-20 dark:bg-red-500 dark:ring-red-200",
        // Cắt ảnh theo góc bo của ô ghế.
        isSoldIconShown && "overflow-hidden"
      )}
      style={{
        // Ghế đã bán có viền màu loại ghế: nền dưới cũng là màu loại ghế, ô xám bo góc nằm bên trong.
        backgroundColor:
          shouldShowPositionColor || shouldShowSoldSeatTypeBorder ? seatColor : undefined,
        color: shouldShowPositionColor ? getContrastTextColor(seatColor) : undefined,
        borderColor: shouldShowSoldSeatTypeBorder ? seatColor : undefined,
        borderStyle: shouldShowSoldSeatTypeBorder ? "solid" : undefined,
        borderWidth: shouldShowSoldSeatTypeBorder ? "3px" : undefined,
        width: `${size}px`,
        height: `${size}px`
      }}
      onClick={handleClick}
      data-seat-code={seat.code}
      data-seat-floor={seat.floor}
      data-seat-unique-key={seatUniqueKey ?? `${seat.floor}-${seat.seat}`}
      data-seat-selection-state={
        isSelectionConflicted
          ? "conflicted"
          : isSelectionPending
            ? "pending"
            : isSelected
              ? "confirmed"
              : "idle"
      }
      onMouseEnter={(e) => onHover?.(seat, e)}
      onMouseLeave={onLeave}
    >
      {shouldShowSoldSeatTypeBorder && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 rounded-sm bg-trunks dark:bg-gray-700"
        />
      )}
      {isSelectionConflicted && isSelected && (
        <span
          aria-hidden="true"
          className="seat-conflict-flash pointer-events-none absolute inset-0 rounded-sm bg-red-500/45"
        />
      )}
      {isSoldIconShown ? (
        // Ảnh phủ kín ô ghế, ẩn mã ghế; mã vẫn có trong data attribute, tooltip khi rê chuột và cho
        // trình đọc màn hình.
        <>
          <img
            src={soldIconUrl}
            alt=""
            aria-hidden="true"
            draggable={false}
            onError={() => setFailedIconUrl(soldIconUrl)}
            className="pointer-events-none absolute inset-0 size-full select-none object-cover"
          />
          <span className="sr-only">{seat.code}</span>
        </>
      ) : (
        <p
          className={cn(
            "relative text-xs",
            isSelectingByOther && !isSelected && "font-bold underline"
          )}
          style={{ fontSize: `${Math.max(10, size * 0.25)}px` }}
        >
          {seat.type !== 12 ? seat.code : ""}
        </p>
      )}
    </div>
  );
};

const areSeatValuesEqual = (previous: ListSeat, next: ListSeat) => {
  if (previous === next) return true;

  const previousKeys = Object.keys(previous) as Array<keyof ListSeat>;
  const nextKeys = Object.keys(next) as Array<keyof ListSeat>;

  return (
    previousKeys.length === nextKeys.length &&
    previousKeys.every((key) => previous[key] === next[key])
  );
};

const areSeatPropsEqual = (previous: SeatProps, next: SeatProps) =>
  areSeatValuesEqual(previous.seat, next.seat) &&
  previous.isSelected === next.isSelected &&
  previous.onSelect === next.onSelect &&
  previous.size === next.size &&
  previous.canSelect === next.canSelect &&
  previous.isPendingPayment === next.isPendingPayment &&
  previous.isBlockedOnline === next.isBlockedOnline &&
  previous.isSelectingByOther === next.isSelectingByOther &&
  previous.isSelectionPending === next.isSelectionPending &&
  previous.isSelectionConflicted === next.isSelectionConflicted &&
  previous.seatColor === next.seatColor &&
  previous.seatUniqueKey === next.seatUniqueKey &&
  previous.isDimmed === next.isDimmed &&
  previous.isSpotlighted === next.isSpotlighted &&
  previous.isCancelRelated === next.isCancelRelated &&
  previous.isCancelPrimary === next.isCancelPrimary &&
  previous.onHover === next.onHover &&
  previous.onLeave === next.onLeave &&
  previous.soldIconUrl === next.soldIconUrl;

const MemoizedSeat = memo(Seat, areSeatPropsEqual);

MemoizedSeat.displayName = "Seat";

export default MemoizedSeat;
