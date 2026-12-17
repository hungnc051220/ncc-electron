import { Tooltip, Typography } from "antd";
import { describeInvoiceError } from "../invoiceError.utils";

/** Nguyên nhân bằng tiếng Việt; rê chuột để xem lỗi gốc khi cần báo kỹ thuật. */
const InvoiceErrorText = ({ error }: { error: string }) => (
  <Tooltip title={`Lỗi gốc: ${error}`}>
    <Typography.Text type="danger">{describeInvoiceError(error)}</Typography.Text>
  </Tooltip>
);

export default InvoiceErrorText;
