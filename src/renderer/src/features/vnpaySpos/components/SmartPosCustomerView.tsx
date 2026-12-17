import { formatMoney } from "@renderer/lib/utils";
import type { SmartPosCustomerDisplayData } from "@shared/types";
import dayjs from "dayjs";
import { Pointer } from "lucide-react";
import SmartPosBrand from "./SmartPosBrand";
import SmartPosDevice from "./SmartPosDevice";

/**
 * Màn hình phụ hướng về khách khi thu ngân chờ thanh toán SmartPOS: không có nút, chữ lớn, nêu hình thức
 * đã chọn và hướng khách sang máy SmartPOS ở quầy.
 */
const SmartPosCustomerView = ({ data }: { data: SmartPosCustomerDisplayData }) => {
  const isQr = data.paymentType === "VNPAY_QRCODE";
  return (
    <div
      data-testid="spos-customer-view"
      className="fixed inset-0 z-1000 grid grid-cols-[1fr_1.1fr] items-center gap-15 bg-[radial-gradient(circle_at_20%_10%,#eef0ff,#ffffff_55%)] px-17.5 py-10 dark:bg-[radial-gradient(circle_at_20%_10%,#1b1d33,#0a0a0a_55%)]"
    >
      <div className="flex justify-center">
        <SmartPosDevice screen={isQr ? "payQr" : "pay"} amount={data.amount} large />
      </div>
      <div>
        <SmartPosBrand large />
        <h2 className="mt-3.5 mb-2.5 text-[40px] leading-tight font-bold text-gray-900 dark:text-white">
          Vui lòng thanh toán trên máy SmartPOS
        </h2>
        <p className="mb-6.5 text-xl text-trunks dark:text-white/65">
          Hình thức: <b>{isQr ? "Quét mã QR" : "Thanh toán thẻ"}</b>.{" "}
          {isQr
            ? "Quét mã QR hiện trên máy SmartPOS bằng ứng dụng ngân hàng."
            : "Chạm, quẹt hoặc cắm thẻ vào máy SmartPOS tại quầy."}
        </p>
        <div className="rounded-2xl border border-primary/20 bg-primary/5 px-6 py-4.5">
          <p className="text-base text-trunks dark:text-white/65">Số tiền cần thanh toán</p>
          <p className="text-[56px] leading-tight font-extrabold text-primary tabular-nums dark:text-indigo-300">
            {formatMoney(data.amount)}
          </p>
        </div>
        <div className="mt-4.5 flex flex-wrap gap-5.5 text-base text-trunks dark:text-white/65">
          <span>
            Phim: <b className="text-gray-900 dark:text-white">{data.filmName}</b>
          </span>
          <span>
            Ghế: <b className="text-gray-900 dark:text-white">{data.seats}</b>
          </span>
          <span>
            Suất:{" "}
            <b className="text-gray-900 dark:text-white">
              {dayjs(data.projectTime).format("HH:mm")} ·{" "}
              {dayjs(data.projectDate).format("DD/MM/YYYY")}
            </b>
          </span>
        </div>
        <p className="mt-5.5 flex items-center gap-2.5 text-lg font-semibold text-[#0958d9] dark:text-[#3c89e8]">
          <Pointer size={26} />
          Máy SmartPOS ở ngay quầy thu ngân
        </p>
      </div>
    </div>
  );
};

export default SmartPosCustomerView;
