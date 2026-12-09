import Bold from "@tiptap/extension-bold";
import Italic from "@tiptap/extension-italic";
import { TextStyle } from "@tiptap/extension-text-style";

/** Phần tử inline có thể mang style (bài cũ: `<b style="font-size…">`, `<a style="color…">`…). */
const STYLED_INLINE = ["span", "b", "strong", "em", "i", "u", "s", "strike", "del", "a", "font"];
const STYLED_INLINE_SELECTOR = STYLED_INLINE.join(",");

/** Phần tử được đọc thành mark `textStyle`: span có thuộc tính bất kỳ, thẻ inline khác có style. */
const becomesTextStyle = (element: Element) =>
  element.tagName === "SPAN" ? element.attributes.length > 0 : element.hasAttribute("style");

const closestTextStyle = (element: Element | null) => {
  let current = element;
  while (current) {
    if (current.matches(STYLED_INLINE_SELECTOR) && becomesTextStyle(current)) return current;
    current = current.parentElement;
  }
  return null;
};

/**
 * Style của phần tử cha được chép xuống phần tử con cũng thành `textStyle` (như `mergeNestedSpanStyles` của
 * Tiptap, mở rộng cho b/strong/a… và span chỉ có class): mỗi đoạn chữ chỉ giữ một mark `textStyle`, nếu không
 * chữ bên trong mất màu/cỡ chữ của cha.
 */
const mergeNestedStyles = (element: HTMLElement) => {
  const parentStyle = element.getAttribute("style");
  if (!parentStyle) return;
  for (const child of Array.from(element.querySelectorAll<HTMLElement>(STYLED_INLINE_SELECTOR))) {
    if (!becomesTextStyle(child) || closestTextStyle(child.parentElement) !== element) continue;
    child.setAttribute("style", `${parentStyle};${child.getAttribute("style") ?? ""}`);
  }
};

/** Khai báo đã được mark khác đọc (đậm/nghiêng/gạch chân/gạch ngang). */
const MARK_ONLY_STYLE =
  /^(font-weight: (bold|bolder|[5-9]\d\d)|font-style: italic|text-decoration: (underline|line-through)[^;]*)$/;

/**
 * Span có cần mark `textStyle` không: span chỉ có `text-decoration: underline`… (đã thành `<u>`) mà vẫn đọc thành
 * `textStyle` sẽ để lại `<span>` rỗng, lưu lần sau lại khác lần trước.
 */
const needsTextStyle = (element: HTMLElement) => {
  if (Array.from(element.attributes).some((attribute) => attribute.name !== "style")) return true;
  return (element.getAttribute("style") ?? "")
    .split(";")
    .map((declaration) =>
      declaration
        .trim()
        .replace(/\s*:\s*/, ": ")
        .toLowerCase()
    )
    .some((declaration) => declaration && !MARK_ONLY_STYLE.test(declaration));
};

/**
 * `textStyle` đọc thêm: span chỉ có class/thuộc tính (Quill `ql-size-*`, `lang`…) và style trên b/strong/em/a…
 * (`consuming: false`: mark Bold/Link… vẫn được đọc từ cùng phần tử).
 */
export const NewsTextStyle = TextStyle.extend({
  parseHTML() {
    return [
      {
        tag: "span",
        consuming: false,
        getAttrs: (node) => {
          const element = node as HTMLElement;
          if (!needsTextStyle(element)) return false;
          mergeNestedStyles(element);
          return {};
        }
      },
      ...STYLED_INLINE.filter((tag) => tag !== "span").map((tag) => ({
        tag: `${tag}[style]`,
        consuming: false,
        priority: 60,
        getAttrs: (node: HTMLElement | string) => {
          mergeNestedStyles(node as HTMLElement);
          return {};
        }
      }))
    ];
  }
});

export const BOLD_WEIGHT = /^(bold(er)?|[5-9]\d{2,})$/;

/**
 * Đậm/nghiêng đọc từ thẻ và từ style của span; không đọc từ style của khối (tiêu đề mới có `font-weight: 700`
 * inline — nếu đọc, mở lại bài sẽ tự bọc `<strong>` quanh chữ trong tiêu đề).
 */
export const NewsBold = Bold.extend({
  parseHTML() {
    return [
      { tag: "strong" },
      {
        tag: "b",
        getAttrs: (node) => (node as HTMLElement).style.fontWeight !== "normal" && null
      },
      {
        tag: "span, a, font, u, s, em, i",
        consuming: false,
        getAttrs: (node) => (BOLD_WEIGHT.test((node as HTMLElement).style.fontWeight) ? {} : false)
      }
    ];
  }
});

export const NewsItalic = Italic.extend({
  parseHTML() {
    return [
      { tag: "em" },
      {
        tag: "i",
        getAttrs: (node) => (node as HTMLElement).style.fontStyle !== "normal" && null
      },
      {
        tag: "span, a, font, u, s, strong, b",
        consuming: false,
        getAttrs: (node) => ((node as HTMLElement).style.fontStyle === "italic" ? {} : false)
      }
    ];
  }
});
