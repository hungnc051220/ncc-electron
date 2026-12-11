import { Form, Input } from "antd";

interface TypedCodeFieldProps {
  /** Mã đại lý người dùng phải gõ lại để xác nhận thao tác khó hoàn tác. */
  code: string;
  className?: string;
}

/** Xác nhận hai bước: gõ đúng mã đại lý (không phân biệt hoa thường) mới cho thực hiện. */
const TypedCodeField = ({ code, className = "mb-0" }: TypedCodeFieldProps) => (
  <Form.Item
    name="confirmCode"
    className={className}
    label={
      <span>
        Gõ mã đại lý <b>{code}</b> để xác nhận
      </span>
    }
    rules={[
      {
        validator: (_, value: string | undefined) =>
          value?.trim().toUpperCase() === code
            ? Promise.resolve()
            : Promise.reject(new Error("Mã xác nhận không khớp"))
      }
    ]}
  >
    <Input autoComplete="off" placeholder={code} aria-label="Mã đại lý xác nhận" />
  </Form.Item>
);

export default TypedCodeField;
