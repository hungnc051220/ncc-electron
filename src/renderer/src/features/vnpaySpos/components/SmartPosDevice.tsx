import vnpayPosLogo from "@renderer/assets/images/vnpaypos-horizontal.png";
import { formatMoney } from "@renderer/lib/utils";
import type { LucideIcon } from "lucide-react";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  CreditCard,
  Hourglass,
  LoaderCircle,
  Nfc,
  QrCode
} from "lucide-react";
import type { SmartPosDeviceScreen } from "../smartPosUi";

const MiniBrand = ({ large }: { large: boolean }) => (
  <img
    src={vnpayPosLogo}
    alt=""
    draggable={false}
    className={`w-auto shrink-0 object-contain select-none ${large ? "h-7" : "h-4.5"}`}
  />
);

/** Ô gợi ý thao tác trên máy (QR, quẹt/cắm, chạm): nền xanh nhạt, icon trong vòng tròn trắng. */
const DeviceOption = ({
  icon: Icon,
  large,
  children
}: {
  icon: LucideIcon;
  large: boolean;
  children: React.ReactNode;
}) => (
  <span
    className={`flex flex-col items-center rounded-lg border border-[#005baa]/15 bg-[#f0f6fc] font-medium text-[#0b4f8f] ${
      large
        ? "gap-1.5 px-3 py-2 text-xs leading-snug"
        : "gap-1 px-1.5 py-1 text-[9px] leading-tight"
    }`}
  >
    <span
      className={`grid place-items-center rounded-full bg-white shadow-[0_1px_2px_rgba(0,91,170,0.18)] ${
        large ? "size-8" : "size-5"
      }`}
    >
      <Icon size={large ? 18 : 12} className="text-[#005baa]" strokeWidth={2.2} />
    </span>
    {children}
  </span>
);

const SCREEN_CLASS: Partial<Record<SmartPosDeviceScreen, string>> = {
  success: "bg-[#f6ffed]",
  failed: "bg-[#fff1f0]",
  unknown: "bg-[#fff7e6]",
  idle: "bg-[#e5e7eb] text-gray-500"
};

/**
 * Minh họa màn hình máy SmartPOS (không phải dữ liệu thật của máy): khách thanh toán trên máy, Electron
 * không hiện mã QR. `large` cho màn hình phụ hướng về khách.
 */
const SmartPosDevice = ({
  screen,
  amount,
  large = false
}: {
  screen: SmartPosDeviceScreen;
  amount: number;
  large?: boolean;
}) => {
  const iconSize = large ? 44 : 30;

  const content = (() => {
    switch (screen) {
      case "connecting":
        return (
          <>
            <MiniBrand large={large} />
            <LoaderCircle size={iconSize} className="animate-spin text-[#005baa]" />
            <span>Đang gửi tới VNPay…</span>
          </>
        );
      case "pay":
        return (
          <>
            <MiniBrand large={large} />
            <span className={`font-extrabold text-[#005baa] ${large ? "text-2xl" : "text-[15px]"}`}>
              {formatMoney(amount)}
            </span>
            <div className={`flex ${large ? "gap-2" : "gap-1.5"}`}>
              <DeviceOption icon={CreditCard} large={large}>
                Quẹt/cắm
              </DeviceOption>
              <DeviceOption icon={Nfc} large={large}>
                Chạm
              </DeviceOption>
            </div>
            <span className={`text-gray-500 ${large ? "text-[11px]" : "text-[9px]"}`}>
              Mời khách đưa thẻ
            </span>
          </>
        );
      case "payQr":
        return (
          <>
            <MiniBrand large={large} />
            <span className={`font-extrabold text-[#005baa] ${large ? "text-2xl" : "text-[15px]"}`}>
              {formatMoney(amount)}
            </span>
            <DeviceOption icon={QrCode} large={large}>
              <span>
                Mã QR hiện
                <br />
                trên máy này
              </span>
            </DeviceOption>
            <span className={`text-gray-500 ${large ? "text-[11px]" : "text-[9px]"}`}>
              Khách quét bằng app ngân hàng
            </span>
          </>
        );
      case "processing":
        return (
          <>
            <MiniBrand large={large} />
            <LoaderCircle size={iconSize} className="animate-spin text-[#005baa]" />
            <span>
              <b>Đang xử lý thẻ…</b>
              <br />
              Vui lòng không rút thẻ
            </span>
          </>
        );
      case "cancelling":
        return (
          <>
            <MiniBrand large={large} />
            <Hourglass size={iconSize} className="animate-pulse" />
            <span>Đang hủy giao dịch…</span>
          </>
        );
      case "success":
        return (
          <>
            <CircleCheck size={iconSize} className="text-[#389e0d]" />
            <b className="text-[13px] text-[#237804]">Thành công</b>
            <span className="text-[15px] font-extrabold text-[#237804]">{formatMoney(amount)}</span>
          </>
        );
      case "failed":
        return (
          <>
            <CircleX size={iconSize} className="text-[#cf1322]" />
            <b className="text-[13px] text-[#cf1322]">Không thành công</b>
          </>
        );
      case "unknown":
        return (
          <>
            <CircleHelp size={iconSize} className="text-[#d46b08]" />
            <b className="text-xs text-[#ad4e00]">
              Xem kết quả
              <br />
              trên máy này
            </b>
          </>
        );
      default:
        return (
          <>
            <MiniBrand large={large} />
            <span>Sẵn sàng</span>
          </>
        );
    }
  })();

  return (
    <div
      aria-hidden="true"
      className={`relative bg-[linear-gradient(160deg,#2b3445,#161b26)] shadow-[0_10px_24px_rgba(15,23,42,0.22),inset_0_1px_0_rgba(255,255,255,0.12)] before:absolute before:-top-1.5 before:right-7.5 before:left-7.5 before:h-2 before:rounded-t before:bg-[#0f131b] after:absolute after:left-1/2 after:-translate-x-1/2 after:rounded-sm after:bg-gray-600 ${
        large
          ? "h-90 w-62.5 rounded-[34px] px-4 pt-4.5 pb-13.5 after:bottom-5.5 after:h-2 after:w-15"
          : "mt-3.5 h-53.5 w-37.5 rounded-[22px] px-2.5 pt-3 pb-8.5 after:bottom-3 after:h-1.5 after:w-8.5"
      }`}
    >
      <div
        className={`flex h-full flex-col items-center justify-center gap-1.5 overflow-hidden rounded-xl p-2 text-center leading-tight text-gray-800 ${
          large ? "gap-2.5 text-[15px]" : "text-[11px]"
        } ${SCREEN_CLASS[screen] ?? "bg-white"}`}
      >
        {content}
      </div>
    </div>
  );
};

export default SmartPosDevice;
