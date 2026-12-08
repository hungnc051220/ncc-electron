import { Modal, Segmented } from "antd";
import { Monitor, Smartphone } from "lucide-react";
import { useMemo, useState } from "react";
import { toPreviewDocument } from "../news.utils";

type Device = "desktop" | "mobile";

interface NewsPreviewModalProps {
  open: boolean;
  title: string;
  short?: string | null;
  html: string;
  onClose: () => void;
}

/** Xem trước bài như trên website (máy tính/điện thoại), trong iframe không chạy script. */
const NewsPreviewModal = ({ open, title, short, html, onClose }: NewsPreviewModalProps) => {
  const [device, setDevice] = useState<Device>("desktop");
  const document = useMemo(
    () => (open ? toPreviewDocument(title || "(Chưa có tiêu đề)", html, short) : ""),
    [html, open, short, title]
  );
  return (
    <Modal
      open={open}
      onCancel={onClose}
      footer={null}
      width="min(1240px, 96vw)"
      centered
      destroyOnHidden
      title={
        <div className="flex items-center justify-between gap-4 pr-8">
          <span>Xem trước trên website</span>
          <Segmented<Device>
            size="small"
            value={device}
            onChange={setDevice}
            options={[
              { value: "desktop", label: "Máy tính", icon: <Monitor size={14} /> },
              { value: "mobile", label: "Điện thoại", icon: <Smartphone size={14} /> }
            ]}
          />
        </div>
      }
    >
      <div className="flex justify-center rounded-md bg-(--ant-color-fill-tertiary) p-3">
        <iframe
          title="Xem trước bài viết"
          sandbox=""
          srcDoc={document}
          className={`h-[72vh] rounded-md border-0 bg-[#10141b] shadow-md transition-[width] duration-200 ${
            device === "mobile" ? "w-[390px]" : "w-full"
          }`}
        />
      </div>
      <p className="mt-2 mb-0 text-xs text-(--ant-color-text-tertiary)">
        Mô phỏng trang chi tiết Tin tức/Khuyến mãi/Liên hoan phim. Trang Giới thiệu, Chính sách, U22
        của website bỏ style inline (màu, cỡ chữ, căn ảnh) khi hiển thị.
      </p>
    </Modal>
  );
};

export default NewsPreviewModal;
