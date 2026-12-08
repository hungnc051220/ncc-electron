import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Checkbox, Dropdown, Popover, Select } from "antd";
import {
  AlignCenter,
  AlignJustify,
  AlignLeft,
  AlignRight,
  Baseline,
  Bold,
  Code,
  Highlighter,
  ImagePlus,
  IndentDecrease,
  IndentIncrease,
  Italic,
  Link2,
  List,
  ListOrdered,
  Maximize2,
  Minimize2,
  Minus,
  Quote,
  Redo2,
  RemoveFormatting,
  Search,
  Strikethrough,
  Subscript,
  Superscript,
  Table,
  Underline,
  Undo2,
  UnfoldVertical
} from "lucide-react";
import { useState } from "react";
import { ColorButton, ToolButton, ToolGroup, tip } from "./controls";

export const FONT_FAMILIES = [
  { label: "Arial", value: "Arial, Helvetica, sans-serif" },
  { label: "Times New Roman", value: '"Times New Roman", Times, serif' },
  { label: "Tahoma", value: "Tahoma, Geneva, sans-serif" },
  { label: "Verdana", value: "Verdana, Geneva, sans-serif" },
  { label: "Roboto", value: "Roboto, Arial, sans-serif" },
  { label: "Georgia", value: "Georgia, serif" },
  { label: "Courier New", value: '"Courier New", Courier, monospace' }
];
const FONT_SIZES = [
  "12px",
  "13px",
  "14px",
  "15px",
  "16px",
  "18px",
  "20px",
  "24px",
  "28px",
  "32px",
  "36px",
  "48px"
];
const LINE_HEIGHTS = ["1", "1.15", "1.5", "1.8", "2", "2.5"];
const BLOCK_TYPES = [
  { value: "p", label: "Đoạn văn" },
  ...[1, 2, 3, 4, 5, 6].map((level) => ({ value: `h${level}`, label: `Tiêu đề ${level}` }))
];

const firstFamily = (value: string) =>
  value.split(",")[0].replace(/["']/g, "").trim().toLowerCase();

/** Font đang dùng → nhãn trong danh sách (bài cũ ghi "arial,helvetica,sans-serif"). */
const fontLabel = (value: string | undefined) => {
  if (!value) return undefined;
  return (
    FONT_FAMILIES.find((font) => firstFamily(font.value) === firstFamily(value))?.value ?? value
  );
};

const TablePicker = ({
  onPick
}: {
  onPick: (rows: number, cols: number, header: boolean) => void;
}) => {
  const [hover, setHover] = useState({ rows: 0, cols: 0 });
  const [header, setHeader] = useState(true);
  return (
    <div className="flex flex-col gap-2" onMouseLeave={() => setHover({ rows: 0, cols: 0 })}>
      <div className="grid grid-cols-8 gap-0.5">
        {Array.from({ length: 64 }, (_, index) => {
          const row = Math.floor(index / 8) + 1;
          const col = (index % 8) + 1;
          const active = row <= hover.rows && col <= hover.cols;
          return (
            <button
              key={index}
              type="button"
              aria-label={`Bảng ${row} hàng × ${col} cột`}
              className={`size-5 cursor-pointer rounded-sm border ${
                active
                  ? "border-(--ant-color-primary) bg-(--ant-color-primary-bg)"
                  : "border-(--ant-color-border) bg-transparent"
              }`}
              onMouseEnter={() => setHover({ rows: row, cols: col })}
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => onPick(row, col, header)}
            />
          );
        })}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span>
          {hover.rows ? `${hover.rows} hàng × ${hover.cols} cột` : "Chọn kích thước bảng"}
        </span>
        <Checkbox checked={header} onChange={(event) => setHeader(event.target.checked)}>
          <span className="text-xs">Hàng tiêu đề</span>
        </Checkbox>
      </div>
    </div>
  );
};

interface EditorToolbarProps {
  editor: Editor;
  disabled: boolean;
  htmlMode: boolean;
  fullscreen: boolean;
  onLink: () => void;
  onUploadImages: () => void;
  onImageUrl: () => void;
  onSearch: () => void;
  onToggleHtml: () => void;
  onToggleFullscreen: () => void;
}

const EditorToolbar = ({
  editor,
  disabled: readOnly,
  htmlMode,
  fullscreen,
  onLink,
  onUploadImages,
  onImageUrl,
  onSearch,
  onToggleHtml,
  onToggleFullscreen
}: EditorToolbarProps) => {
  const [tableOpen, setTableOpen] = useState(false);
  const state = useEditorState({
    editor,
    selector: ({ editor: current }) => {
      const textStyle = current.getAttributes("textStyle");
      const heading = [1, 2, 3, 4, 5, 6].find((level) => current.isActive("heading", { level }));
      const block = current.state.selection.$from.parent;
      return {
        canUndo: current.can().undo(),
        canRedo: current.can().redo(),
        blockType: heading ? `h${heading}` : "p",
        fontFamily: fontLabel(textStyle.fontFamily as string | undefined),
        fontSize: (textStyle.fontSize as string | undefined) ?? undefined,
        color: (textStyle.color as string | undefined) ?? null,
        backgroundColor: (textStyle.backgroundColor as string | undefined) ?? null,
        lineHeight: (block.attrs.lineHeight as string | null) ?? null,
        bold: current.isActive("bold"),
        italic: current.isActive("italic"),
        underline: current.isActive("underline"),
        strike: current.isActive("strike"),
        subscript: current.isActive("subscript"),
        superscript: current.isActive("superscript"),
        align: (["left", "center", "right", "justify"] as const).find((value) =>
          current.isActive({ textAlign: value })
        ),
        bulletList: current.isActive("bulletList"),
        orderedList: current.isActive("orderedList"),
        blockquote: current.isActive("blockquote"),
        link: current.isActive("link")
      };
    }
  });
  const disabled = readOnly || htmlMode;
  const chain = () => editor.chain().focus();

  const setBlockType = (value: string) => {
    if (value === "p") chain().setParagraph().run();
    else
      chain()
        .setHeading({ level: Number(value.slice(1)) as 1 | 2 | 3 | 4 | 5 | 6 })
        .run();
  };

  return (
    <div className="news-toolbar" role="toolbar" aria-label="Công cụ soạn thảo">
      <ToolGroup>
        <ToolButton
          label="Hoàn tác"
          shortcut="Mod+Z"
          icon={<Undo2 size={16} />}
          disabled={disabled || !state.canUndo}
          onClick={() => chain().undo().run()}
        />
        <ToolButton
          label="Làm lại"
          shortcut="Mod+Y"
          icon={<Redo2 size={16} />}
          disabled={disabled || !state.canRedo}
          onClick={() => chain().redo().run()}
        />
      </ToolGroup>
      <ToolGroup>
        <Select
          size="small"
          aria-label="Kiểu đoạn"
          className="w-28"
          value={state.blockType}
          disabled={disabled}
          options={BLOCK_TYPES}
          onChange={setBlockType}
          title="Kiểu đoạn: đoạn văn hoặc tiêu đề H1–H6"
        />
        <Select
          size="small"
          aria-label="Font chữ"
          className="w-32"
          placeholder="Font chữ"
          value={state.fontFamily}
          disabled={disabled}
          allowClear
          popupMatchSelectWidth={false}
          options={FONT_FAMILIES.map((font) => ({
            value: font.value,
            label: <span style={{ fontFamily: font.value }}>{font.label}</span>
          }))}
          onChange={(value?: string) =>
            value ? chain().setFontFamily(value).run() : chain().unsetFontFamily().run()
          }
          onClear={() => chain().unsetFontFamily().run()}
        />
        <Select
          size="small"
          aria-label="Cỡ chữ"
          className="w-20"
          placeholder="Cỡ"
          value={state.fontSize}
          disabled={disabled}
          allowClear
          options={FONT_SIZES.map((size) => ({ value: size, label: size.replace("px", "") }))}
          onChange={(value?: string) =>
            value ? chain().setFontSize(value).run() : chain().unsetFontSize().run()
          }
          onClear={() => chain().unsetFontSize().run()}
        />
      </ToolGroup>
      <ToolGroup>
        <ToolButton
          label="In đậm"
          shortcut="Mod+B"
          icon={<Bold size={16} />}
          active={state.bold}
          disabled={disabled}
          onClick={() => chain().toggleBold().run()}
        />
        <ToolButton
          label="In nghiêng"
          shortcut="Mod+I"
          icon={<Italic size={16} />}
          active={state.italic}
          disabled={disabled}
          onClick={() => chain().toggleItalic().run()}
        />
        <ToolButton
          label="Gạch chân"
          shortcut="Mod+U"
          icon={<Underline size={16} />}
          active={state.underline}
          disabled={disabled}
          onClick={() => chain().toggleUnderline().run()}
        />
        <ToolButton
          label="Gạch ngang"
          shortcut="Mod+Shift+S"
          icon={<Strikethrough size={16} />}
          active={state.strike}
          disabled={disabled}
          onClick={() => chain().toggleStrike().run()}
        />
        <ToolButton
          label="Chỉ số trên"
          shortcut="Mod+."
          icon={<Superscript size={16} />}
          active={state.superscript}
          disabled={disabled}
          onClick={() => chain().toggleSuperscript().run()}
        />
        <ToolButton
          label="Chỉ số dưới"
          shortcut="Mod+,"
          icon={<Subscript size={16} />}
          active={state.subscript}
          disabled={disabled}
          onClick={() => chain().toggleSubscript().run()}
        />
        <ColorButton
          label="Màu chữ"
          icon={<Baseline size={16} />}
          value={state.color}
          disabled={disabled}
          onChange={(color) => chain().setColor(color).run()}
          onClear={() => chain().unsetColor().run()}
        />
        <ColorButton
          label="Màu nền chữ"
          icon={<Highlighter size={16} />}
          value={state.backgroundColor}
          disabled={disabled}
          onChange={(color) => chain().setBackgroundColor(color).run()}
          onClear={() => chain().unsetBackgroundColor().run()}
        />
        <ToolButton
          label="Xóa định dạng"
          icon={<RemoveFormatting size={16} />}
          disabled={disabled}
          onClick={() => chain().unsetAllMarks().setBlockLineHeight(null).unsetTextAlign().run()}
        />
      </ToolGroup>
      <ToolGroup>
        <ToolButton
          label="Căn trái"
          shortcut="Mod+Shift+L"
          icon={<AlignLeft size={16} />}
          active={state.align === "left"}
          disabled={disabled}
          onClick={() => chain().setTextAlign("left").run()}
        />
        <ToolButton
          label="Căn giữa"
          shortcut="Mod+Shift+E"
          icon={<AlignCenter size={16} />}
          active={state.align === "center"}
          disabled={disabled}
          onClick={() => chain().setTextAlign("center").run()}
        />
        <ToolButton
          label="Căn phải"
          shortcut="Mod+Shift+R"
          icon={<AlignRight size={16} />}
          active={state.align === "right"}
          disabled={disabled}
          onClick={() => chain().setTextAlign("right").run()}
        />
        <ToolButton
          label="Căn đều hai bên"
          shortcut="Mod+Shift+J"
          icon={<AlignJustify size={16} />}
          active={state.align === "justify"}
          disabled={disabled}
          onClick={() => chain().setTextAlign("justify").run()}
        />
        <Dropdown
          disabled={disabled}
          trigger={["click"]}
          menu={{
            selectable: true,
            selectedKeys: [state.lineHeight ?? "default"],
            items: [
              { key: "default", label: "Mặc định" },
              ...LINE_HEIGHTS.map((value) => ({ key: value, label: value }))
            ],
            onClick: ({ key }) =>
              chain()
                .setBlockLineHeight(key === "default" ? null : key)
                .run()
          }}
        >
          <span>
            <ToolButton
              label="Giãn dòng"
              icon={<UnfoldVertical size={16} />}
              active={!!state.lineHeight}
              disabled={disabled}
              onClick={() => undefined}
            />
          </span>
        </Dropdown>
        <ToolButton
          label="Giảm thụt lề"
          shortcut="Shift+Tab"
          icon={<IndentDecrease size={16} />}
          disabled={disabled}
          onClick={() => chain().outdent().run()}
        />
        <ToolButton
          label="Tăng thụt lề"
          shortcut="Tab"
          icon={<IndentIncrease size={16} />}
          disabled={disabled}
          onClick={() => chain().indent().run()}
        />
      </ToolGroup>
      <ToolGroup>
        <ToolButton
          label="Danh sách dấu chấm"
          shortcut="Mod+Shift+8"
          icon={<List size={16} />}
          active={state.bulletList}
          disabled={disabled}
          onClick={() => chain().toggleBulletList().run()}
        />
        <ToolButton
          label="Danh sách số"
          shortcut="Mod+Shift+7"
          icon={<ListOrdered size={16} />}
          active={state.orderedList}
          disabled={disabled}
          onClick={() => chain().toggleOrderedList().run()}
        />
        <ToolButton
          label="Trích dẫn"
          shortcut="Mod+Shift+B"
          icon={<Quote size={16} />}
          active={state.blockquote}
          disabled={disabled}
          onClick={() => chain().toggleBlockquote().run()}
        />
        <ToolButton
          label="Đường phân cách"
          icon={<Minus size={16} />}
          disabled={disabled}
          onClick={() => chain().setHorizontalRule().run()}
        />
      </ToolGroup>
      <ToolGroup>
        <ToolButton
          label="Chèn/sửa liên kết"
          shortcut="Mod+K"
          icon={<Link2 size={16} />}
          active={state.link}
          disabled={disabled}
          onClick={onLink}
        />
        <Dropdown
          disabled={disabled}
          trigger={["click"]}
          menu={{
            items: [
              { key: "upload", label: "Tải ảnh từ máy (chọn được nhiều ảnh)" },
              { key: "url", label: "Chèn ảnh từ URL" }
            ],
            onClick: ({ key }) => (key === "upload" ? onUploadImages() : onImageUrl())
          }}
        >
          <span>
            <ToolButton
              label="Chèn ảnh (hoặc kéo thả/dán ảnh vào nội dung)"
              icon={<ImagePlus size={16} />}
              disabled={disabled}
              onClick={() => undefined}
            />
          </span>
        </Dropdown>
        <Popover
          trigger="click"
          open={tableOpen && !disabled}
          onOpenChange={setTableOpen}
          placement="bottomLeft"
          content={
            <TablePicker
              onPick={(rows, cols, withHeaderRow) => {
                setTableOpen(false);
                chain().insertTable({ rows, cols, withHeaderRow }).run();
              }}
            />
          }
        >
          <span>
            <ToolButton
              label="Chèn bảng"
              icon={<Table size={16} />}
              disabled={disabled}
              onClick={() => undefined}
            />
          </span>
        </Popover>
      </ToolGroup>
      <ToolGroup>
        <ToolButton
          label="Tìm kiếm và thay thế"
          shortcut="Mod+F"
          icon={<Search size={16} />}
          disabled={htmlMode}
          onClick={onSearch}
        />
        <ToolButton
          label={htmlMode ? "Quay lại trình soạn trực quan" : "Sửa mã HTML"}
          icon={<Code size={16} />}
          active={htmlMode}
          disabled={readOnly && !htmlMode}
          onClick={onToggleHtml}
        />
        <ToolButton
          label={fullscreen ? "Thoát toàn màn hình (Esc)" : tip("Soạn toàn màn hình")}
          icon={fullscreen ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
          active={fullscreen}
          onClick={onToggleFullscreen}
        />
      </ToolGroup>
    </div>
  );
};

export default EditorToolbar;
