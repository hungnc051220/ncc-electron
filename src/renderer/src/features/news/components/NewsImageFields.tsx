import { DeleteOutlined, PlusOutlined, UploadOutlined } from "@ant-design/icons";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { NewsCoverSource } from "@shared/types";
import { Alert, Button, Image, Tag, Tooltip, Upload } from "antd";
import { useState } from "react";
import { NEWS_IMAGE_ACCEPT, validateNewsImageFile } from "../news.utils";

const COVER_SOURCE_LABEL: Record<NewsCoverSource, string> = {
  IMAGE_URL: "Ảnh tải lên",
  LEGACY_PICTURE: "Ảnh từ hệ thống cũ",
  NONE: "Chưa có ảnh"
};

interface UploadProps {
  imageMaxBytes: number;
  uploadImage: (file: File) => Promise<string>;
  disabled?: boolean;
}

/** Tải một file đã kiểm tra; trả URL hoặc `null` (đã báo lỗi). */
const useCheckedUpload = ({ imageMaxBytes, uploadImage }: UploadProps) => {
  const { message } = useAntdApp();
  const [uploading, setUploading] = useState(false);
  const upload = async (file: File) => {
    const error = validateNewsImageFile(file, imageMaxBytes);
    if (error) {
      message.error(error);
      return null;
    }
    setUploading(true);
    try {
      return await uploadImage(file);
    } catch {
      message.error("Không tải được ảnh lên, vui lòng thử lại.");
      return null;
    } finally {
      setUploading(false);
    }
  };
  return { upload, uploading };
};

interface NewsCoverFieldProps extends UploadProps {
  /** Ảnh đang lưu của bài (đọc từ `ImageUrl`, hoặc `PictureId` của hệ thống cũ). */
  storedUrl: string | null;
  storedSource: NewsCoverSource;
  /** `undefined` giữ ảnh đang lưu, `null` gỡ ảnh, URL = ảnh mới. */
  value: string | null | undefined;
  /** `NEWS_COVER_IMAGE_WRITE_ENABLED` của backend. */
  writeEnabled: boolean;
  onChange: (value: string | null | undefined) => void;
}

export const NewsCoverField = ({
  storedUrl,
  storedSource,
  value,
  writeEnabled,
  onChange,
  disabled,
  ...uploadProps
}: NewsCoverFieldProps) => {
  const { upload, uploading } = useCheckedUpload(uploadProps);
  const shownUrl = value === undefined ? storedUrl : value;
  const label =
    value === undefined
      ? COVER_SOURCE_LABEL[storedUrl ? storedSource : "NONE"]
      : value === null
        ? "Sẽ gỡ ảnh khi lưu"
        : "Ảnh mới (lưu để áp dụng)";

  return (
    <div className="flex flex-col gap-2">
      {shownUrl ? (
        <Image
          src={shownUrl}
          alt="Ảnh đại diện"
          width="100%"
          className="max-h-48 rounded object-contain"
        />
      ) : (
        <div className="flex h-28 items-center justify-center rounded border border-dashed border-slate-300 text-xs text-slate-500 dark:border-slate-600">
          Không có ảnh đại diện
        </div>
      )}
      <Tag className="m-0! self-start">{label}</Tag>
      {!writeEnabled && (
        <Alert
          type="warning"
          showIcon
          title="Chưa cho phép đổi ảnh đại diện"
          description="App khách hàng vẫn đọc ảnh bài viết từ hệ thống cũ nên sẽ không thấy ảnh mới. Bài viết giữ ảnh đại diện hiện tại cho tới khi bật tính năng này."
        />
      )}
      <div className="flex flex-wrap gap-2">
        <Tooltip
          title={writeEnabled ? undefined : "Chưa cho phép đổi ảnh đại diện theo cơ chế mới"}
        >
          <Upload
            accept={NEWS_IMAGE_ACCEPT}
            showUploadList={false}
            disabled={disabled || !writeEnabled || uploading}
            beforeUpload={(file) => {
              void upload(file).then((url) => url && onChange(url));
              return false;
            }}
          >
            <Button
              icon={<UploadOutlined />}
              loading={uploading}
              disabled={disabled || !writeEnabled}
            >
              {shownUrl ? "Đổi ảnh" : "Tải ảnh lên"}
            </Button>
          </Upload>
        </Tooltip>
        {shownUrl && (
          <Button
            icon={<DeleteOutlined />}
            disabled={disabled}
            onClick={() => onChange(value ? undefined : null)}
          >
            {value ? "Bỏ ảnh mới" : "Gỡ ảnh"}
          </Button>
        )}
        {value === null && storedUrl && (
          <Button type="link" disabled={disabled} onClick={() => onChange(undefined)}>
            Giữ ảnh cũ
          </Button>
        )}
      </div>
    </div>
  );
};

interface NewsGalleryFieldProps extends UploadProps {
  value: string[];
  max: number;
  onChange: (value: string[]) => void;
}

/** Nhiều ảnh của bài Giới thiệu (`News.PictureIds`). */
export const NewsGalleryField = ({
  value,
  max,
  onChange,
  disabled,
  ...uploadProps
}: NewsGalleryFieldProps) => {
  const { upload, uploading } = useCheckedUpload(uploadProps);
  const full = value.length >= max;

  return (
    <div className="flex flex-col gap-2">
      <div className="grid grid-cols-3 gap-2">
        {value.map((url, index) => (
          <div key={url} className="relative">
            <Image
              src={url}
              alt={`Ảnh ${index + 1}`}
              className="aspect-square rounded object-cover"
            />
            {!disabled && (
              <Button
                size="small"
                danger
                className="absolute! top-1 right-1"
                aria-label={`Bỏ ảnh ${index + 1}`}
                icon={<DeleteOutlined />}
                onClick={() => onChange(value.filter((item) => item !== url))}
              />
            )}
          </div>
        ))}
      </div>
      <Upload
        accept={NEWS_IMAGE_ACCEPT}
        multiple
        showUploadList={false}
        disabled={disabled || full || uploading}
        beforeUpload={(file, files) => {
          // Tải tuần tự theo thứ tự chọn; dừng khi đủ số ảnh tối đa.
          if (file !== files[0]) return false;
          void (async () => {
            let next = [...value];
            for (const item of files) {
              if (next.length >= max) break;
              const url = await upload(item);
              if (url && !next.includes(url)) {
                next = [...next, url];
                onChange(next);
              }
            }
          })();
          return false;
        }}
      >
        <Button icon={<PlusOutlined />} loading={uploading} disabled={disabled || full}>
          Thêm ảnh ({value.length}/{max})
        </Button>
      </Upload>
    </div>
  );
};
