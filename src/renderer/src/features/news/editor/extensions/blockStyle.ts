import { Extension, type CommandProps } from "@tiptap/core";

/** Bước thụt lề (px), giống thói quen của Word/website-admin. */
export const INDENT_STEP_PX = 24;
const INDENT_MAX_PX = 240;
const INDENT_TYPES = ["paragraph", "heading"];

const parsePx = (value: string) => {
  const match = /^(\d+(?:\.\d+)?)px$/.exec(value.trim());
  return match ? Number(match[1]) : 0;
};

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    blockStyle: {
      /** Thụt lề đoạn/tiêu đề (trong danh sách: lùi mục danh sách). */
      indent: () => ReturnType;
      outdent: () => ReturnType;
      /** Giãn dòng của đoạn/tiêu đề đang chọn (`null` = mặc định). */
      setBlockLineHeight: (lineHeight: string | null) => ReturnType;
    };
  }
}

/**
 * Thụt lề (`margin-left`, giữ nguyên số px của bài cũ) và giãn dòng (`line-height`) của đoạn/tiêu đề, ghi bằng
 * style inline vì Website/App không có CSS của trình soạn.
 */
export const BlockStyle = Extension.create({
  name: "blockStyle",

  addGlobalAttributes() {
    return [
      {
        types: INDENT_TYPES,
        attributes: {
          marginLeft: {
            default: 0,
            parseHTML: (element) => parsePx(element.style.marginLeft),
            renderHTML: (attributes) =>
              attributes.marginLeft ? { style: `margin-left: ${attributes.marginLeft}px` } : {}
          },
          lineHeight: {
            default: null,
            parseHTML: (element) => element.style.lineHeight || null,
            renderHTML: (attributes) =>
              attributes.lineHeight ? { style: `line-height: ${attributes.lineHeight}` } : {}
          }
        }
      }
    ];
  },

  addCommands() {
    const shift = (delta: number, { state, tr, dispatch }: CommandProps) => {
      const { from, to } = state.selection;
      let changed = false;
      state.doc.nodesBetween(from, to, (node, pos) => {
        if (!INDENT_TYPES.includes(node.type.name)) return true;
        const next = Math.min(
          INDENT_MAX_PX,
          Math.max(0, Number(node.attrs.marginLeft || 0) + delta)
        );
        if (next === node.attrs.marginLeft) return false;
        tr.setNodeMarkup(pos, undefined, { ...node.attrs, marginLeft: next });
        changed = true;
        return false;
      });
      if (changed && dispatch) dispatch(tr);
      return changed;
    };
    return {
      indent: () => (props) =>
        props.editor.isActive("listItem")
          ? props.commands.sinkListItem("listItem")
          : shift(INDENT_STEP_PX, props),
      outdent: () => (props) =>
        props.editor.isActive("listItem")
          ? props.commands.liftListItem("listItem")
          : shift(-INDENT_STEP_PX, props),
      setBlockLineHeight:
        (lineHeight) =>
        ({ state, tr, dispatch }) => {
          const { from, to } = state.selection;
          state.doc.nodesBetween(from, to, (node, pos) => {
            if (!INDENT_TYPES.includes(node.type.name)) return true;
            tr.setNodeMarkup(pos, undefined, { ...node.attrs, lineHeight });
            return false;
          });
          if (dispatch) dispatch(tr);
          return true;
        }
    };
  },

  addKeyboardShortcuts() {
    return {
      Tab: () => this.editor.commands.indent(),
      "Shift-Tab": () => this.editor.commands.outdent()
    };
  }
});
