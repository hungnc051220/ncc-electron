import vnpayPosLogo from "@renderer/assets/images/vnpaypos-horizontal.png";

/**
 * Logo VNPAY POS nằm ngang, nền trong suốt (ghép từ `vnpaypos.png`). Khác logo VNPAY QR của màn VNPayQR
 * nên thu ngân không nhầm hai phương thức.
 */
const SmartPosBrand = ({ large = false }: { large?: boolean }) => (
  <img
    src={vnpayPosLogo}
    alt="VNPay SmartPOS"
    draggable={false}
    className={`inline-block w-auto shrink-0 object-contain select-none ${large ? "h-14" : "h-8"}`}
  />
);

export default SmartPosBrand;
