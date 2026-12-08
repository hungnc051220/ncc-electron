import { Checkbox, Form, Input, Modal } from "antd";
import { useEffect, useState } from "react";

const LINK_PATTERN = /^(https?:\/\/|mailto:|tel:|\/|#)/i;

/** Thêm `https://` khi người dùng gõ "chieuphimquocgia.com.vn". */
export const normalizeLinkUrl = (value: string) => {
  const trimmed = value.trim();
  if (!trimmed || LINK_PATTERN.test(trimmed)) return trimmed;
  if (/^[\w.-]+@[\w.-]+\.\w+$/.test(trimmed)) return `mailto:${trimmed}`;
  return `https://${trimmed}`;
};

export interface LinkValues {
  href: string;
  text: string;
  newTab: boolean;
}

interface LinkDialogProps {
  open: boolean;
  initial: LinkValues;
  /** Đang sửa liên kết có sẵn (hiện nút Gỡ liên kết). */
  editing: boolean;
  /** Có vùng chọn: không cần nhập chữ hiển thị. */
  hasSelection: boolean;
  onSubmit: (values: LinkValues) => void;
  onRemove: () => void;
  onClose: () => void;
}

export const LinkDialog = ({
  open,
  initial,
  editing,
  hasSelection,
  onSubmit,
  onRemove,
  onClose
}: LinkDialogProps) => {
  const [form] = Form.useForm<LinkValues>();
  useEffect(() => {
    if (open) form.setFieldsValue(initial);
  }, [form, initial, open]);

  const submit = async () => {
    const values = await form.validateFields();
    onSubmit({ ...values, href: normalizeLinkUrl(values.href) });
  };

  return (
    <Modal
      open={open}
      title={editing ? "Sửa liên kết" : "Chèn liên kết"}
      okText={editing ? "Cập nhật" : "Chèn"}
      cancelText="Hủy"
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
      footer={(_, { OkBtn, CancelBtn }) => (
        <div className="flex items-center justify-between">
          <span>
            {editing && (
              <button
                type="button"
                className="cursor-pointer border-0 bg-transparent text-(--ant-color-error)"
                onClick={onRemove}
              >
                Gỡ liên kết
              </button>
            )}
          </span>
          <span className="flex gap-2">
            <CancelBtn />
            <OkBtn />
          </span>
        </div>
      )}
    >
      <Form form={form} layout="vertical" initialValues={initial} onFinish={() => void submit()}>
        <Form.Item
          name="href"
          label="Địa chỉ liên kết"
          rules={[
            { required: true, whitespace: true, message: "Vui lòng nhập địa chỉ" },
            {
              validator: (_, value: string) =>
                !value || !/^\s*(javascript|data|vbscript):/i.test(value)
                  ? Promise.resolve()
                  : Promise.reject(new Error("Địa chỉ không hợp lệ"))
            }
          ]}
        >
          <Input autoFocus placeholder="https://chieuphimquocgia.com.vn/..." />
        </Form.Item>
        {!hasSelection && (
          <Form.Item name="text" label="Chữ hiển thị">
            <Input placeholder="Để trống sẽ hiện địa chỉ liên kết" />
          </Form.Item>
        )}
        <Form.Item name="newTab" valuePropName="checked" className="mb-0!">
          <Checkbox>Mở trong tab mới</Checkbox>
        </Form.Item>
      </Form>
    </Modal>
  );
};

interface ImageUrlDialogProps {
  open: boolean;
  onSubmit: (values: { src: string; alt: string }) => void;
  onClose: () => void;
}

/** Chèn ảnh bằng URL (ảnh đã có trên Cloudinary/website): kiểm tra ảnh tải được trước khi chèn. */
export const ImageUrlDialog = ({ open, onSubmit, onClose }: ImageUrlDialogProps) => {
  const [form] = Form.useForm<{ src: string; alt: string }>();
  const src = Form.useWatch("src", form);
  const [status, setStatus] = useState<"idle" | "ok" | "error">("idle");

  useEffect(() => {
    if (!src || !/^https?:\/\//i.test(src.trim())) {
      setStatus("idle");
      return;
    }
    let cancelled = false;
    const probe = new Image();
    probe.onload = () => !cancelled && setStatus("ok");
    probe.onerror = () => !cancelled && setStatus("error");
    probe.src = src.trim();
    return () => {
      cancelled = true;
    };
  }, [src]);

  const submit = async () => {
    const values = await form.validateFields();
    onSubmit({ src: values.src.trim(), alt: values.alt?.trim() ?? "" });
    form.resetFields();
  };

  return (
    <Modal
      open={open}
      title="Chèn ảnh từ URL"
      okText="Chèn ảnh"
      cancelText="Hủy"
      okButtonProps={{ disabled: status === "error" }}
      onOk={() => void submit()}
      onCancel={onClose}
      destroyOnHidden
    >
      <Form form={form} layout="vertical">
        <Form.Item
          name="src"
          label="Địa chỉ ảnh"
          rules={[
            { required: true, message: "Vui lòng nhập địa chỉ ảnh" },
            {
              pattern: /^\s*https?:\/\/\S+$/i,
              message: "Địa chỉ ảnh phải bắt đầu bằng http:// hoặc https://"
            }
          ]}
          validateStatus={status === "error" ? "error" : undefined}
          help={status === "error" ? "Không tải được ảnh từ địa chỉ này" : undefined}
        >
          <Input autoFocus placeholder="https://res.cloudinary.com/..." />
        </Form.Item>
        <Form.Item name="alt" label="Mô tả ảnh (Alt text)">
          <Input placeholder="Mô tả ngắn nội dung ảnh (tốt cho SEO và người khiếm thị)" />
        </Form.Item>
        {status === "ok" && (
          <img
            src={src.trim()}
            alt=""
            className="mx-auto block max-h-48 max-w-full rounded border border-(--ant-color-border-secondary)"
          />
        )}
      </Form>
    </Modal>
  );
};
