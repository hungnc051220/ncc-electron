import type { Editor } from "@tiptap/react";
import { useEditorState } from "@tiptap/react";
import { Button, Checkbox, Input, type InputRef } from "antd";
import { ChevronDown, ChevronUp, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";

interface SearchPanelProps {
  editor: Editor;
  /** Tăng mỗi lần mở lại (Ctrl+F khi đang mở): focus lại ô tìm. */
  focusKey: number;
  onClose: () => void;
}

/** Tìm kiếm và thay thế trong nội dung (Ctrl+F / Ctrl+H). */
const SearchPanel = ({ editor, focusKey, onClose }: SearchPanelProps) => {
  const [term, setTerm] = useState(editor.storage.searchReplace.term);
  const [replacement, setReplacement] = useState("");
  const [caseSensitive, setCaseSensitive] = useState(false);
  const inputRef = useRef<InputRef>(null);
  const result = useEditorState({
    editor,
    selector: ({ editor: current }) => ({
      total: current.storage.searchReplace?.results.length ?? 0,
      current: current.storage.searchReplace?.current ?? 0
    })
  });

  useEffect(() => {
    inputRef.current?.focus({ cursor: "all" });
  }, [focusKey]);

  useEffect(() => {
    editor.commands.setSearchTerm(term, caseSensitive);
  }, [caseSensitive, editor, term]);

  useEffect(() => () => void editor.commands.clearSearch(), [editor]);

  const readOnly = !editor.isEditable;

  return (
    <div
      className="flex flex-wrap items-center gap-2 border-b border-(--ant-color-border-secondary) bg-(--ant-color-fill-quaternary) px-3 py-1.5"
      role="search"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onClose();
          editor.commands.focus();
        }
      }}
    >
      <Input
        ref={inputRef}
        size="small"
        className="w-56!"
        placeholder="Tìm trong nội dung"
        aria-label="Tìm trong nội dung"
        value={term}
        onChange={(event) => setTerm(event.target.value)}
        onPressEnter={(event) =>
          event.shiftKey ? editor.commands.findPrevious() : editor.commands.findNext()
        }
        suffix={
          <span className="text-xs text-(--ant-color-text-tertiary)">
            {term ? `${result.total ? result.current + 1 : 0}/${result.total}` : ""}
          </span>
        }
      />
      <Button
        size="small"
        type="text"
        aria-label="Kết quả trước (Shift+Enter)"
        icon={<ChevronUp size={16} />}
        disabled={!result.total}
        onClick={() => editor.commands.findPrevious()}
      />
      <Button
        size="small"
        type="text"
        aria-label="Kết quả tiếp (Enter)"
        icon={<ChevronDown size={16} />}
        disabled={!result.total}
        onClick={() => editor.commands.findNext()}
      />
      <Checkbox
        checked={caseSensitive}
        onChange={(event) => setCaseSensitive(event.target.checked)}
      >
        <span className="text-xs">Phân biệt hoa/thường</span>
      </Checkbox>
      {!readOnly && (
        <>
          <Input
            size="small"
            className="w-48!"
            placeholder="Thay bằng"
            aria-label="Thay bằng"
            value={replacement}
            onChange={(event) => setReplacement(event.target.value)}
          />
          <Button
            size="small"
            disabled={!result.total}
            onClick={() => editor.commands.replaceCurrent(replacement)}
          >
            Thay
          </Button>
          <Button
            size="small"
            disabled={!result.total}
            onClick={() => editor.commands.replaceAll(replacement)}
          >
            Thay tất cả
          </Button>
        </>
      )}
      <Button
        size="small"
        type="text"
        className="ml-auto"
        aria-label="Đóng tìm kiếm (Esc)"
        icon={<X size={16} />}
        onClick={onClose}
      />
    </div>
  );
};

export default SearchPanel;
