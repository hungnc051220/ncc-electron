import type { InvoiceCustomerDisplayData } from "@shared/types";
import { ReceiptText } from "lucide-react";

interface Row {
  label: string;
  value?: string;
  /** Chữ số dễ nhầm (MST, email): chữ to hơn, cách chữ rộng hơn. */
  emphasize?: boolean;
}

const buildRows = (data: InvoiceCustomerDisplayData): Row[] =>
  data.invoiceType === "business"
    ? [
        { label: "Tên đơn vị", value: data.partyA },
        { label: "Mã số thuế", value: data.taxCode, emphasize: true },
        { label: "Địa chỉ", value: data.address },
        { label: "Email nhận hóa đơn", value: data.email, emphasize: true },
        { label: "Số điện thoại", value: data.phoneNumber },
        { label: "Người mua hàng / đại diện", value: data.representative }
      ]
    : [
        { label: "Họ tên người mua", value: data.partyA },
        { label: "Mã số thuế", value: data.taxCode, emphasize: true },
        { label: "Email nhận hóa đơn", value: data.email, emphasize: true },
        { label: "Số điện thoại", value: data.phoneNumber },
        { label: "Số căn cước công dân", value: data.citizenId }
      ];

/**
 * Màn hình phụ hướng về khách khi thu ngân nhập form "Lấy hóa đơn": hiện đúng những gì đang nhập để khách đọc
 * lại trước khi thanh toán. Không có nút; sai thì khách báo thu ngân sửa.
 */
const InvoiceCustomerView = ({ data }: { data: InvoiceCustomerDisplayData }) => {
  const rows = buildRows(data);
  return (
    <div
      data-testid="invoice-customer-view"
      className="fixed inset-0 z-1000 flex flex-col justify-center bg-[radial-gradient(circle_at_20%_10%,#eef0ff,#ffffff_55%)] px-20 py-10 dark:bg-[radial-gradient(circle_at_20%_10%,#1b1d33,#0a0a0a_55%)]"
    >
      <div className="mx-auto w-full max-w-5xl">
        <p className="flex items-center gap-3 text-xl font-semibold text-primary dark:text-indigo-300">
          <ReceiptText size={28} />
          Hóa đơn điện tử · {data.invoiceType === "business" ? "Đơn vị / công ty" : "Cá nhân"}
        </p>
        <h2 className="mt-3 mb-2 text-[40px] leading-tight font-bold text-gray-900 dark:text-white">
          Quý khách vui lòng kiểm tra thông tin hóa đơn
        </h2>
        <p className="mb-7 text-xl text-trunks dark:text-white/65">
          Hóa đơn được xuất ngay sau khi thanh toán và <b>không sửa được</b>. Thông tin chưa đúng,
          quý khách vui lòng báo nhân viên sửa trước khi thanh toán.
        </p>
        <dl className="divide-y divide-primary/10 rounded-2xl border border-primary/20 bg-white/70 px-8 dark:bg-white/5">
          {rows.map((row) => (
            <div key={row.label} className="grid grid-cols-[280px_1fr] items-baseline gap-6 py-4">
              <dt className="text-lg text-trunks dark:text-white/65">{row.label}</dt>
              <dd
                className={
                  row.emphasize
                    ? "m-0 text-[32px] font-bold tracking-wider break-all text-gray-900 tabular-nums dark:text-white"
                    : "m-0 text-2xl font-semibold break-words text-gray-900 dark:text-white"
                }
              >
                {row.value || <span className="font-normal text-slate-400">—</span>}
              </dd>
            </div>
          ))}
        </dl>
      </div>
    </div>
  );
};

export default InvoiceCustomerView;
