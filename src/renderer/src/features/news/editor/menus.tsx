import { NodeSelection } from "@tiptap/pm/state";
import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { BubbleMenu } from "@tiptap/react/menus";
import { Input, InputNumber, Popover, Select, Tooltip } from "antd";
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Captions,
  Columns2,
  Image as ImageIcon,
  Italic,
  Link2,
  RemoveFormatting,
  Replace,
  Strikethrough,
  TableCellsMerge,
  TableCellsSplit,
  Trash2,
  Underline,
  WrapText
} from "lucide-react";
import { useEffect, useState } from "react";
import { ColorButton, ToolButton } from "./controls";
import type { ImageAlign, NewsImageAttrs } from "./extensions/newsImage";
import { cssZoomOf } from "./zoom";

interface MenuProps {
  editor: Editor;
  scrollTarget: HTMLElement | null;
}

const floatingOptions = (scrollTarget: HTMLElement | null) => ({
  placement: "top" as const,
  offset: 8,
  flip: true,
  shift: { padding: 8 },
  scrollTarget: scrollTarget ?? window
});

/** Menu nổi khi bôi đen chữ: định dạng nhanh. */
export const TextBubbleMenu = ({
  editor,
  scrollTarget,
  onLink
}: MenuProps & { onLink: () => void }) => {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      bold: current.isActive("bold"),
      italic: current.isActive("italic"),
      underline: current.isActive("underline"),
      strike: current.isActive("strike"),
      link: current.isActive("link"),
      color: (current.getAttributes("textStyle").color as string | undefined) ?? null
    })
  });
  const chain = () => editor.chain().focus();
  return (
    <BubbleMenu
      editor={editor}
      pluginKey="newsTextBubble"
      options={floatingOptions(scrollTarget)}
      shouldShow={({ editor: current, state: editorState }) => {
        const { selection } = editorState;
        return (
          current.isEditable &&
          !selection.empty &&
          !(selection instanceof NodeSelection) &&
          !!editorState.doc.textBetween(selection.from, selection.to, " ").trim()
        );
      }}
    >
      <div className="news-floating-menu" data-testid="text-bubble-menu">
        <ToolButton
          label="In đậm"
          shortcut="Mod+B"
          icon={<Bold size={15} />}
          active={state.bold}
          onClick={() => chain().toggleBold().run()}
        />
        <ToolButton
          label="In nghiêng"
          shortcut="Mod+I"
          icon={<Italic size={15} />}
          active={state.italic}
          onClick={() => chain().toggleItalic().run()}
        />
        <ToolButton
          label="Gạch chân"
          shortcut="Mod+U"
          icon={<Underline size={15} />}
          active={state.underline}
          onClick={() => chain().toggleUnderline().run()}
        />
        <ToolButton
          label="Gạch ngang"
          icon={<Strikethrough size={15} />}
          active={state.strike}
          onClick={() => chain().toggleStrike().run()}
        />
        <ColorButton
          label="Màu chữ"
          icon={<Baseline size={15} />}
          value={state.color}
          onChange={(color) => chain().setColor(color).run()}
          onClear={() => chain().unsetColor().run()}
        />
        <ToolButton
          label="Liên kết"
          shortcut="Mod+K"
          icon={<Link2 size={15} />}
          active={state.link}
          onClick={onLink}
        />
        <ToolButton
          label="Xóa định dạng"
          icon={<RemoveFormatting size={15} />}
          onClick={() => chain().unsetAllMarks().run()}
        />
      </div>
    </BubbleMenu>
  );
};

const parseWidth = (value: string | null) => {
  if (!value) return { amount: null, unit: "px" as const };
  if (value.endsWith("%")) return { amount: Number.parseFloat(value), unit: "%" as const };
  return { amount: Number.parseFloat(value), unit: "px" as const };
};

const AltEditor = ({ value, onSave }: { value: string; onSave: (alt: string) => void }) => {
  const [draft, setDraft] = useState(value);
  useEffect(() => setDraft(value), [value]);
  return (
    <div className="flex w-72 flex-col gap-2">
      <span className="text-xs text-(--ant-color-text-secondary)">
        Mô tả ngắn nội dung ảnh, dùng cho SEO và trình đọc màn hình.
      </span>
      <Input.TextArea
        autoFocus
        value={draft}
        maxLength={250}
        autoSize={{ minRows: 2, maxRows: 4 }}
        placeholder="Ví dụ: Poster phim Mai tại Trung tâm Chiếu phim Quốc gia"
        onChange={(event) => setDraft(event.target.value)}
        onPressEnter={(event) => {
          event.preventDefault();
          onSave(draft.trim());
        }}
        onBlur={() => onSave(draft.trim())}
      />
    </div>
  );
};

/** Ô nhập chiều rộng: chỉ áp dụng khi Enter/rời ô (gõ "640" không làm ảnh co về 6px rồi 64px). */
const WidthInput = ({
  value,
  unit,
  onCommit
}: {
  value: number | null;
  unit: "px" | "%";
  onCommit: (amount: number | null) => void;
}) => {
  const [draft, setDraft] = useState<number | null>(value);
  const commit = () => {
    if (draft !== value) onCommit(draft);
  };
  return (
    <Tooltip title="Chiều rộng ảnh, giữ nguyên tỷ lệ (Enter để áp dụng; để trống = kích thước gốc)">
      <InputNumber
        size="small"
        aria-label="Chiều rộng ảnh"
        className="w-20!"
        min={unit === "%" ? 5 : 20}
        max={unit === "%" ? 100 : 4000}
        precision={0}
        value={draft}
        placeholder="Gốc"
        onChange={(next) => setDraft(next === null ? null : Number(next))}
        onPressEnter={commit}
        onBlur={commit}
      />
    </Tooltip>
  );
};

interface ImageMenuProps extends MenuProps {
  onReplace: () => void;
}

/** Thanh công cụ nổi khi chọn ảnh: căn lề, chữ bao quanh, kích thước, Alt, chú thích, thay, xóa. */
export const ImageBubbleMenu = ({ editor, scrollTarget, onReplace }: ImageMenuProps) => {
  const attrs = useEditorState({
    editor,
    selector: ({ editor: current }) =>
      current.isActive("newsImage")
        ? ({ ...current.getAttributes("newsImage") } as NewsImageAttrs)
        : null
  });
  const [altOpen, setAltOpen] = useState(false);
  const update = (patch: Partial<NewsImageAttrs>) =>
    editor.chain().focus().updateNewsImage(patch).run();
  const width = parseWidth(attrs?.width ?? null);

  const setAlign = (align: ImageAlign, wrap: boolean) => update({ align, wrap });
  const setWidth = (amount: number | null, unit: "px" | "%") => {
    if (!amount) {
      update({ width: null, height: null });
      return;
    }
    if (unit === "%") {
      update({ width: `${Math.min(100, Math.max(5, Math.round(amount)))}%`, height: null });
      return;
    }
    const img = editor.view.dom.querySelector<HTMLImageElement>(".ProseMirror-selectednode img");
    const ratio = img?.naturalWidth ? img.naturalHeight / img.naturalWidth : 0;
    const px = Math.max(20, Math.round(amount));
    update({ width: String(px), height: ratio ? String(Math.round(px * ratio)) : null });
  };

  return (
    <BubbleMenu
      editor={editor}
      pluginKey="newsImageBubble"
      options={floatingOptions(scrollTarget)}
      shouldShow={({ editor: current }) => current.isEditable && current.isActive("newsImage")}
    >
      {attrs && (
        <div className="news-floating-menu" data-testid="image-bubble-menu">
          <ToolButton
            label="Ảnh căn trái"
            icon={<AlignLeft size={15} />}
            active={attrs.align === "left" && !attrs.wrap}
            onClick={() => setAlign("left", false)}
          />
          <ToolButton
            label="Ảnh căn giữa"
            icon={<AlignCenter size={15} />}
            active={attrs.align === "center" || attrs.align === null}
            onClick={() => setAlign("center", false)}
          />
          <ToolButton
            label="Ảnh căn phải"
            icon={<AlignRight size={15} />}
            active={attrs.align === "right" && !attrs.wrap}
            onClick={() => setAlign("right", false)}
          />
          <ToolButton
            label="Chữ bao quanh, ảnh bên trái"
            icon={<WrapText size={15} />}
            active={attrs.align === "left" && attrs.wrap}
            onClick={() => setAlign("left", true)}
          >
            <span className="text-[10px]">T</span>
          </ToolButton>
          <ToolButton
            label="Chữ bao quanh, ảnh bên phải"
            icon={<WrapText size={15} className="-scale-x-100" />}
            active={attrs.align === "right" && attrs.wrap}
            onClick={() => setAlign("right", true)}
          >
            <span className="text-[10px]">P</span>
          </ToolButton>
          <span className="mx-1 h-5 w-px bg-(--ant-color-border-secondary)" />
          <WidthInput
            key={attrs.width ?? "auto"}
            value={width.amount}
            unit={width.unit}
            onCommit={(amount) => setWidth(amount, width.unit)}
          />
          <Select
            size="small"
            aria-label="Đơn vị chiều rộng"
            className="w-16"
            value={width.unit}
            options={[
              { value: "px", label: "px" },
              { value: "%", label: "%" }
            ]}
            onChange={(unit) => {
              const img = editor.view.dom.querySelector<HTMLImageElement>(
                ".ProseMirror-selectednode img"
              );
              const container = img?.closest("p, li, td, th, .tiptap") as HTMLElement | null;
              const current = img ? img.getBoundingClientRect().width / cssZoomOf(img) : 0;
              const full = container?.clientWidth ?? 0;
              if (unit === "%") setWidth(full ? (current / full) * 100 : 100, "%");
              else setWidth(current || null, "px");
            }}
          />
          {[25, 50, 75, 100].map((percent) => (
            <ToolButton
              key={percent}
              label={`Rộng ${percent}% khung nội dung`}
              icon={null}
              active={attrs.width === `${percent}%`}
              onClick={() => setWidth(percent, "%")}
            >
              <span className="text-xs">{percent}%</span>
            </ToolButton>
          ))}
          <ToolButton
            label="Kích thước gốc"
            icon={<ImageIcon size={15} />}
            active={!attrs.width}
            onClick={() => setWidth(null, "px")}
          />
          <span className="mx-1 h-5 w-px bg-(--ant-color-border-secondary)" />
          <Popover
            trigger="click"
            open={altOpen}
            onOpenChange={setAltOpen}
            title="Alt text"
            content={
              <AltEditor
                value={attrs.alt ?? ""}
                onSave={(alt) => {
                  if (alt !== (attrs.alt ?? "")) update({ alt });
                }}
              />
            }
          >
            <span>
              <ToolButton
                label={attrs.alt ? `Alt: ${attrs.alt}` : "Thêm Alt text (mô tả ảnh)"}
                icon={null}
                active={!!attrs.alt}
                onClick={() => undefined}
              >
                <span
                  className={`text-xs font-semibold ${attrs.alt ? "" : "text-(--ant-color-warning)"}`}
                >
                  ALT
                </span>
              </ToolButton>
            </span>
          </Popover>
          <ToolButton
            label={attrs.caption === null ? "Thêm chú thích ảnh" : "Bỏ chú thích ảnh"}
            icon={<Captions size={15} />}
            active={attrs.caption !== null}
            onClick={() => update({ caption: attrs.caption === null ? "" : null })}
          />
          <ToolButton label="Thay ảnh khác" icon={<Replace size={15} />} onClick={onReplace} />
          <ToolButton
            label="Xóa ảnh"
            shortcut="Delete"
            icon={<Trash2 size={15} className="text-(--ant-color-error)" />}
            onClick={() => editor.chain().focus().deleteSelection().run()}
          />
        </div>
      )}
    </BubbleMenu>
  );
};

/** Thanh công cụ bảng: hiện khi con trỏ ở trong bảng. */
export const TableBar = ({ editor }: { editor: Editor }) => {
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      inTable: current.isActive("table"),
      canMerge: current.can().mergeCells(),
      canSplit: current.can().splitCell()
    })
  });
  if (!state.inTable || !editor.isEditable) return null;
  const chain = () => editor.chain().focus();
  const action = (label: string, run: () => void, danger = false) => (
    <button
      type="button"
      className={`news-tool-btn px-2! text-xs ${danger ? "text-(--ant-color-error)!" : ""}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={run}
    >
      {label}
    </button>
  );
  return (
    <div
      className="news-table-bar"
      role="toolbar"
      aria-label="Công cụ bảng"
      data-testid="table-bar"
    >
      <span className="mr-1 flex items-center gap-1 font-medium">
        <Columns2 size={14} /> Bảng:
      </span>
      {action("+ Hàng trên", () => chain().addRowBefore().run())}
      {action("+ Hàng dưới", () => chain().addRowAfter().run())}
      {action("Xóa hàng", () => chain().deleteRow().run())}
      <span className="mx-1 h-4 w-px bg-(--ant-color-border-secondary)" />
      {action("+ Cột trái", () => chain().addColumnBefore().run())}
      {action("+ Cột phải", () => chain().addColumnAfter().run())}
      {action("Xóa cột", () => chain().deleteColumn().run())}
      <span className="mx-1 h-4 w-px bg-(--ant-color-border-secondary)" />
      <ToolButton
        label="Gộp ô (chọn nhiều ô bằng cách kéo chuột)"
        icon={<TableCellsMerge size={15} />}
        disabled={!state.canMerge}
        onClick={() => chain().mergeCells().run()}
      />
      <ToolButton
        label="Tách ô"
        icon={<TableCellsSplit size={15} />}
        disabled={!state.canSplit}
        onClick={() => chain().splitCell().run()}
      />
      {action("Hàng tiêu đề", () => chain().toggleHeaderRow().run())}
      <span className="mx-1 h-4 w-px bg-(--ant-color-border-secondary)" />
      {action("Xóa bảng", () => chain().deleteTable().run(), true)}
    </div>
  );
};
