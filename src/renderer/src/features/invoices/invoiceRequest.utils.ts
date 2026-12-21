import { InvoiceStatus, type InvoiceIssueMode, type InvoiceProps } from "@shared/types";

/**
 * Kiểm tra giống backend (`findBuyerProblems` trong ncc-online-be-nestjs, `modules/invoice/utils/invoice-request.ts`)
 * để kế toán biết thiếu gì trước khi bấm Xuất lại. Backend vẫn kiểm lại và trả 400 nếu chưa hợp lệ.
 */
type BuyerDetails = Pick<InvoiceProps, "invoiceType" | "partyA" | "address" | "taxCode" | "email">;

/** MST đơn vị: 10 số, hoặc 10-3 số cho đơn vị phụ thuộc (chi nhánh). */
const BUSINESS_TAX_CODE = /^\d{10}(-\d{3})?$/;
/** MST cá nhân: 10 số, hoặc số định danh 12 số dùng làm MST từ 07/2025. */
const PERSONAL_TAX_CODE = /^(\d{10}|\d{12})$/;

const clean = (value?: string | null) => (value ?? "").trim();
export const normalizeTaxCode = (value?: string | null) => clean(value).replace(/\s+/g, "");

const CHECK_DIGIT_WEIGHTS = [31, 29, 23, 19, 17, 13, 7, 5, 3];

/**
 * Chữ số thứ 10 của MST là số kiểm tra. Backend không kiểm, nhưng Viettel từ chối MST sai số này sau khi
 * khách đã trả tiền, nên form tại quầy chặn trước. Số định danh 12 số không có quy tắc này.
 */
const hasValidCheckDigit = (taxCode: string) => {
  const digits = taxCode.slice(0, 10).split("").map(Number);
  const sum = CHECK_DIGIT_WEIGHTS.reduce((total, weight, i) => total + weight * digits[i], 0);
  return 10 - (sum % 11) === digits[9];
};

const findTaxCodeFormatProblem = (
  buyer: Pick<BuyerDetails, "invoiceType" | "taxCode">
): string | null => {
  const taxCode = normalizeTaxCode(buyer.taxCode);
  if (!taxCode) return null;
  if (buyer.invoiceType === "business") {
    return BUSINESS_TAX_CODE.test(taxCode)
      ? null
      : "mã số thuế đơn vị phải gồm 10 chữ số hoặc dạng 10-3 chữ số";
  }
  return PERSONAL_TAX_CODE.test(taxCode) ? null : "mã số thuế cá nhân phải gồm 10 hoặc 12 chữ số";
};

/** Những điểm khiến hóa đơn chưa xuất được với thông tin hiện tại (rỗng: xuất được). */
export const findBuyerProblems = (buyer: BuyerDetails): string[] => {
  const business = buyer.invoiceType === "business";
  const missing: string[] = [];
  if (!clean(buyer.partyA)) missing.push(business ? "tên đơn vị" : "họ tên người mua");
  if (business && !normalizeTaxCode(buyer.taxCode)) missing.push("mã số thuế");
  if (business && !clean(buyer.address)) missing.push("địa chỉ");
  if (!clean(buyer.email)) missing.push("email nhận hóa đơn");

  const problems = missing.length ? [`Thiếu ${missing.join(", ")}`] : [];
  const formatProblem = findTaxCodeFormatProblem(buyer);
  return formatProblem ? [...problems, formatProblem] : problems;
};

/** Lỗi MST trên form nhập: sai định dạng hoặc sai số kiểm tra (null: trống hoặc hợp lệ). */
export const findTaxCodeProblem = (
  buyer: Pick<BuyerDetails, "invoiceType" | "taxCode">
): string | null => {
  const formatProblem = findTaxCodeFormatProblem(buyer);
  if (formatProblem) return formatProblem.charAt(0).toUpperCase() + formatProblem.slice(1);

  const taxCode = normalizeTaxCode(buyer.taxCode);
  if (!taxCode || taxCode.length === 12 || hasValidCheckDigit(taxCode)) return null;
  return "Mã số thuế không đúng, vui lòng kiểm tra lại từng số";
};

export const getIssueModeLabel = (issueMode?: InvoiceIssueMode | null) =>
  issueMode ? "Tự động" : "Xuất tay";

/**
 * Yêu cầu xuất tự động chỉ sửa được khi lỗi: đang xuất hoặc đã xuất thì thông tin đã nằm trên hóa đơn.
 * Hóa đơn của luồng xuất tay (vé hợp đồng) sửa như cũ.
 */
export const isInvoiceEditable = (invoice: Pick<InvoiceProps, "issueMode" | "status">) =>
  !invoice.issueMode || invoice.status === InvoiceStatus.FAILED;
