import type { UploadRequestOption } from "@rc-component/upload/lib/interface";
import { useUploadImage } from "@renderer/hooks/useUploadImage";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { Button, Image, Spin, Upload } from "antd";
import { ImageOff, ImageUp, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import {
  FESTIVAL_BANNER_MIME_TYPES,
  toUploadedBannerUrl,
  validateBannerFile
} from "../festival.utils";

interface FestivalBannerUploadProps {
  /** Stored banner URL (from the backend or the upload API); empty = no banner. */
  value?: string | null;
  onChange?: (url: string | null) => void;
  disabled?: boolean;
  /** Lets the form block saving while a file is being uploaded. */
  onUploadingChange?: (uploading: boolean) => void;
  id?: string;
}

/**
 * Banner picker for the festival form: upload only (no URL input). The file goes to the shared admin upload API
 * (`POST /api/pos/v1/attachments/admin/upload`) right away and only the URL it returns is put in the form, never a
 * local `blob:`/`data:` preview. Removing or replacing the banner only changes the form value: nothing is deleted
 * from the image storage.
 */
const FestivalBannerUpload = ({
  value,
  onChange,
  disabled = false,
  onUploadingChange,
  id
}: FestivalBannerUploadProps) => {
  const uploadImage = useUploadImage();
  const [error, setError] = useState<string | null>(null);
  /** Ignores an upload that finishes after the form was closed or another file was picked. */
  const requestRef = useRef(0);
  const isUploading = uploadImage.isPending;
  const url = value?.trim() || null;

  useEffect(() => {
    onUploadingChange?.(isUploading);
  }, [isUploading, onUploadingChange]);

  useEffect(
    () => () => {
      requestRef.current += 1;
    },
    []
  );

  const beforeUpload = (file: File) => {
    const invalid = validateBannerFile(file);
    setError(invalid);
    return invalid ? Upload.LIST_IGNORE : true;
  };

  const handleUpload = async ({ file, onSuccess, onError }: UploadRequestOption) => {
    const request = ++requestRef.current;
    try {
      if (!(file instanceof File)) throw new Error("File không hợp lệ");
      const uploaded = toUploadedBannerUrl(await uploadImage.mutateAsync(file));
      if (request !== requestRef.current) return;
      if (!uploaded) throw new Error("Máy chủ không trả về đường dẫn ảnh hợp lệ");
      setError(null);
      onSuccess?.(uploaded);
      onChange?.(uploaded);
    } catch (uploadError) {
      if (request !== requestRef.current) return;
      setError(`Tải ảnh banner thất bại: ${getApiErrorMessage(uploadError, "vui lòng thử lại")}`);
      onError?.(uploadError as Error);
    }
  };

  const removeBanner = () => {
    setError(null);
    onChange?.(null);
  };

  return (
    // The form id goes on the wrapper (scroll-to-error target), not on the button: a `<label for>` pointing at the
    // button would rename it "Ảnh banner" instead of its action.
    <div id={id} className="flex min-w-0 flex-col gap-1.5" data-testid="festival-banner-upload">
      <div className="relative flex h-24 w-full items-center justify-center overflow-hidden rounded-md border border-dashed border-slate-300 bg-slate-50 dark:border-app-border dark:bg-slate-900">
        {url ? (
          <Image
            src={url}
            alt="Ảnh banner Liên hoan phim"
            rootClassName="h-full w-full"
            className="h-full! w-full! object-contain"
          />
        ) : (
          <div className="flex flex-col items-center gap-1 text-xs text-slate-400 dark:text-slate-500">
            <ImageOff size={18} aria-hidden />
            Chưa có ảnh banner
          </div>
        )}
        {isUploading && (
          <div className="absolute inset-0 flex items-center justify-center gap-2 bg-white/80 text-xs dark:bg-black/60">
            <Spin size="small" /> Đang tải ảnh lên…
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!disabled && (
          <Upload
            showUploadList={false}
            accept={FESTIVAL_BANNER_MIME_TYPES.join(",")}
            beforeUpload={beforeUpload}
            customRequest={handleUpload}
            disabled={isUploading}
          >
            <Button
              size="small"
              icon={<ImageUp size={14} />}
              loading={isUploading}
              disabled={isUploading}
            >
              {url ? "Đổi ảnh" : "Tải ảnh lên"}
            </Button>
          </Upload>
        )}
        {!disabled && url && (
          <Button
            size="small"
            danger
            type="text"
            icon={<Trash2 size={14} />}
            disabled={isUploading}
            onClick={removeBanner}
          >
            Gỡ ảnh
          </Button>
        )}
        <span className="text-xs text-slate-500 dark:text-slate-400">
          JPG, PNG, WebP · ≤ 5 MB · khuyến nghị 1920×640 (3:1)
        </span>
      </div>
      {error && (
        <div role="alert" className="text-xs text-red-600 dark:text-red-400">
          {error}
        </div>
      )}
    </div>
  );
};

export default FestivalBannerUpload;
