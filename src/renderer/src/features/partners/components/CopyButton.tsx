import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { Button, type ButtonProps } from "antd";
import { Copy } from "lucide-react";

interface CopyButtonProps extends Omit<ButtonProps, "onClick" | "icon"> {
  /** Giá trị cần sao chép; không bao giờ đưa vào thông báo, nhãn hay log. */
  value: string;
  /** Nhãn cho trình đọc màn hình / tooltip, vd "Sao chép Client ID". */
  label: string;
  successMessage?: string;
  /** Hiện chữ cạnh biểu tượng (mặc định chỉ biểu tượng). */
  text?: string;
}

/** Nút sao chép vào clipboard: thông báo chỉ nói đã sao chép, không lặp lại giá trị. */
const CopyButton = ({
  value,
  label,
  successMessage = "Đã sao chép",
  text,
  ...props
}: CopyButtonProps) => {
  const { message } = useAntdApp();

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(value);
      message.success(successMessage);
    } catch {
      message.error("Không sao chép được, vui lòng chọn và sao chép thủ công");
    }
  };

  return (
    <Button
      type={text ? "default" : "text"}
      size="small"
      icon={<Copy className="size-3.5" aria-hidden />}
      aria-label={label}
      title={label}
      onClick={() => void copy()}
      {...props}
    >
      {text}
    </Button>
  );
};

export default CopyButton;
