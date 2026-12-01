import { formatMoney } from "@renderer/lib/utils";
import {
  CircleCheck,
  CircleHelp,
  CircleX,
  CreditCard,
  Hourglass,
  LoaderCircle,
  Nfc,
  Smartphone
} from "lucide-react";
import type { SmartPosDeviceScreen } from "../smartPosUi";

const MiniBrand = () => (
  <span className="font-serif text-[13px] font-black">
    <span className="text-[#ed1c24]">VN</span>
    <span className="text-[#005baa]">PAY</span>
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
  const optionIconSize = large ? 26 : 18;

  const content = (() => {
    switch (screen) {
      case "connecting":
        return (
          <>
            <MiniBrand />
            <LoaderCircle size={iconSize} className="animate-spin text-[#005baa]" />
            <span>Đang nhận yêu cầu…</span>
          </>
        );
      case "pay":
        return (
          <>
            <MiniBrand />
            <span className={`font-extrabold text-[#005baa] ${large ? "text-2xl" : "text-[15px]"}`}>
              {formatMoney(amount)}
            </span>
            <div className="flex gap-2">
              <span className="flex flex-col items-center gap-0.5 rounded-md border border-gray-200 px-1.5 py-1">
                <CreditCard size={optionIconSize} className="text-[#005baa]" />
                Quẹt/cắm
              </span>
              <span className="flex flex-col items-center gap-0.5 rounded-md border border-gray-200 px-1.5 py-1">
                <Nfc size={optionIconSize} className="text-[#005baa]" />
                Chạm
              </span>
            </div>
            <span className="text-[10px] text-gray-500">Mời khách đưa thẻ</span>
          </>
        );
      case "payQr":
        return (
          <>
            <MiniBrand />
            <span className={`font-extrabold text-[#005baa] ${large ? "text-2xl" : "text-[15px]"}`}>
              {formatMoney(amount)}
            </span>
            <span className="flex flex-col items-center gap-0.5 rounded-md border border-gray-200 px-1.5 py-1">
              <Smartphone size={optionIconSize} className="text-[#005baa]" />
              Mã QR hiện
              <br />
              trên máy này
            </span>
            <span className="text-[10px] text-gray-500">Khách quét bằng app ngân hàng</span>
          </>
        );
      case "processing":
        return (
          <>
            <MiniBrand />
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
            <MiniBrand />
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
            <MiniBrand />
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
