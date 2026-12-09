import { mergeAttributes, Node } from "@tiptap/core";
import { ReactNodeViewRenderer } from "@tiptap/react";
import NewsImageView from "../NewsImageView";
import type { ImageUploadStore } from "../uploadStore";
import { collectAttributes, leftoverStyle } from "./preserveHtml";

export type ImageAlign = "left" | "center" | "right";

export interface NewsImageAttrs {
  src: string | null;
  alt: string | null;
  title: string | null;
  /** `"640"` (px) hoặc `"50%"`; `null` = kích thước gốc (website giới hạn `max-width: 100%`). */
  width: string | null;
  height: string | null;
  /** `null` = ảnh cũ không căn (website mặc định căn giữa). */
  align: ImageAlign | null;
  /** Chữ bao quanh ảnh (float trái/phải theo `align`). */
  wrap: boolean;
  caption: string | null;
  extraStyle: string | null;
  htmlAttrs: Record<string, string> | null;
  /** Ảnh đang tải lên (không ghi ra HTML). */
  uploadId: string | null;
}

export interface NewsImageOptions {
  uploads: ImageUploadStore | null;
}

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    newsImage: {
      insertNewsImage: (attrs: Partial<NewsImageAttrs>, position?: number) => ReturnType;
      updateNewsImage: (attrs: Partial<NewsImageAttrs>) => ReturnType;
    };
  }
}

/** Style căn ảnh — cùng dạng với ảnh trong bài cũ (`display: block; margin-left: auto; margin-right: auto`). */
export const alignStyle = (align: ImageAlign | null, wrap: boolean) => {
  if (!align) return "";
  if (wrap && align !== "center") {
    return align === "left"
      ? "float: left; margin: 4px 16px 8px 0"
      : "float: right; margin: 4px 0 8px 16px";
  }
  if (align === "left") return "display: block; margin-left: 0; margin-right: auto";
  if (align === "right") return "display: block; margin-left: auto; margin-right: 0";
  return "display: block; margin-left: auto; margin-right: auto";
};

const isPercent = (value: unknown) => typeof value === "string" && value.trim().endsWith("%");

/** `cursor` không ghi lại: module resize ảnh của website-admin cũ để lại `cursor: nwse-resize` trong HTML. */
const IMAGE_MANAGED_STYLE = ["display", "float", "margin", "width", "height", "cursor"];
const CAPTION_STYLE =
  "display: block; margin-top: 6px; font-size: 0.875em; font-style: italic; text-align: center; opacity: 0.85";

const parseAlign = (element: HTMLElement): Pick<NewsImageAttrs, "align" | "wrap"> => {
  const style = element.style;
  if (style.float === "left" || style.float === "right") return { align: style.float, wrap: true };
  const left = style.marginLeft;
  const right = style.marginRight;
  if (left === "auto" && right === "auto") return { align: "center", wrap: false };
  if (right === "auto" && (left === "0px" || left === "0")) return { align: "left", wrap: false };
  if (left === "auto" && (right === "0px" || right === "0")) return { align: "right", wrap: false };
  return { align: null, wrap: false };
};

const parseWidth = (element: HTMLElement, img: HTMLElement) => {
  if (isPercent(element.style.width)) return element.style.width;
  if (/^\d+(\.\d+)?px$/.test(element.style.width)) return String(parseFloat(element.style.width));
  return img.getAttribute("width");
};

const parseImage = (img: HTMLElement): Partial<NewsImageAttrs> => ({
  src: img.getAttribute("src"),
  alt: img.getAttribute("alt"),
  title: img.getAttribute("title"),
  width: parseWidth(img, img),
  height: isPercent(img.style.width) ? null : img.getAttribute("height"),
  ...parseAlign(img),
  caption: null,
  extraStyle: leftoverStyle(img, IMAGE_MANAGED_STYLE) || null,
  htmlAttrs: collectAttributes(img, ["src", "alt", "title", "width", "height"]),
  uploadId: img.getAttribute("data-ncc-upload")
});

const parseFigure = (figure: HTMLElement): Partial<NewsImageAttrs> | false => {
  const img = figure.querySelector("img");
  if (!img) return false;
  const caption = figure.querySelector("[data-ncc-caption]");
  return {
    ...parseImage(img),
    ...parseAlign(figure),
    width: parseWidth(figure, img),
    extraStyle: leftoverStyle(img, IMAGE_MANAGED_STYLE) || null,
    caption: caption?.textContent ?? ""
  };
};

/** Thuộc tính width/height của thẻ img: giữ được kích thước cả ở trang website bỏ style inline (Giới thiệu…). */
const sizeAttributes = (attrs: NewsImageAttrs) =>
  isPercent(attrs.width)
    ? {}
    : {
        width: attrs.width ?? undefined,
        height: attrs.width ? (attrs.height ?? undefined) : undefined
      };

const joinStyle = (...parts: (string | null | undefined)[]) =>
  parts.filter((part) => part && part.trim()).join("; ") || undefined;

/**
 * Ảnh trong nội dung bài: node inline (giống ảnh của bài cũ nằm trong `<p>`), có căn lề, chữ bao quanh,
 * kích thước px/%, chú thích và Alt. Ảnh có chú thích ghi dạng
 * `<span data-ncc-figure style="display:block…"><img …><span data-ncc-caption>…</span></span>`
 * (thẻ `<figure>` không được nằm trong `<p>`).
 */
export const NewsImage = Node.create<NewsImageOptions>({
  name: "newsImage",
  inline: true,
  group: "inline",
  atom: true,
  draggable: true,
  selectable: true,

  addOptions() {
    return { uploads: null };
  },

  addAttributes() {
    // Giá trị do `getAttrs` của parseHTML quyết định; `parseHTML: () => null` để Tiptap không tự đọc lại
    // thuộc tính cùng tên (sẽ đổi "607" thành số và bỏ qua quy tắc của ảnh có chú thích).
    const own = (defaultValue: unknown) => ({
      default: defaultValue,
      rendered: false,
      parseHTML: () => null
    });
    return {
      src: own(null),
      alt: own(null),
      title: own(null),
      width: own(null),
      height: own(null),
      align: own(null),
      wrap: own(false),
      caption: own(null),
      extraStyle: own(null),
      htmlAttrs: own(null),
      uploadId: own(null)
    };
  },

  parseHTML() {
    return [
      {
        tag: "span[data-ncc-figure]",
        priority: 100,
        getAttrs: (node) => parseFigure(node as HTMLElement)
      },
      {
        tag: "img[src]",
        getAttrs: (node) => parseImage(node as HTMLElement)
      },
      {
        tag: "img[data-ncc-upload]",
        getAttrs: (node) => parseImage(node as HTMLElement)
      }
    ];
  },

  renderHTML({ node }) {
    const attrs = node.attrs as NewsImageAttrs;
    if (!attrs.src) return ["span", { "data-ncc-upload": attrs.uploadId ?? "" }];
    const percentWidth = isPercent(attrs.width) ? `width: ${attrs.width}; height: auto` : null;
    const img = {
      ...(attrs.htmlAttrs ?? {}),
      src: attrs.src,
      alt: attrs.alt ?? "",
      title: attrs.title ?? undefined,
      ...sizeAttributes(attrs)
    };
    if (attrs.caption === null) {
      return [
        "img",
        mergeAttributes(img, {
          style: joinStyle(alignStyle(attrs.align, attrs.wrap), percentWidth, attrs.extraStyle)
        })
      ];
    }
    const figureWidth = attrs.width
      ? isPercent(attrs.width)
        ? `width: ${attrs.width}`
        : `width: ${attrs.width}px; max-width: 100%`
      : null;
    return [
      "span",
      {
        "data-ncc-figure": "",
        style: joinStyle(alignStyle(attrs.align ?? "center", attrs.wrap), figureWidth)
      },
      [
        "img",
        mergeAttributes(img, {
          style: joinStyle("display: block; width: 100%; height: auto", attrs.extraStyle)
        })
      ],
      ["span", { "data-ncc-caption": "", style: CAPTION_STYLE }, attrs.caption]
    ];
  },

  renderText({ node }) {
    return node.attrs.caption ? `[${node.attrs.caption}]` : "";
  },

  addCommands() {
    return {
      insertNewsImage:
        (attrs, position) =>
        ({ commands }) => {
          const content = { type: this.name, attrs };
          return position === undefined
            ? commands.insertContent(content)
            : commands.insertContentAt(position, content);
        },
      updateNewsImage:
        (attrs) =>
        ({ commands }) =>
          commands.updateAttributes(this.name, attrs)
    };
  },

  addNodeView() {
    return ReactNodeViewRenderer(NewsImageView);
  }
});
