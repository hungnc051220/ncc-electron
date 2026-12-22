import { Modal } from "antd";
import { useEffect, useMemo, useState } from "react";
import { toPreviewDocument, WEBSITE_PREVIEW_VIEWPORT_WIDTH } from "../news.utils";

interface NewsPreviewModalProps {
  open: boolean;
  title: string;
  html: string;
  onClose: () => void;
  /** Trang dựng sẵn (vd trang Giá vé); không truyền = trang chi tiết bài viết của website. */
  previewDocument?: string;
}

/**
 * Theo dõi độ rộng/cao của khung chứa để thu nhỏ trang website (khổ desktop) cho vừa modal. Dùng callback ref: khung
 * chỉ có khi modal mở (`destroyOnHidden`), nên observer phải gắn lúc khung xuất hiện chứ không phải lúc component mount.
 */
const useBoxSize = () => {
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    if (!element) return undefined;
    const observer = new ResizeObserver(([entry]) =>
      setSize({ width: entry.contentRect.width, height: entry.contentRect.height })
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return { ref: setElement, size };
};

/**
 * Xem trước bài như trang chi tiết trên website, trong iframe không chạy script. Trang được dựng ở khổ desktop của
 * website (màn hình 1920px, vùng nội dung 1440px canh giữa) rồi thu nhỏ cho vừa modal, để chữ, ảnh theo % và chỗ xuống dòng giống hệt website.
 */
const NewsPreviewModal = ({
  open,
  title,
  html,
  onClose,
  previewDocument
}: NewsPreviewModalProps) => {
  const document = useMemo(
    () => (open ? (previewDocument ?? toPreviewDocument(title || "(Chưa có tiêu đề)", html)) : ""),
    [html, open, previewDocument, title]
  );
  const { ref, size } = useBoxSize();
  const scale = size.width > 0 ? Math.min(1, size.width / WEBSITE_PREVIEW_VIEWPORT_WIDTH) : 1;

  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width="96vw"
      centered
      destroyOnHidden
      title="Xem trước trên website"
    >
      <div ref={ref} className="h-[82vh] w-full overflow-hidden rounded-md bg-[#10141b]">
        <iframe
          title="Xem trước bài viết"
          sandbox=""
          srcDoc={document}
          className="block origin-top-left border-0"
          style={{
            width: WEBSITE_PREVIEW_VIEWPORT_WIDTH,
            height: size.height / scale || "100%",
            transform: `scale(${scale})`
          }}
        />
      </div>
    </Modal>
  );
};

export default NewsPreviewModal;
