/**
 * Nhãn "VNPAY · SmartPOS" theo preview đã duyệt. Không dùng ảnh logo VNPAY QR của màn VNPayQR để thu ngân
 * không nhầm hai phương thức (logo SmartPOS chính thức: câu hỏi còn mở với PO).
 */
const SmartPosBrand = ({ large = false }: { large?: boolean }) => (
  <span
    className={`inline-flex items-center gap-2 ${large ? "h-9" : "h-7"}`}
    aria-label="VNPay SmartPOS"
  >
    <span
      className={`font-serif leading-none font-black tracking-[-0.5px] ${large ? "text-[30px]" : "text-[22px]"}`}
    >
      <span className="text-[#ed1c24]">VN</span>
      <span className="text-[#005baa] dark:text-[#4f9be0]">PAY</span>
    </span>
    <span
      className={`rounded bg-[#005baa] font-bold tracking-[0.02em] text-white ${
        large ? "px-2.5 py-0.5 text-base" : "px-1.75 py-0.5 text-xs"
      }`}
    >
      SmartPOS
    </span>
  </span>
);

export default SmartPosBrand;
