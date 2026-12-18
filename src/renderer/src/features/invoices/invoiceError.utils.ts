/**
 * Lỗi xuất hóa đơn (mã của Viettel, của cổng Viettel hoặc lỗi mạng) đổi sang câu kế toán hiểu và biết phải làm gì.
 * So khớp theo phần đầu/từ khóa vì backend cắt lý do còn 50 ký tự. Lỗi lạ hiện nguyên văn.
 */
const RULES: readonly { pattern: RegExp; text: string }[] = [
  {
    pattern: /INVALID_BUYER_TAX_CODE/i,
    text: "Mã số thuế người mua không hợp lệ. Sửa mã số thuế rồi bấm Xuất lại"
  },
  {
    pattern: /INVOICE_SERIAL_NOT_FOUND/i,
    text: "Ký hiệu hóa đơn chưa có trên Viettel. Báo kỹ thuật"
  },
  { pattern: /^unauthorized$/i, text: "Không đăng nhập được Viettel. Báo kỹ thuật" },
  { pattern: /MAX_LENGTH/i, text: "Thông tin trên hóa đơn quá dài. Báo kỹ thuật" },
  {
    pattern: /timeout|timed out|ECONN|ENOTFOUND|EAI_AGAIN|socket hang up|Failed to cancel request/i,
    text: "Mất kết nối khi xuất hóa đơn. Kiểm tra trên vinvoice, nếu chưa có thì bấm Xuất lại"
  },
  {
    pattern:
      /^GENERAL$|^error\.http\.5|RoutingFilter|RouteFilter|^Request processing failed|^Request failed with status code 5/i,
    text: "Hệ thống hóa đơn đang lỗi. Bấm Xuất lại sau ít phút, vẫn lỗi thì báo kỹ thuật"
  },
  {
    // Đơn cũ: backend từng lưu mã HTTP thay cho nội dung lỗi.
    pattern: /^\d{3}$/,
    text: "Bị từ chối khi xuất, hệ thống không lưu chi tiết. Bấm Xuất lại để xem lý do"
  }
];

const LEGACY_PREFIX = /^E-invoice issuance failed( for order \d+)?:\s*/;

export const describeInvoiceError = (raw: string) => {
  const message = raw.replace(LEGACY_PREFIX, "").trim();
  return RULES.find(({ pattern }) => pattern.test(message))?.text ?? message;
};
