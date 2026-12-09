import { DeleteOutlined, InboxOutlined, LoadingOutlined, UndoOutlined } from "@ant-design/icons";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { Button, Image, Upload } from "antd";
import { useState, type ReactNode } from "react";
import { NEWS_IMAGE_ACCEPT, validateNewsImageFile } from "../news.utils";

/** Ghi chú định dạng/dung lượng hiện trong vùng kéo thả. */
const newsImageRuleText = (maxBytes: number) =>
  `JPG, PNG, WebP hoặc GIF · tối đa ${Math.round(maxBytes / 1024 / 1024)} MB/ảnh`;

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
      message.error(`${file.name}: ${error}`);
      return null;
    }
    setUploading(true);
    try {
      return await uploadImage(file);
    } catch {
      message.error(`Không tải được ảnh ${file.name}, vui lòng thử lại.`);
      return null;
    } finally {
      setUploading(false);
    }
  };
  return { upload, uploading };
};

interface DropZoneProps {
  label: string;
  hint: string;
  uploading: boolean;
  disabled?: boolean;
  multiple?: boolean;
  /** Nội dung thay cho biểu tượng (vd. ảnh đang có). */
  children?: ReactNode;
  onFiles: (files: File[]) => void;
}

/** Vùng kéo thả/bấm chọn ảnh (antd `Upload.Dragger`), tự tải lên qua `onFiles` thay cho upload mặc định. */
const ImageDropZone = ({
  label,
  hint,
  uploading,
  disabled,
  multiple,
  children,
  onFiles
}: DropZoneProps) => (
  <Upload.Dragger
    accept={NEWS_IMAGE_ACCEPT}
    multiple={multiple}
    showUploadList={false}
    disabled={disabled || uploading}
    beforeUpload={(file, files) => {
      // antd gọi beforeUpload cho từng file: xử lý một lần cho cả lượt chọn/thả.
      if (file === files[0]) onFiles(files);
      return Upload.LIST_IGNORE;
    }}
    className="[&_.ant-upload-btn]:px-3! [&_.ant-upload-btn]:py-3!"
  >
    {children}
    {uploading ? (
      <p className="m-0 text-sm text-(--ant-color-primary)">
        <LoadingOutlined className="mr-1.5" />
        Đang tải ảnh lên…
      </p>
    ) : (
      <>
        {!children && (
          <p className="ant-upload-drag-icon mb-2!">
            <InboxOutlined />
          </p>
        )}
        <p className="m-0 text-sm">{label}</p>
      </>
    )}
    <p className="m-0 mt-1 text-xs text-(--ant-color-text-tertiary)">{hint}</p>
  </Upload.Dragger>
);

interface NewsCoverFieldProps extends UploadProps {
  /** Ảnh đang lưu của bài (đọc từ `ImageUrl`, hoặc `PictureId` của hệ thống cũ). */
  storedUrl: string | null;
  /** `undefined` giữ ảnh đang lưu, `null` gỡ ảnh, URL = ảnh mới. */
  value: string | null | undefined;
  onChange: (value: string | null | undefined) => void;
}

export const NewsCoverField = ({
  storedUrl,
  value,
  onChange,
  disabled,
  ...uploadProps
}: NewsCoverFieldProps) => {
  const { upload, uploading } = useCheckedUpload(uploadProps);
  const shownUrl = value === undefined ? storedUrl : value;

  return (
    <div className="flex flex-col gap-2">
      <ImageDropZone
        label={shownUrl ? "Kéo thả hoặc bấm để đổi ảnh" : "Kéo thả ảnh vào đây hoặc bấm để chọn"}
        hint={newsImageRuleText(uploadProps.imageMaxBytes)}
        uploading={uploading}
        disabled={disabled}
        onFiles={([file]) => void upload(file).then((url) => url && onChange(url))}
      >
        {shownUrl && (
          <img
            src={shownUrl}
            alt="Ảnh đại diện"
            className="mx-auto mb-2 block max-h-44 max-w-full rounded object-contain"
          />
        )}
      </ImageDropZone>
      <div className="flex flex-wrap items-center gap-2 empty:hidden">
        {shownUrl && (
          <Button
            size="small"
            danger
            icon={<DeleteOutlined />}
            disabled={disabled || uploading}
            onClick={() => onChange(value ? undefined : null)}
          >
            {value ? "Bỏ ảnh mới" : "Gỡ ảnh"}
          </Button>
        )}
        {value === null && storedUrl && (
          <Button
            size="small"
            icon={<UndoOutlined />}
            disabled={disabled}
            onClick={() => onChange(undefined)}
          >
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

  // Tải tuần tự theo thứ tự chọn; dừng khi đủ số ảnh tối đa.
  const addFiles = async (files: File[]) => {
    let next = [...value];
    for (const file of files) {
      if (next.length >= max) break;
      const url = await upload(file);
      if (url && !next.includes(url)) {
        next = [...next, url];
        onChange(next);
      }
    }
  };

  return (
    <div className="flex flex-col gap-2">
      {value.length > 0 && (
        <Image.PreviewGroup>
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
        </Image.PreviewGroup>
      )}
      <ImageDropZone
        multiple
        label={
          full
            ? `Đã đủ ${max} ảnh`
            : `Kéo thả ảnh vào đây hoặc bấm để chọn (${value.length}/${max})`
        }
        hint={`${newsImageRuleText(uploadProps.imageMaxBytes)} · tối đa ${max} ảnh`}
        uploading={uploading}
        disabled={disabled || full}
        onFiles={(files) => void addFiles(files)}
      />
    </div>
  );
};
