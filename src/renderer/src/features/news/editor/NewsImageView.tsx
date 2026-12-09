import { NodeViewWrapper, type ReactNodeViewProps } from "@tiptap/react";
import { Button, Progress } from "antd";
import { ImageOff, RotateCcw, Trash2 } from "lucide-react";
import { useRef, useState, type CSSProperties, type PointerEvent } from "react";
import type { NewsImageAttrs, NewsImageOptions } from "./extensions/newsImage";
import { useImageUploads } from "./uploadStore";
import { cssZoomOf } from "./zoom";

const MIN_WIDTH = 40;
const CORNERS = ["nw", "ne", "sw", "se"] as const;
type Corner = (typeof CORNERS)[number];

const CORNER_CLASS: Record<Corner, string> = {
  nw: "-left-1.5 -top-1.5 cursor-nwse-resize",
  ne: "-right-1.5 -top-1.5 cursor-nesw-resize",
  sw: "-left-1.5 -bottom-1.5 cursor-nesw-resize",
  se: "-right-1.5 -bottom-1.5 cursor-nwse-resize"
};

const isPercent = (value: string | null) => !!value && value.endsWith("%");

/** Vị trí ảnh trong trình soạn giống hệt trên website (block căn trái/giữa/phải hoặc float). */
const wrapperStyle = (attrs: NewsImageAttrs): CSSProperties => {
  if (attrs.wrap && (attrs.align === "left" || attrs.align === "right")) {
    return {
      float: attrs.align,
      margin: attrs.align === "left" ? "4px 16px 8px 0" : "4px 0 8px 16px",
      width: attrs.width ? (isPercent(attrs.width) ? attrs.width : `${attrs.width}px`) : undefined,
      maxWidth: "100%"
    };
  }
  return { display: "block", textAlign: attrs.align ?? "center" };
};

const boxWidth = (attrs: NewsImageAttrs) => {
  if (attrs.wrap && attrs.align !== "center" && attrs.align) return "100%";
  if (!attrs.width) return undefined;
  return isPercent(attrs.width) ? attrs.width : `${attrs.width}px`;
};

const UploadOverlay = ({
  progress,
  failed,
  error,
  onRetry,
  onRemove
}: {
  progress: number;
  failed: boolean;
  error?: string;
  onRetry: () => void;
  onRemove: () => void;
}) => (
  <span
    contentEditable={false}
    className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-900/55 p-3 text-center text-xs text-white"
  >
    {failed ? (
      <>
        <span className="font-medium">{error ?? "Không tải được ảnh"}</span>
        <span className="flex gap-2">
          <Button size="small" icon={<RotateCcw size={14} />} onClick={onRetry}>
            Thử lại
          </Button>
          <Button size="small" danger icon={<Trash2 size={14} />} onClick={onRemove}>
            Bỏ ảnh
          </Button>
        </span>
      </>
    ) : (
      <>
        <span>Đang tải ảnh lên… {progress}%</span>
        <Progress percent={progress} showInfo={false} size="small" className="m-0! w-3/4" />
      </>
    )}
  </span>
);

const NewsImageView = ({
  node,
  selected,
  editor,
  extension,
  updateAttributes,
  deleteNode
}: ReactNodeViewProps) => {
  const attrs = node.attrs as NewsImageAttrs;
  const options = extension.options as NewsImageOptions;
  useImageUploads(options.uploads!);
  const upload = options.uploads?.get(attrs.uploadId);
  const boxRef = useRef<HTMLSpanElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);
  const [dragWidth, setDragWidth] = useState<number | null>(null);
  const editable = editor.isEditable;
  const src = attrs.src ?? upload?.previewUrl ?? null;
  const [brokenSrc, setBrokenSrc] = useState<string | null>(null);
  const broken = !!src && brokenSrc === src;

  const startResize = (corner: Corner) => (event: PointerEvent<HTMLSpanElement>) => {
    const box = boxRef.current;
    const img = imgRef.current;
    if (!box || !img) return;
    event.preventDefault();
    event.stopPropagation();
    // Vùng soạn bị thu nhỏ bằng `zoom`: đổi tọa độ chuột/khung hiển thị về kích thước thật của bài.
    const zoom = cssZoomOf(box);
    const startX = event.clientX;
    const startWidth = box.getBoundingClientRect().width / zoom;
    const container = box.closest("p, li, td, th, h1, h2, h3, h4, h5, h6, blockquote, .tiptap");
    const maxWidth = Math.max(MIN_WIDTH, (container as HTMLElement | null)?.clientWidth ?? 2000);
    const direction = corner === "ne" || corner === "se" ? 1 : -1;
    // Ảnh căn giữa kéo một góc thì phóng cả hai phía: nhân đôi độ lệch để góc bám theo con trỏ.
    const factor = attrs.align === "center" || attrs.align === null ? 2 : 1;
    let width = startWidth;
    const target = event.currentTarget;
    target.setPointerCapture(event.pointerId);
    const move = (moveEvent: globalThis.PointerEvent) => {
      width = Math.round(
        Math.min(
          maxWidth,
          Math.max(
            MIN_WIDTH,
            startWidth + ((moveEvent.clientX - startX) / zoom) * direction * factor
          )
        )
      );
      setDragWidth(width);
    };
    const end = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", end);
      target.removeEventListener("pointercancel", end);
      setDragWidth(null);
      if (Math.abs(width - startWidth) < 1) return;
      if (isPercent(attrs.width)) {
        updateAttributes({ width: `${Math.round((width / maxWidth) * 100)}%`, height: null });
        return;
      }
      const ratio = img.naturalWidth ? img.naturalHeight / img.naturalWidth : 0;
      updateAttributes({
        width: String(width),
        height: ratio ? String(Math.round(width * ratio)) : null
      });
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", end);
    target.addEventListener("pointercancel", end);
  };

  const width = dragWidth !== null ? `${dragWidth}px` : boxWidth(attrs);
  const showHandles = selected && editable && !!attrs.src;

  return (
    <NodeViewWrapper
      as="span"
      className="news-image-node"
      style={wrapperStyle(attrs)}
      data-selected={selected || undefined}
    >
      <span
        ref={boxRef}
        className={`relative inline-block max-w-full align-top leading-none ${
          selected ? "outline-2 outline-offset-2 outline-blue-500" : ""
        }`}
        style={{ width }}
        data-drag-handle=""
        draggable={editable}
      >
        {src ? (
          <img
            ref={imgRef}
            src={src}
            alt={attrs.alt ?? ""}
            title={attrs.title ?? undefined}
            draggable={false}
            className={`block h-auto max-w-full ${broken ? "hidden" : ""}`}
            style={{ width: width ? "100%" : undefined }}
            onError={() => setBrokenSrc(src)}
            onLoad={() => setBrokenSrc(null)}
          />
        ) : (
          <span className="flex h-32 w-64 max-w-full flex-col items-center justify-center gap-1 rounded border border-dashed border-slate-400 text-xs text-slate-500">
            <ImageOff size={20} /> Ảnh chưa tải lên xong
          </span>
        )}
        {broken && (
          <span
            contentEditable={false}
            className="flex min-h-24 w-full min-w-56 flex-col items-center justify-center gap-1 rounded border border-dashed border-amber-500 bg-amber-50 p-3 text-center text-xs leading-snug text-amber-800"
            title={src ?? undefined}
          >
            <ImageOff size={20} />
            Không tải được ảnh (website cũng không hiển thị được)
            <span className="max-w-full truncate opacity-75">{src}</span>
          </span>
        )}
        {upload && upload.status !== "done" && (
          <UploadOverlay
            progress={upload.progress}
            failed={upload.status === "error"}
            error={upload.error}
            onRetry={() => options.uploads?.retry(upload.id)}
            onRemove={() => {
              options.uploads?.remove(upload.id);
              deleteNode();
            }}
          />
        )}
        {showHandles &&
          CORNERS.map((corner) => (
            <span
              key={corner}
              contentEditable={false}
              draggable={false}
              onPointerDown={startResize(corner)}
              className={`absolute z-10 size-3 rounded-sm border-2 border-white bg-blue-500 shadow ${CORNER_CLASS[corner]}`}
            />
          ))}
        {dragWidth !== null && (
          <span className="absolute left-1/2 top-2 -translate-x-1/2 rounded bg-slate-900/80 px-2 py-0.5 text-xs text-white">
            {dragWidth}px
          </span>
        )}
      </span>
      {attrs.caption !== null && (
        <input
          className="news-image-caption mt-1.5 block w-full border-0 bg-transparent text-center text-[0.875em] italic opacity-85 outline-none placeholder:text-slate-400 focus:bg-blue-50/60"
          value={attrs.caption}
          placeholder="Nhập chú thích ảnh…"
          readOnly={!editable}
          maxLength={500}
          style={{ width: width ?? "100%", marginInline: "auto" }}
          onChange={(event) => updateAttributes({ caption: event.target.value })}
        />
      )}
    </NodeViewWrapper>
  );
};

export default NewsImageView;
