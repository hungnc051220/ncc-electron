import { Node } from "@tiptap/core";
import Paragraph from "@tiptap/extension-paragraph";

const BLOCK_CHILD = "p, div, h1, h2, h3, h4, h5, h6, ul, ol, table, blockquote, figure, hr, pre";

/**
 * `<div>` chỉ chứa chữ (bài dán từ Facebook/Draft.js) được đọc thành đoạn văn — trên website `<div>` và `<p>`
 * hiển thị như nhau (đều không có lề). `<div>` chứa khối con chỉ là vỏ bọc: đọc tiếp nội dung bên trong.
 */
export const NewsParagraph = Paragraph.extend({
  parseHTML() {
    return [
      { tag: "p" },
      {
        tag: "div",
        priority: 40,
        getAttrs: (node) => ((node as HTMLElement).querySelector(BLOCK_CHILD) ? false : null)
      }
    ];
  }
});

const IFRAME_ATTRIBUTES = [
  "src",
  "width",
  "height",
  "frameborder",
  "allow",
  "allowfullscreen",
  "title",
  "style"
];

/**
 * Video/bản đồ nhúng `<iframe>` của bài cũ: giữ nguyên khi lưu. Trong trình soạn chỉ hiện ô giữ chỗ
 * (không tải trang ngoài bên trong ứng dụng POS).
 */
export const LegacyIframe = Node.create({
  name: "legacyIframe",
  inline: true,
  group: "inline",
  atom: true,
  draggable: true,

  addAttributes() {
    return Object.fromEntries(
      IFRAME_ATTRIBUTES.map((name) => [
        name,
        {
          default: null,
          parseHTML: (element: HTMLElement) => element.getAttribute(name),
          renderHTML: (attributes: Record<string, unknown>) =>
            attributes[name] === null || attributes[name] === undefined
              ? {}
              : { [name]: attributes[name] }
        }
      ])
    );
  },

  parseHTML() {
    return [{ tag: "iframe[src]" }];
  },

  renderHTML({ HTMLAttributes }) {
    return ["iframe", HTMLAttributes];
  },

  addNodeView() {
    return ({ node }) => {
      const dom = document.createElement("span");
      dom.className = "news-embed-placeholder";
      dom.contentEditable = "false";
      dom.textContent = `Nội dung nhúng (video/bản đồ): ${String(node.attrs.src ?? "")}`;
      return { dom };
    };
  }
});
