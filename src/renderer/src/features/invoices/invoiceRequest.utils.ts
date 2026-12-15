import type { InvoiceIssueMode, InvoiceProps } from "@shared/types";

/**
 * Kiểm tra giống backend (`findBuyerProblems` trong ncc-online-be-nestjs, `modules/invoice/utils/invoice-request.ts`)
 * để kế toán biết thiếu gì trước khi bấm Xuất. Backend vẫn kiểm lại và trả 400 nếu chưa hợp lệ.
 */
type BuyerDetails = Pick<InvoiceProps, "invoiceType" | "partyA" | "address" | "taxCode" | "email">;

/** MST đơn vị: 10 số, hoặc 10-3 số cho đơn vị phụ thuộc (chi nhánh). */
const BUSINESS_TAX_CODE = /^\d{10}(-\d{3})?$/;
/** MST cá nhân: 10 số, hoặc số định danh 12 số dùng làm MST từ 07/2025. */
const PERSONAL_TAX_CODE = /^(\d{10}|\d{12})$/;

const clean = (value?: string | null) => (value ?? "").trim();
const normalizeTaxCode = (value?: string | null) => clean(value).replace(/\s+/g, "");

const findTaxCodeFormatProblem = (buyer: BuyerDetails): string | null => {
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

export const ISSUE_MODE_LABELS: Record<InvoiceIssueMode, string> = {
  now: "Xuất ngay",
  later: "Xuất sau"
};

export const getIssueModeLabel = (issueMode?: InvoiceIssueMode | null) =>
  issueMode ? ISSUE_MODE_LABELS[issueMode] : "Xuất tay";
