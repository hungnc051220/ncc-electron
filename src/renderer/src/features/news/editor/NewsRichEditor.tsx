import type { Editor as CoreEditor } from "@tiptap/core";
import type { Node as PMNode } from "@tiptap/pm/model";
import { EditorContent, useEditor, useEditorState } from "@tiptap/react";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { Alert, Input } from "antd";
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { NEWS_IMAGE_ACCEPT, NEWS_IMAGE_MIME_TYPES, validateNewsImageFile } from "../news.utils";
import { LinkDialog, ImageUrlDialog, type LinkValues } from "./dialogs";
import EditorToolbar from "./EditorToolbar";
import { buildNewsExtensions } from "./extensions";
import {
  cleanPastedHtml,
  compareHtml,
  dataUrlToFile,
  hasBlockNewlines,
  isImageOnlyHtml,
  prepareLegacyHtml,
  toStoredHtml
} from "./html";
import { ImageBubbleMenu, TableBar, TextBubbleMenu } from "./menus";
import SearchPanel from "./SearchPanel";
import { ImageUploadStore, nextUploadId, useImageUploads } from "./uploadStore";
import { editorZoomFor, NEWS_EDITOR_PAGE_WIDTH } from "./zoom";
import "./editor.css";

/** Bài lớn hơn mức này mặc định sửa ở chế độ HTML (trình soạn trực quan chậm, dễ treo máy POS). */
const VISUAL_EDITOR_MAX_CHARS = 1_000_000;

export type UploadNewsImage = (
  file: File,
  onProgress: (percent: number) => void
) => Promise<string>;

export interface NewsRichEditorProps {
  /** HTML đã lưu (`News.Full`) hoặc rỗng khi tạo bài. */
  initialHtml: string;
  readOnly?: boolean;
  imageMaxBytes: number;
  uploadImage: UploadNewsImage;
  /** Chỉ gọi khi người dùng sửa nội dung (mở bài không gọi). */
  onChange: (html: string) => void;
  /** Số ảnh đang tải/lỗi chưa xong (chặn lưu khi > 0). */
  onPendingUploadsChange?: (count: number) => void;
}

const LEGACY_BIG = "nội dung lớn hơn 1 triệu ký tự";

const pickFiles = (multiple: boolean) =>
  new Promise<File[]>((resolve) => {
    const input = document.createElement("input");
    input.type = "file";
    input.accept = NEWS_IMAGE_ACCEPT;
    input.multiple = multiple;
    input.onchange = () => resolve(Array.from(input.files ?? []));
    input.oncancel = () => resolve([]);
    input.click();
  });

const findUploadPos = (doc: PMNode, uploadId: string) => {
  let found: { pos: number; node: PMNode } | null = null;
  doc.descendants((node, pos) => {
    if (found) return false;
    if (node.type.name === "newsImage" && node.attrs.uploadId === uploadId) found = { pos, node };
    return !found;
  });
  return found as { pos: number; node: PMNode } | null;
};

const uploadErrorMessage = (error: unknown) => {
  const status = (error as { response?: { status?: number } })?.response?.status;
  if (status === 413) return "Ảnh quá lớn";
  if (status === 400 || status === 422) return "Ảnh không hợp lệ";
  if (status === 401 || status === 403) return "Không có quyền tải ảnh";
  return "Không tải được ảnh (mạng hoặc máy chủ)";
};

const NewsRichEditor = ({
  initialHtml,
  readOnly = false,
  imageMaxBytes,
  uploadImage,
  onChange,
  onPendingUploadsChange
}: NewsRichEditorProps) => {
  const { message, modal } = useAntdApp();
  const store = useMemo(() => new ImageUploadStore(), []);
  const uploads = useImageUploads(store);
  const tooLarge = initialHtml.length > VISUAL_EDITOR_MAX_CHARS;
  const blockNewlines = useMemo(() => hasBlockNewlines(initialHtml), [initialHtml]);
  const [legacyReasons, setLegacyReasons] = useState<string[]>(tooLarge ? [LEGACY_BIG] : []);
  const [htmlMode, setHtmlMode] = useState(tooLarge);
  const [htmlValue, setHtmlValue] = useState(initialHtml);
  const [fullscreen, setFullscreen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(0);
  const [linkDialog, setLinkDialog] = useState<{
    initial: LinkValues;
    editing: boolean;
    hasSelection: boolean;
  } | null>(null);
  const [imageUrlOpen, setImageUrlOpen] = useState(false);
  const [paper, setPaper] = useState<HTMLDivElement | null>(null);
  const paperWidth = useElementWidth(paper);
  const lastEmitted = useRef<string | null>(null);
  const userEdited = useRef(false);
  const callbacks = useRef({ onChange, uploadImage, imageMaxBytes });
  useEffect(() => {
    callbacks.current = { onChange, uploadImage, imageMaxBytes };
  });
  const editorRef = useRef<CoreEditor | null>(null);

  // ---------- Tải ảnh ----------
  const startUpload = useCallback(
    (id: string) => {
      const upload = store.get(id);
      if (!upload) return;
      store.patch(id, { status: "uploading", progress: 0, error: undefined });
      callbacks.current
        .uploadImage(upload.file, (progress) => store.patch(id, { progress }))
        .then((url) => {
          const editor = editorRef.current;
          store.patch(id, { status: "done", progress: 100, url });
          const found = editor && !editor.isDestroyed ? findUploadPos(editor.state.doc, id) : null;
          if (editor && found) {
            const tr = editor.state.tr.setNodeMarkup(found.pos, undefined, {
              ...found.node.attrs,
              src: url,
              uploadId: null
            });
            editor.view.dispatch(tr.setMeta("addToHistory", false));
          }
          // Giữ ảnh xem trước thêm một nhịp để ảnh thật kịp tải, tránh nháy trắng.
          window.setTimeout(() => store.remove(id), 1500);
        })
        .catch((error: unknown) =>
          store.patch(id, { status: "error", error: uploadErrorMessage(error) })
        );
    },
    [store]
  );

  /** Kiểm tra tệp, tạo ảnh giữ chỗ (xem trước bằng `blob:`) rồi tải lên song song. */
  const queueFiles = useCallback(
    (files: File[]) => {
      const accepted: string[] = [];
      for (const file of files) {
        const error = validateNewsImageFile(file, callbacks.current.imageMaxBytes);
        if (error) {
          message.error(`${file.name}: ${error}`);
          continue;
        }
        const id = nextUploadId();
        store.set({
          id,
          file,
          previewUrl: URL.createObjectURL(file),
          progress: 0,
          status: "uploading"
        });
        accepted.push(id);
      }
      return accepted;
    },
    [message, store]
  );

  const insertFiles = useCallback(
    (files: File[], position?: number) => {
      const editor = editorRef.current;
      if (!editor) return;
      const ids = queueFiles(files);
      if (!ids.length) return;
      const content = ids.map((uploadId) => ({
        type: "newsImage",
        attrs: { uploadId, align: "center", alt: "" }
      }));
      const chain = editor.chain().focus();
      (position === undefined
        ? chain.insertContent(content)
        : chain.insertContentAt(position, content)
      ).run();
      ids.forEach(startUpload);
    },
    [queueFiles, startUpload]
  );

  /** HTML dán vào: bỏ phần thừa của Word; ảnh `data:` chuyển thành ảnh tải lên (không lưu base64). */
  const transformPastedHTML = useCallback(
    (html: string) => {
      const cleaned = cleanPastedHtml(html);
      if (cleaned.droppedLocalImages) {
        message.warning(
          `${cleaned.droppedLocalImages} ảnh trong nội dung dán từ Word không đọc được — hãy chèn lại ảnh bằng nút Chèn ảnh.`
        );
      }
      if (!/src=["']?data:image/i.test(cleaned.html)) return cleaned.html;
      const template = document.createElement("template");
      template.innerHTML = cleaned.html;
      const started: string[] = [];
      template.content.querySelectorAll("img").forEach((img, index) => {
        const src = img.getAttribute("src") ?? "";
        if (!/^data:image\//i.test(src)) return;
        const file = dataUrlToFile(src, index);
        const [id] = file ? queueFiles([file]) : [];
        if (!id) {
          img.remove();
          return;
        }
        img.removeAttribute("src");
        img.setAttribute("data-ncc-upload", id);
        started.push(id);
      });
      // Bắt đầu tải sau khi nội dung đã được chèn (ProseMirror chèn ngay sau khi hàm này trả về).
      window.setTimeout(() => started.forEach(startUpload), 0);
      return template.innerHTML;
    },
    [message, queueFiles, startUpload]
  );

  useEffect(() => {
    store.setRetryHandler(startUpload);
    return () => store.setRetryHandler(null);
  }, [startUpload, store]);
  const extensions = useMemo(() => buildNewsExtensions({ uploads: store }), [store]);

  const openLinkDialog = useCallback(() => {
    const editor = editorRef.current;
    if (!editor || !editor.isEditable) return;
    const attrs = editor.getAttributes("link");
    const { from, to, empty } = editor.state.selection;
    if (attrs.href) editor.chain().extendMarkRange("link").run();
    setLinkDialog({
      initial: {
        href: (attrs.href as string) ?? "",
        text: "",
        newTab: attrs.target ? attrs.target === "_blank" : true
      },
      editing: !!attrs.href,
      hasSelection: !!attrs.href || (!empty && !!editor.state.doc.textBetween(from, to).trim())
    });
  }, []);

  const editor = useEditor(
    {
      extensions,
      content: tooLarge ? "" : prepareLegacyHtml(initialHtml),
      editable: !readOnly,
      immediatelyRender: true,
      shouldRerenderOnTransaction: false,
      editorProps: {
        attributes: { "aria-label": "Nội dung bài viết", spellcheck: "false" },
        transformPastedHTML,
        handlePaste: (_view, event) => {
          const files = Array.from(event.clipboardData?.files ?? []).filter((file) =>
            NEWS_IMAGE_MIME_TYPES.includes(file.type as (typeof NEWS_IMAGE_MIME_TYPES)[number])
          );
          if (!files.length || !isImageOnlyHtml(event.clipboardData?.getData("text/html") ?? ""))
            return false;
          event.preventDefault();
          insertFiles(files);
          return true;
        },
        handleDrop: (view, event, _slice, moved) => {
          if (moved || !event.dataTransfer?.files.length) return false;
          const files = Array.from(event.dataTransfer.files);
          event.preventDefault();
          const position = view.posAtCoords({ left: event.clientX, top: event.clientY })?.pos;
          insertFiles(files, position);
          return true;
        },
        handleKeyDown: (_view, event) => {
          if (!(event.ctrlKey || event.metaKey) || event.altKey) return false;
          const key = event.key.toLowerCase();
          if (key === "k") {
            event.preventDefault();
            openLinkDialog();
            return true;
          }
          if (key === "f" || key === "h") {
            event.preventDefault();
            setSearchOpen((value) => value + 1);
            return true;
          }
          return false;
        }
      },
      onCreate: ({ editor: created }) => {
        editorRef.current = created;
        const baseline = toStoredHtml(created.getHTML(), { blockNewlines });
        lastEmitted.current = baseline;
        if (tooLarge || !initialHtml.trim()) return;
        const reasons = compareHtml(initialHtml, baseline);
        if (reasons.length) {
          setLegacyReasons(reasons);
          setHtmlMode(true);
        }
      },
      onUpdate: ({ editor: updated, transaction }) => {
        const html = toStoredHtml(updated.getHTML(), { blockNewlines });
        if (html === lastEmitted.current) return;
        // Plugin tự chuẩn hóa tài liệu (vd. sửa bảng thiếu ô) khi chưa sửa gì: coi là bản gốc, không báo "Chưa lưu".
        if (!transaction.docChanged && !userEdited.current) {
          lastEmitted.current = html;
          return;
        }
        userEdited.current = true;
        lastEmitted.current = html;
        callbacks.current.onChange(html);
      }
    },
    []
  );
  useEffect(() => {
    editorRef.current = editor;
  }, [editor]);

  useEffect(() => {
    editor?.setEditable(!readOnly);
  }, [editor, readOnly]);

  const pending = uploads.filter((upload) => upload.status !== "done").length;
  useEffect(() => onPendingUploadsChange?.(pending), [onPendingUploadsChange, pending]);

  useEffect(() => {
    if (!fullscreen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !document.querySelector(".ant-modal-wrap, .ant-popover-open"))
        setFullscreen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [fullscreen]);

  const counts = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      // Editor vừa hủy (HMR, đổi bài) thì storage của extension không còn.
      const counter = current?.isDestroyed ? undefined : current?.storage.characterCount;
      return { words: counter?.words() ?? 0, characters: counter?.characters() ?? 0 };
    }
  });

  if (!editor) return null;

  const enterVisual = () => {
    const apply = () => {
      editor.commands.setContent(prepareLegacyHtml(htmlValue), { emitUpdate: false });
      const baseline = toStoredHtml(editor.getHTML(), { blockNewlines });
      lastEmitted.current = baseline;
      setLegacyReasons(
        htmlValue.length > VISUAL_EDITOR_MAX_CHARS ? [LEGACY_BIG] : compareHtml(htmlValue, baseline)
      );
      setHtmlMode(false);
    };
    const reasons = htmlValue.length > VISUAL_EDITOR_MAX_CHARS ? [LEGACY_BIG] : legacyReasons;
    if (!reasons.length) {
      apply();
      return;
    }
    modal.confirm({
      title: "Mở bằng trình soạn trực quan?",
      content: `Nội dung có phần trình soạn trực quan chưa giữ được nguyên vẹn (${reasons.join(", ")}). Nếu sửa trong trình soạn trực quan, phần đó có thể thay đổi khi lưu. Chỉ xem mà không sửa thì bài viết không bị thay đổi.`,
      okText: "Vẫn mở",
      cancelText: "Ở lại chế độ HTML",
      onOk: apply
    });
  };

  const toggleHtml = () => {
    if (htmlMode) {
      enterVisual();
      return;
    }
    setHtmlValue(lastEmitted.current ?? toStoredHtml(editor.getHTML(), { blockNewlines }));
    setHtmlMode(true);
  };

  const replaceImage = async () => {
    const [file] = await pickFiles(false);
    if (!file || !editor.isActive("newsImage")) return;
    const [id] = queueFiles([file]);
    if (!id) return;
    editor.chain().focus().updateNewsImage({ uploadId: id, height: null }).run();
    startUpload(id);
  };

  const submitLink = (values: LinkValues) => {
    const target = values.newTab ? "_blank" : null;
    const rel = values.newTab ? "noopener noreferrer" : null;
    const chain = editor.chain().focus();
    if (!linkDialog?.hasSelection) {
      const text = values.text.trim() || values.href;
      chain
        .insertContent({
          type: "text",
          text,
          marks: [{ type: "link", attrs: { href: values.href, target, rel } }]
        })
        .run();
    } else {
      chain.extendMarkRange("link").setLink({ href: values.href, target, rel }).run();
    }
    setLinkDialog(null);
  };

  return (
    <div
      className={`news-editor flex min-h-0 flex-col${fullscreen ? " is-fullscreen" : ""}`}
      data-testid="news-rich-editor"
    >
      <div
        data-news-toolbar=""
        className="sticky top-0 z-20 overflow-hidden rounded-t-lg border border-b-0 border-(--ant-color-border)"
      >
        <EditorToolbar
          editor={editor}
          disabled={readOnly}
          htmlMode={htmlMode}
          fullscreen={fullscreen}
          onLink={openLinkDialog}
          onUploadImages={() =>
            void pickFiles(true).then((files) => files.length && insertFiles(files))
          }
          onImageUrl={() => setImageUrlOpen(true)}
          onSearch={() => setSearchOpen((value) => value + 1)}
          onToggleHtml={toggleHtml}
          onToggleFullscreen={() => setFullscreen((value) => !value)}
        />
        {!htmlMode && <TableBar editor={editor} />}
        {!htmlMode && searchOpen > 0 && (
          <SearchPanel editor={editor} focusKey={searchOpen} onClose={() => setSearchOpen(0)} />
        )}
      </div>
      {legacyReasons.length > 0 && (
        <Alert
          type="warning"
          showIcon
          className="rounded-none!"
          title="Bài viết cũ có định dạng riêng"
          description={`Nội dung có ${legacyReasons.join(", ")} mà trình soạn trực quan chưa giữ được nguyên vẹn. Nên sửa ở chế độ HTML. Nếu không sửa nội dung, bài viết được giữ nguyên khi lưu.`}
        />
      )}
      <div
        ref={setPaper}
        className={`news-paper border border-(--ant-color-border) ${fullscreen ? "min-h-0 flex-1 overflow-auto" : ""}`}
      >
        {htmlMode ? (
          <Input.TextArea
            aria-label="Nội dung HTML"
            value={htmlValue}
            readOnly={readOnly}
            spellCheck={false}
            variant="borderless"
            autoSize={{ minRows: 18 }}
            className="rounded-none! bg-white! text-xs! text-[#1f2328]!"
            onChange={(event) => {
              setHtmlValue(event.target.value);
              callbacks.current.onChange(event.target.value);
            }}
          />
        ) : (
          <div
            className="news-editor-content"
            style={
              {
                "--news-page-width": `${NEWS_EDITOR_PAGE_WIDTH}px`,
                "--news-zoom": editorZoomFor(paperWidth)
              } as CSSProperties
            }
          >
            <EditorContent editor={editor} />
          </div>
        )}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 rounded-b-lg border border-t-0 border-(--ant-color-border) bg-(--ant-color-fill-quaternary) px-3 py-1 text-xs text-(--ant-color-text-secondary)">
        <span>
          {htmlMode
            ? `Chế độ HTML · ${htmlValue.length.toLocaleString("vi-VN")} ký tự mã`
            : `${counts?.words.toLocaleString("vi-VN") ?? 0} từ · ${counts?.characters.toLocaleString("vi-VN") ?? 0} ký tự`}
        </span>
        <span className="flex items-center gap-3">
          {pending > 0 && (
            <span className="text-(--ant-color-warning)" data-testid="pending-uploads">
              {uploads.some((upload) => upload.status === "error")
                ? `${pending} ảnh chưa tải lên được`
                : `Đang tải ${pending} ảnh…`}
            </span>
          )}
          <span className="hidden xl:inline">
            Kéo thả hoặc dán ảnh trực tiếp vào nội dung · Ctrl+F tìm kiếm
          </span>
        </span>
      </div>
      {!htmlMode && (
        <>
          <TextBubbleMenu
            editor={editor}
            scrollTarget={scrollTarget(fullscreen, paper)}
            onLink={openLinkDialog}
          />
          <ImageBubbleMenu
            editor={editor}
            scrollTarget={scrollTarget(fullscreen, paper)}
            onReplace={() => void replaceImage()}
          />
        </>
      )}
      <LinkDialog
        open={!!linkDialog}
        initial={linkDialog?.initial ?? { href: "", text: "", newTab: true }}
        editing={linkDialog?.editing ?? false}
        hasSelection={linkDialog?.hasSelection ?? false}
        onSubmit={submitLink}
        onRemove={() => {
          editor.chain().focus().extendMarkRange("link").unsetLink().run();
          setLinkDialog(null);
        }}
        onClose={() => {
          setLinkDialog(null);
          editor.commands.focus();
        }}
      />
      <ImageUrlDialog
        open={imageUrlOpen}
        onClose={() => setImageUrlOpen(false)}
        onSubmit={({ src, alt }) => {
          setImageUrlOpen(false);
          editor.chain().focus().insertNewsImage({ src, alt, align: "center" }).run();
        }}
      />
    </div>
  );
};

/** Vùng cuộn của menu nổi: khung trình soạn khi toàn màn hình, còn lại là vùng cuộn của form. */
/** Độ rộng vùng nội dung (không gồm viền) của khung soạn, theo dõi khi đổi cỡ cửa sổ/toàn màn hình. */
const useElementWidth = (element: HTMLElement | null) => {
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!element) return;
    const measure = () => setWidth(element.clientWidth);
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, [element]);
  return width;
};

const scrollTarget = (fullscreen: boolean, paper: HTMLElement | null) =>
  fullscreen ? paper : (paper?.closest<HTMLElement>("[data-news-scroll]") ?? null);

export default NewsRichEditor;
