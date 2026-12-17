import { OrderResponseProps } from "./order.types";

export interface InvoiceProps {
  id: number;
  orderId: number;
  partyA: string;
  address: string;
  taxCode: string;
  phoneNumber: string;
  email: string;
  citizenId: string;
  representative: string;
  position: string;
  imageUrl: string;
  note: string;
  status: InvoiceStatus;
  createdBy: number;
  createdAt: string;
  updatedBy: string;
  updatedAt: string;
  invoiceType: "personal" | "business";
  contractCode?: string;
  /** Yêu cầu "Lấy hóa đơn": now = tự xuất khi thanh toán; null = luồng xuất tay cũ (vé hợp đồng). */
  issueMode?: InvoiceIssueMode | null;
  /** Lý do lần xuất tự động gần nhất thất bại (thông báo của Viettel hoặc của hệ thống). */
  errorMessage?: string | null;
  order: OrderResponseProps;
}

/** Hóa đơn máy tính tiền phải xuất ngay khi bán: backend không nhận giá trị nào khác. */
export type InvoiceIssueMode = "now";

/** `GET /api/pos/invoices/latest-buyer`: điền sẵn form lấy hóa đơn. */
export type LatestInvoiceBuyer = {
  [Field in
    | "partyA"
    | "address"
    | "taxCode"
    | "phoneNumber"
    | "email"
    | "citizenId"
    | "representative"]?: string | null;
} & { invoiceType?: InvoiceProps["invoiceType"] | null };

/** `GET /api/pos/invoices/pending`: yêu cầu chờ kế toán xuất (cũ nhất trước, tối đa 500 dòng). */
export interface PendingInvoiceList {
  total: number;
  items: InvoiceProps[];
}

export enum InvoiceStatus {
  NEW = "new",
  PROCESSING = "processing",
  COMPLETED = "completed",
  /** Xuất tự động thất bại: kế toán sửa thông tin rồi xuất lại. */
  FAILED = "failed"
}
