import { Extension } from "@tiptap/core";

/**
 * Giữ nguyên định dạng của bài viết cũ khi mở rồi lưu lại bằng Tiptap.
 *
 * Bài trên website được soạn bằng nhiều trình soạn khác nhau (TinyMCE, Quill, dán từ Word/Facebook) nên có
 * nhiều thuộc tính/style mà các extension chuẩn không biết. Nếu không giữ lại, chỉ cần mở và lưu là mất định dạng.
 * - `htmlAttrs`: các thuộc tính HTML mà sanitizer phía máy chủ vẫn giữ (class, align, width, valign, data-*…).
 * - `extraStyle`: các khai báo style không có extension nào quản lý (viền bảng, khoảng cách, chữ in đậm cũ…).
 */

/** Thuộc tính HTML được sanitizer `news-html.ts` cho phép (ngoài `style` và thuộc tính riêng của từng node). */
const PRESERVED_ATTRIBUTES = new Set([
  "class",
  "title",
  "align",
  "dir",
  "lang",
  "width",
  "height",
  "valign",
  "bgcolor",
  "border",
  "cellpadding",
  "cellspacing",
  "summary",
  "scope"
]);

const isPreservedAttribute = (name: string) =>
  PRESERVED_ATTRIBUTES.has(name) || /^data-[a-z0-9-]+$/.test(name);

/** Thuộc tính đã có extension riêng đọc/ghi: không chép lại vào `htmlAttrs`. */
const MANAGED_ATTRIBUTES: Record<string, string[]> = {
  tableCell: ["colspan", "rowspan", "colwidth", "align"],
  tableHeader: ["colspan", "rowspan", "colwidth", "align"],
  link: ["href", "target", "rel", "class", "title"],
  orderedList: ["start", "type"]
};

/** Khai báo style đã có extension quản lý: không chép lại vào `extraStyle`. */
const BLOCK_MANAGED_STYLE = ["text-align", "margin-left", "line-height"];
const TEXT_MANAGED_STYLE = ["color", "background-color", "font-family", "font-size", "line-height"];

/**
 * Style của chữ do mark quản lý: đậm/nghiêng/gạch chân/gạch ngang chỉ coi là "đã quản lý" khi đúng là bật
 * (`font-weight: normal`, `text-decoration: none`… vẫn được giữ nguyên trong `extraStyle`).
 */
const textManagedStyle = (element: HTMLElement) => {
  const managed = [...TEXT_MANAGED_STYLE];
  if (/^(bold(er)?|[5-9]\d{2,})$/.test(element.style.fontWeight)) managed.push("font-weight");
  if (element.style.fontStyle === "italic") managed.push("font-style");
  // Chỉ dạng viết tắt `text-decoration: underline` được mark Underline/Strike đọc; `text-decoration-line` giữ nguyên.
  if (
    /(^|;)\s*text-decoration\s*:[^;]*(underline|line-through)/i.test(
      element.getAttribute("style") ?? ""
    )
  )
    managed.push("text-decoration");
  return managed;
};

/** Style mặc định cho phần tử mới tạo (website không có CSS cho tiêu đề, trích dẫn, viền bảng). */
export const HEADING_PRESET: Record<number, string> = {
  1: "font-size: 2em; font-weight: 700",
  2: "font-size: 1.5em; font-weight: 700",
  3: "font-size: 1.25em; font-weight: 700",
  4: "font-size: 1.125em; font-weight: 700",
  5: "font-size: 1em; font-weight: 700",
  6: "font-size: 0.875em; font-weight: 700"
};
export const BLOCKQUOTE_PRESET =
  "border-left: 4px solid #d0d5dd; margin: 8px 0; padding: 4px 0 4px 16px";
export const TABLE_PRESET = "border-collapse: collapse; width: 100%";
export const CELL_PRESET = "border: 1px solid #b8bec8; padding: 6px 8px; vertical-align: top";

/** Danh sách khai báo `thuộc-tính: giá-trị` (chuẩn hóa qua CSSOM) của một chuỗi style. */
export const styleDeclarations = (style: string) => {
  const probe = document.createElement("span");
  probe.setAttribute("style", style);
  const result: [string, string][] = [];
  for (let index = 0; index < probe.style.length; index++) {
    const property = probe.style.item(index);
    const priority = probe.style.getPropertyPriority(property);
    result.push([
      property,
      `${probe.style.getPropertyValue(property)}${priority ? ` !${priority}` : ""}`
    ]);
  }
  return result;
};

const hasPreset = (element: HTMLElement, preset: string) =>
  styleDeclarations(preset).every(
    ([property, value]) => element.style.getPropertyValue(property) === value
  );

const headingHasPreset = (element: HTMLElement) =>
  hasPreset(element, HEADING_PRESET[Number(element.tagName.slice(1))] ?? HEADING_PRESET[2]);

/** Các khai báo style của phần tử, bỏ những thuộc tính đã quản lý. */
export const leftoverStyle = (element: HTMLElement, managed: string[]) => {
  const declarations: string[] = [];
  for (let index = 0; index < element.style.length; index++) {
    const property = element.style.item(index);
    if (managed.includes(property) || managed.some((item) => property.startsWith(`${item}-`)))
      continue;
    const priority = element.style.getPropertyPriority(property);
    declarations.push(
      `${property}: ${element.style.getPropertyValue(property)}${priority ? ` !${priority}` : ""}`
    );
  }
  return declarations.join("; ");
};

export const collectAttributes = (element: HTMLElement, managed: string[] = []) => {
  const attributes: Record<string, string> = {};
  for (const attribute of Array.from(element.attributes)) {
    const name = attribute.name.toLowerCase();
    if (name === "style" || managed.includes(name) || !isPreservedAttribute(name)) continue;
    attributes[name] = attribute.value;
  }
  return Object.keys(attributes).length ? attributes : null;
};

const htmlAttrsAttribute = (type: string) => ({
  htmlAttrs: {
    default: null,
    rendered: true,
    keepOnSplit: true,
    parseHTML: (element: HTMLElement) => collectAttributes(element, MANAGED_ATTRIBUTES[type]),
    renderHTML: (attributes: Record<string, unknown>) =>
      (attributes.htmlAttrs as Record<string, string> | null) ?? {}
  }
});

/**
 * `extraStyle` của node có style mặc định: node tạo mới nhận `preset` làm giá trị mặc định; node đọc từ HTML cũ
 * nhận đúng phần style còn lại (chuỗi rỗng = không có style), nên bảng/trích dẫn cũ không bị thêm viền.
 */
const presetStyleAttribute = (preset: string, managed: string[]) => ({
  extraStyle: {
    default: preset,
    parseHTML: (element: HTMLElement) => leftoverStyle(element, managed),
    renderHTML: (attributes: Record<string, unknown>) =>
      attributes.extraStyle ? { style: String(attributes.extraStyle) } : {}
  }
});

const plainStyleAttribute = (managed: string[]) => ({
  extraStyle: {
    default: null,
    parseHTML: (element: HTMLElement) => leftoverStyle(element, managed) || null,
    renderHTML: (attributes: Record<string, unknown>) =>
      attributes.extraStyle ? { style: String(attributes.extraStyle) } : {}
  }
});

const ATTRIBUTE_TYPES = [
  "paragraph",
  "heading",
  "blockquote",
  "bulletList",
  "orderedList",
  "listItem",
  "table",
  "tableRow",
  "tableCell",
  "tableHeader",
  "horizontalRule",
  "textStyle",
  "bold",
  "italic",
  "underline",
  "strike",
  "link",
  "subscript",
  "superscript"
];

export const PreserveHtml = Extension.create({
  name: "preserveHtml",

  addGlobalAttributes() {
    return [
      ...ATTRIBUTE_TYPES.map((type) => ({ types: [type], attributes: htmlAttrsAttribute(type) })),
      { types: ["paragraph"], attributes: plainStyleAttribute(BLOCK_MANAGED_STYLE) },
      {
        types: ["heading"],
        attributes: {
          extraStyle: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              leftoverStyle(
                element,
                headingHasPreset(element)
                  ? [...BLOCK_MANAGED_STYLE, "font-size", "font-weight"]
                  : BLOCK_MANAGED_STYLE
              ) || null,
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes.extraStyle ? { style: String(attributes.extraStyle) } : {}
          },
          // Tiêu đề mới có cỡ chữ/đậm inline; tiêu đề cũ giữ nguyên (website không có CSS cho h1–h6).
          preset: {
            default: true,
            parseHTML: headingHasPreset,
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes.preset
                ? { style: HEADING_PRESET[Number(attributes.level)] ?? HEADING_PRESET[2] }
                : {}
          }
        }
      },
      {
        types: ["blockquote"],
        attributes: presetStyleAttribute(BLOCKQUOTE_PRESET, [])
      },
      { types: ["table"], attributes: presetStyleAttribute(TABLE_PRESET, []) },
      {
        types: ["tableCell", "tableHeader"],
        attributes: presetStyleAttribute(CELL_PRESET, ["text-align"])
      },
      {
        types: ["bulletList", "orderedList", "listItem", "tableRow", "horizontalRule"],
        attributes: plainStyleAttribute([])
      },
      {
        types: ["textStyle"],
        attributes: {
          extraStyle: {
            default: null,
            parseHTML: (element: HTMLElement) =>
              leftoverStyle(element, textManagedStyle(element)) || null,
            renderHTML: (attributes: Record<string, unknown>) =>
              attributes.extraStyle ? { style: String(attributes.extraStyle) } : {}
          }
        }
      }
    ];
  }
});
