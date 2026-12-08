import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { Alert, Input, Segmented, Spin } from "antd";
import { useMemo, useRef, useState } from "react";
import ReactQuill, { Quill } from "react-quill-new";
import "react-quill-new/dist/quill.snow.css";
import { NEWS_IMAGE_ACCEPT, normalizeEditorSpaces, validateNewsImageFile } from "../news.utils";

// Căn lề ghi bằng `style="text-align:…"` (website không có CSS `ql-align-*` của Quill).
Quill.register(Quill.import("attributors/style/align") as never, true);

export type NewsEditorMode = "visual" | "html";

interface NewsContentEditorProps {
  /** HTML hiện tại (bản đã lưu hoặc bản nháp). */
  value: string;
  mode: NewsEditorMode;
  /** Lý do nội dung cũ nên sửa ở chế độ HTML (trình soạn trực quan có thể làm mất định dạng). */
  legacyReasons: string[];
  readOnly?: boolean;
  imageMaxBytes: number;
  uploadImage: (file: File) => Promise<string>;
  /** Chỉ gọi khi người dùng sửa nội dung (không gọi khi Quill tự chuẩn hóa HTML lúc mở). */
  onChange: (html: string) => void;
  onModeChange: (mode: NewsEditorMode) => void;
}

const TOOLBAR = [
  [{ header: [1, 2, 3, 4, false] }],
  ["bold", "italic", "underline", "strike"],
  [{ color: [] }, { background: [] }],
  [{ align: [] }],
  [{ list: "ordered" }, { list: "bullet" }],
  ["blockquote", "link", "image"],
  ["clean"]
];

const pickImageFile = () =>
  new Promise<File | null>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = NEWS_IMAGE_ACCEPT;
    input.onchange = () => resolve(input.files?.[0] ?? null);
    input.click();
  });

const NewsContentEditor = ({
  value,
  mode,
  legacyReasons,
  readOnly = false,
  imageMaxBytes,
  uploadImage,
  onChange,
  onModeChange
}: NewsContentEditorProps) => {
  const { message, modal } = useAntdApp();
  const quillRef = useRef<ReactQuill>(null);
  const [uploading, setUploading] = useState(false);
  const uploadRef = useRef(uploadImage);
  uploadRef.current = uploadImage;

  // `modules` phải ổn định, nếu không Quill khởi tạo lại mỗi lần render.
  const modules = useMemo(
    () => ({
      toolbar: {
        container: TOOLBAR,
        handlers: {
          image: async () => {
            const file = await pickImageFile();
            if (!file) return;
            const error = validateNewsImageFile(file, imageMaxBytes);
            if (error) {
              message.error(error);
              return;
            }
            const editor = quillRef.current?.getEditor();
            if (!editor) return;
            const index = editor.getSelection(true)?.index ?? editor.getLength();
            setUploading(true);
            try {
              const url = await uploadRef.current(file);
              editor.insertEmbed(index, "image", url, "user");
              editor.setSelection(index + 1, 0, "silent");
            } catch {
              message.error("Không tải được ảnh vào nội dung, vui lòng thử lại.");
            } finally {
              setUploading(false);
            }
          }
        }
      },
      clipboard: { matchVisual: false }
    }),
    [imageMaxBytes, message]
  );

  const switchMode = (next: NewsEditorMode) => {
    if (next === mode) return;
    if (next === "visual" && legacyReasons.length > 0) {
      modal.confirm({
        title: "Mở bằng trình soạn trực quan?",
        content: `Nội dung này có định dạng trình soạn trực quan không hỗ trợ (${legacyReasons.join(", ")}). Nếu sửa trong trình soạn trực quan, phần định dạng đó có thể bị mất khi lưu. Chỉ xem mà không sửa thì nội dung không thay đổi.`,
        okText: "Vẫn mở",
        cancelText: "Ở lại chế độ HTML",
        onOk: () => onModeChange(next)
      });
      return;
    }
    onModeChange(next);
  };

  return (
    <div className="flex flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <Segmented<NewsEditorMode>
          value={mode}
          onChange={switchMode}
          options={[
            { value: "visual", label: "Soạn thảo" },
            { value: "html", label: "HTML" }
          ]}
        />
        {uploading && (
          <span className="flex items-center gap-2 text-xs text-slate-500">
            <Spin size="small" /> Đang tải ảnh…
          </span>
        )}
      </div>
      {legacyReasons.length > 0 && (
        <Alert
          type="warning"
          showIcon
          title="Bài viết cũ có định dạng riêng"
          description={`Nội dung có ${legacyReasons.join(", ")}. Nên sửa ở chế độ HTML để giữ nguyên định dạng. Nếu không sửa nội dung, bài viết được giữ nguyên khi lưu.`}
        />
      )}
      {mode === "visual" ? (
        <div className="[&_.ql-editor]:min-h-90 [&_.ql-editor_img]:max-w-full">
          <ReactQuill
            ref={quillRef}
            theme="snow"
            // Không điều khiển `value`: HTML đã chuẩn hóa khác bản Quill phát ra, gán lại sẽ làm nhảy con trỏ.
            defaultValue={value}
            readOnly={readOnly}
            modules={modules}
            onChange={(html, _delta, source) => {
              if (source === "user") onChange(normalizeEditorSpaces(html));
            }}
          />
        </div>
      ) : (
        <Input.TextArea
          aria-label="Nội dung HTML"
          value={value}
          readOnly={readOnly}
          spellCheck={false}
          autoSize={{ minRows: 16, maxRows: 40 }}
          className="font-mono! text-xs!"
          onChange={(event) => onChange(event.target.value)}
        />
      )}
    </div>
  );
};

export default NewsContentEditor;
