import { Image } from "antd";
import type { ReactNode } from "react";
import { extractAuditImageUrls } from "../accessHistory.images";

interface AuditImageValueProps {
  /** Giá trị đã định dạng (chuỗi hiển thị) của một trường. */
  value: string;
  /** Cỡ ảnh thu nhỏ (px). */
  size?: number;
  /** Hiển thị khi giá trị không phải ảnh. */
  children: ReactNode;
  className?: string;
}

/** Giá trị là ảnh (mọi loại dữ liệu) thì hiện ảnh thu nhỏ, bấm để xem lớn; ngược lại giữ cách hiển thị chữ. */
const AuditImageValue = ({ value, size = 40, children, className }: AuditImageValueProps) => {
  const urls = extractAuditImageUrls(value);
  if (!urls.length) return <>{children}</>;

  return (
    <span className={`inline-flex flex-wrap items-center gap-1 ${className ?? ""}`}>
      <Image.PreviewGroup items={urls}>
        {urls.map((url, index) => (
          <Image
            key={`${url}-${index}`}
            src={url}
            alt={`Ảnh ${index + 1}`}
            width={size}
            height={size}
            className="rounded border border-app-border bg-white object-contain dark:bg-app-bg"
          />
        ))}
      </Image.PreviewGroup>
    </span>
  );
};

export default AuditImageValue;
