import { api } from "@renderer/api/client";
import {
  ApiResponse,
  InvoiceIssueMode,
  InvoiceProps,
  LatestInvoiceBuyer,
  MissingInvoiceList,
  PendingInvoiceList
} from "@shared/types";
import queryString from "query-string";

export interface InvoicesQuery {
  current: number;
  pageSize: number;
  orderId?: number;
}

/** Ngày bán, dạng YYYY-MM-DD, gồm cả hai đầu. Bỏ trống: 30 ngày gần nhất. Tối đa 92 ngày. */
export interface MissingInvoicesQuery {
  fromDate?: string;
  toDate?: string;
}

export interface InvoiceDto {
  orderId: number;
  invoiceType?: InvoiceProps["invoiceType"];
  partyA?: string;
  address?: string;
  taxCode?: string;
  phoneNumber?: string;
  email?: string;
  citizenId?: string;
  representative?: string;
  position?: string;
  imageUrl?: string;
  note?: string;
}

/** "Lấy hóa đơn" gửi kèm lúc tạo đơn (`invoiceRequest`): backend tự xuất ngay khi đơn đã thanh toán. */
export interface InvoiceRequestDto {
  issueMode: InvoiceIssueMode;
  invoiceType: InvoiceProps["invoiceType"];
  partyA?: string;
  address?: string;
  taxCode?: string;
  phoneNumber?: string;
  email?: string;
  citizenId?: string;
  representative?: string;
  note?: string;
}

export interface UpdateStatusInvoiceDto {
  status: "new" | "processing" | "completed";
}

export const invoicesApi = {
  getAll: async (params: InvoicesQuery): Promise<ApiResponse<InvoiceProps>> => {
    const { current, pageSize, orderId } = params;

    const filter: Record<string, unknown> = {};

    if (orderId) {
      filter.orderId = orderId;
    }

    const queryObject: Record<string, unknown> = {
      current,
      pageSize,
      sort: "createdAt.desc"
    };

    if (Object.keys(filter).length > 0) {
      queryObject.filter = JSON.stringify(filter);
    }

    const query = queryString.stringify(queryObject, {
      skipEmptyString: true,
      skipNull: true
    });

    const res = await api.get(`/api/pos/invoices?${query}`);

    return res.data;
  },
  getDetail: async (id: number): Promise<InvoiceProps> => {
    const res = await api.get(`/api/pos/invoices/${id}`);
    return res.data;
  },
  create: async (dto: InvoiceDto) => {
    const res = await api.post("/api/pos/invoices", dto);
    return res.data;
  },
  update: async (id: number, dto: InvoiceDto) => {
    const res = await api.patch(`/api/pos/invoices/${id}`, dto);
    return res.data;
  },
  updateStatus: async (id: number, dto: UpdateStatusInvoiceDto) => {
    const res = await api.patch(`/api/pos/invoices/${id}/status`, dto);
    return res.data;
  },
  /** Yêu cầu "Lấy hóa đơn" xuất lỗi (hoặc quá 10 phút chưa được xuất) của đơn đã thanh toán, chưa có hóa đơn. */
  getPending: async (): Promise<PendingInvoiceList> => {
    const res = await api.get("/api/pos/invoices/pending");
    return res.data;
  },
  /** Đơn đã thanh toán nhưng chưa có hóa đơn, gồm cả hóa đơn khách lẻ xuất lỗi. */
  getMissing: async (params: MissingInvoicesQuery): Promise<MissingInvoiceList> => {
    const res = await api.get("/api/pos/invoices/missing", { params });
    return res.data;
  },
  /** Thông tin người mua ở lần lấy hóa đơn gần nhất của khách; `null` khi khách chưa từng lấy. */
  getLatestBuyer: async (customerId: number): Promise<LatestInvoiceBuyer | null> => {
    const res = await api.get(`/api/pos/invoices/latest-buyer?customerId=${customerId}`);
    // Backend trả body rỗng khi không có dữ liệu.
    return res.data && typeof res.data === "object" ? res.data : null;
  },
  /** Kế toán xuất lại hóa đơn bị lỗi: yêu cầu chuyển "Đang xử lý", cron gửi Viettel. */
  issue: async (id: number): Promise<InvoiceProps> => {
    const res = await api.post(`/api/pos/invoices/${id}/issue`, {});
    return res.data;
  }
};
