/**
 * HTML vào/ra trình soạn Tiptap:
 * - chuẩn hóa HTML khi lưu để hiển thị đúng trên Website/App (CSS Quill 1 + Tailwind preflight);
 * - so sánh "chữ ký" HTML trước/sau khi qua trình soạn để cảnh báo bài cũ có thể mất định dạng;
 * - làm sạch HTML dán từ Word.
 */

const BLOCK_TAGS =
  "p|div|h[1-6]|ul|ol|li|table|thead|tbody|tfoot|tr|td|th|blockquote|hr|figure|pre|colgroup|col|caption|iframe";
const BETWEEN_BLOCKS = new RegExp(
  `(</?(?:${BLOCK_TAGS})\\b[^>]*>)(?=</?(?:${BLOCK_TAGS})\\b)`,
  "gi"
);

const parseFragment = (html: string) => {
  const template = document.createElement("template");
  template.innerHTML = html;
  return template;
};

const mergeStyle = (target: HTMLElement, source: HTMLElement) => {
  for (let index = 0; index < source.style.length; index++) {
    const property = source.style.item(index);
    target.style.setProperty(
      property,
      source.style.getPropertyValue(property),
      source.style.getPropertyPriority(property)
    );
  }
};

/**
 * `<li><p>…</p></li>` → `<li>…</li>`: CSS Quill của website vẽ dấu đầu dòng bằng `li:before` inline, nếu còn
 * `<p>` (khối) bên trong thì dấu và chữ nằm hai dòng khác nhau.
 */
const unwrapListParagraphs = (root: DocumentFragment) => {
  for (const item of Array.from(root.querySelectorAll("li"))) {
    const first = item.firstElementChild;
    if (!first || first.tagName !== "P" || first !== item.firstChild) continue;
    const rest = Array.from(item.children).slice(1);
    if (rest.some((child) => child.tagName !== "UL" && child.tagName !== "OL")) continue;
    const paragraph = first as HTMLElement;
    mergeStyle(item, paragraph);
    for (const name of ["class", "dir", "lang", "align"]) {
      const value = paragraph.getAttribute(name);
      if (value && !item.hasAttribute(name)) item.setAttribute(name, value);
    }
    paragraph.replaceWith(...Array.from(paragraph.childNodes));
    if (
      !item.firstChild ||
      item.firstChild.nodeName === "UL" ||
      item.firstChild.nodeName === "OL"
    ) {
      item.insertBefore(document.createElement("br"), item.firstChild);
    }
  }
};

/** Đoạn trống phải có `<br>` (trên website `<p></p>` cao 0, dòng trống biến mất). */
const fillEmptyBlocks = (root: DocumentFragment) => {
  for (const block of Array.from(root.querySelectorAll("p, h1, h2, h3, h4, h5, h6"))) {
    if (!block.firstChild) block.appendChild(document.createElement("br"));
  }
};

/** Bài cũ soạn bằng TinyMCE có xuống dòng giữa các thẻ khối (website `white-space: pre-wrap` hiển thị chúng). */
export const hasBlockNewlines = (html: string) =>
  new RegExp(`</(?:p|h[1-6]|div|ul|ol|table)>\\r?\\n<`, "i").test(html);

export interface SerializeOptions {
  /** Giữ kiểu xuống dòng giữa các thẻ khối của bài cũ (khoảng cách giữa đoạn trên website giữ nguyên). */
  blockNewlines?: boolean;
}

/** HTML của Tiptap → HTML lưu vào `News.Full`. */
export const toStoredHtml = (editorHtml: string, options: SerializeOptions = {}) => {
  const template = parseFragment(editorHtml);
  unwrapListParagraphs(template.content);
  fillEmptyBlocks(template.content);
  let html = template.innerHTML;
  if (html === "<p><br></p>") return "";
  if (options.blockNewlines) html = html.replace(BETWEEN_BLOCKS, "$1\n");
  return html;
};

const CONTAINER_CHILD = /^(P|DIV|H[1-6]|UL|OL|BLOCKQUOTE|TABLE)$/;

/**
 * Dòng trống của website là khối chỉ có `<br>` (`<p><br></p>`, cao 1 dòng). Mở nguyên như vậy thì Tiptap đọc `<br>`
 * thành hard break và ProseMirror thêm `br.ProseMirror-trailingBreak` → trình soạn hiện 2 dòng. Mở thành khối rỗng
 * (1 dòng như website); khi lưu `fillEmptyBlocks` điền lại `<br>` nên HTML lưu xuống không đổi.
 */
const emptyBreakOnlyBlocks = (root: DocumentFragment) => {
  for (const block of Array.from(root.querySelectorAll("p, h1, h2, h3, h4, h5, h6"))) {
    if (block.childNodes.length === 1 && block.firstChild?.nodeName === "BR") {
      block.removeChild(block.firstChild);
    }
  }
};

/** `<div>` bọc ngoài (dán từ Facebook…) không có node tương ứng: chép căn lề xuống các khối con chưa tự căn lề. */
const copyContainerAlign = (root: DocumentFragment) => {
  const containers = Array.from(root.querySelectorAll<HTMLElement>("div")).filter((div) =>
    Array.from(div.children).some((child) => CONTAINER_CHILD.test(child.tagName))
  );
  for (const container of containers) {
    const align = container.style.textAlign || container.getAttribute("align");
    if (!align) continue;
    for (const child of Array.from(container.children) as HTMLElement[]) {
      if (
        !CONTAINER_CHILD.test(child.tagName) ||
        child.style.textAlign ||
        child.hasAttribute("align")
      )
        continue;
      child.style.textAlign = align;
    }
  }
};

/**
 * Chuẩn bị HTML đã lưu trước khi mở bằng trình soạn để hiển thị giống website (HTML lưu lại không đổi): dòng trống
 * `<p><br></p>` cao 1 dòng, căn lề của `<div>` bọc ngoài được giữ.
 */
export const prepareLegacyHtml = (html: string) => {
  if (!/<div|<br/i.test(html)) return html;
  const template = parseFragment(html);
  emptyBreakOnlyBlocks(template.content);
  copyContainerAlign(template.content);
  return template.innerHTML;
};

/** Ảnh tạm (`blob:`) hoặc ảnh đang tải lên còn trong HTML: chưa được lưu. */
export const hasPendingImages = (html: string) =>
  /<img[^>]+src=["']blob:/i.test(html) || /data-ncc-upload=/i.test(html);

// ---------------------------------------------------------------------------------------------------------
// So sánh HTML trước/sau khi qua trình soạn
// ---------------------------------------------------------------------------------------------------------

const TAG_LABEL: Record<string, string> = {
  IMG: "ảnh",
  TABLE: "bảng",
  UL: "danh sách",
  OL: "danh sách số",
  LI: "mục danh sách",
  BLOCKQUOTE: "trích dẫn",
  HR: "đường kẻ",
  IFRAME: "nội dung nhúng",
  VIDEO: "video",
  H1: "tiêu đề H1",
  H2: "tiêu đề H2",
  H3: "tiêu đề H3",
  H4: "tiêu đề H4",
  H5: "tiêu đề H5",
  H6: "tiêu đề H6"
};
const PROPERTY_LABEL: Record<string, string> = {
  color: "màu chữ",
  "background-color": "màu nền",
  "font-size": "cỡ chữ",
  "font-family": "font chữ",
  "font-weight": "chữ đậm",
  "font-style": "chữ nghiêng",
  decoration: "gạch chân/gạch ngang",
  "vertical-align": "chỉ số trên/dưới",
  "text-align": "căn lề",
  "line-height": "giãn dòng",
  block: "loại khối (đoạn/tiêu đề)"
};
/** Thẻ khối: mỗi ký tự thuộc khối gần nhất (`<div>` hiển thị như `<p>`). */
const BLOCK_TAG = /^(P|DIV|H[1-6]|LI|TD|TH|BLOCKQUOTE|PRE|CENTER)$/;
/** Style không ảnh hưởng hiển thị hoặc do trình soạn tự thêm. */
const IGNORED_BLOCK_STYLE =
  /^(--|min-width|cursor|text-align|line-height|color|font-|text-decoration|background-color)/;
/** Thuộc tính có ý nghĩa hiển thị trên website (class `ql-*` của Quill, căn lề kiểu cũ…). */
const COMPARED_ATTRIBUTES = ["align", "valign", "width", "height", "bgcolor", "border"];

type TextStyleKey = Record<string, string>;

const isVisibleElement = (element: Element) =>
  !!(element.textContent ?? "").replace(/[\s\u00a0\u200b\ufeff]+/g, "") ||
  !!element.querySelector("img, iframe, video, hr, table, br");

const alignOf = (element: HTMLElement) => {
  const style = element.style.textAlign;
  if (style) return style === "start" ? "left" : style;
  const attribute = element.getAttribute("align");
  if (attribute) return attribute.toLowerCase();
  const quill = /(?:^|\s)ql-align-(\w+)/.exec(element.getAttribute("class") ?? "");
  return quill ? quill[1] : null;
};

/** Style thực tế của chữ bên trong phần tử (kế thừa từ phần tử cha, như trình duyệt). */
const applyElementStyle = (key: TextStyleKey, element: HTMLElement): TextStyleKey => {
  const next = { ...key };
  const tag = element.tagName.toUpperCase();
  const style = element.style;
  if (tag === "STRONG" || tag === "B") next["font-weight"] = "bold";
  if (tag === "EM" || tag === "I") next["font-style"] = "italic";
  if (tag === "U") next.decoration = `${next.decoration ?? ""}u`;
  if (tag === "S" || tag === "STRIKE" || tag === "DEL")
    next.decoration = `${next.decoration ?? ""}s`;
  if (tag === "SUB" || tag === "SUP") next["vertical-align"] = tag.toLowerCase();
  if (BLOCK_TAG.test(tag)) next.block = /^H[1-6]$/.test(tag) ? tag : "P";
  for (const property of ["color", "font-size", "font-family", "background-color", "line-height"]) {
    const value = style.getPropertyValue(property);
    if (value) next[property] = value.replace(/\s+/g, " ").toLowerCase();
  }
  if (style.fontWeight)
    next["font-weight"] = /^(bold(er)?|[6-9]00)$/.test(style.fontWeight) ? "bold" : "normal";
  if (style.fontStyle) next["font-style"] = style.fontStyle === "italic" ? "italic" : "normal";
  const decoration = style.textDecorationLine || style.textDecoration;
  if (decoration?.includes("underline")) next.decoration = `${next.decoration ?? ""}u`;
  if (decoration?.includes("line-through")) next.decoration = `${next.decoration ?? ""}s`;
  const align = alignOf(element);
  if (align) next["text-align"] = align;
  if (tag === "FONT") {
    const color = element.getAttribute("color");
    if (color) next.color = color.toLowerCase();
  }
  return next;
};

const normalizeKey = (key: TextStyleKey) => {
  const normalized: TextStyleKey = {};
  for (const property of Object.keys(key).sort()) normalized[property] = key[property];
  if (normalized.decoration)
    normalized.decoration = [...new Set(normalized.decoration)].sort().join("");
  if (normalized["font-weight"] === "normal") delete normalized["font-weight"];
  if (normalized["font-style"] === "normal") delete normalized["font-style"];
  return normalized;
};

export interface HtmlSignature {
  text: string;
  /** Style thực tế của từng ký tự (không tính khoảng trắng), dạng run-length. */
  runs: [TextStyleKey, number][];
  images: string[];
  links: string[];
  embeds: string[];
  cells: string[];
  tags: Set<string>;
  blockStyles: Set<string>;
  attributes: Set<string>;
}

const imageKey = (img: HTMLElement) => {
  const holder = (img.parentElement?.hasAttribute("data-ncc-figure") ? img.parentElement : img)!;
  const width = holder === img ? img.style.width || img.getAttribute("width") : holder.style.width;
  const float = holder.style.float;
  const margins = `${holder.style.marginLeft}/${holder.style.marginRight}`;
  return `${img.getAttribute("src") ?? ""} ${String(width ?? "").replace("px", "")} ${float || margins}`;
};

export const htmlSignature = (html: string): HtmlSignature => {
  const body = new DOMParser().parseFromString(`<body>${html}</body>`, "text/html").body;
  const signature: HtmlSignature = {
    text: (body.textContent ?? "").replace(/[\s\u00a0\u200b\ufeff]+/g, ""),
    runs: [],
    images: [],
    links: [],
    embeds: [],
    cells: [],
    tags: new Set(),
    blockStyles: new Set(),
    attributes: new Set()
  };
  const pushRun = (key: TextStyleKey, count: number) => {
    const serialized = JSON.stringify(key);
    const last = signature.runs[signature.runs.length - 1];
    if (last && JSON.stringify(last[0]) === serialized) last[1] += count;
    else signature.runs.push([key, count]);
  };
  const walk = (node: Node, key: TextStyleKey) => {
    if (node.nodeType === Node.TEXT_NODE) {
      const count = (node.textContent ?? "").replace(/[\s\u00a0\u200b\ufeff]+/g, "").length;
      if (count) pushRun(normalizeKey(key), count);
      return;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return;
    const element = node as HTMLElement;
    const tag = element.tagName.toUpperCase();
    if (tag === "IMG") signature.images.push(imageKey(element));
    if (tag === "IFRAME") signature.embeds.push(element.getAttribute("src") ?? "");
    if (tag === "A" && element.hasAttribute("href") && isVisibleElement(element)) {
      // Hai liên kết liền nhau cùng địa chỉ được trình soạn gộp làm một (không đổi hiển thị).
      const href = element.getAttribute("href") ?? "";
      if (signature.links[signature.links.length - 1] !== href) signature.links.push(href);
    }
    if (tag === "TD" || tag === "TH")
      signature.cells.push(
        `${element.getAttribute("colspan") ?? 1}x${element.getAttribute("rowspan") ?? 1}`
      );
    if (TAG_LABEL[tag] && isVisibleElement(element)) signature.tags.add(tag);
    if (
      !/^(SPAN|STRONG|B|EM|I|U|S|STRIKE|DEL|A|FONT|SUB|SUP|IMG|DIV)$/.test(tag) &&
      !tag.includes(":")
    ) {
      for (let index = 0; index < element.style.length; index++) {
        const property = element.style.item(index);
        if (IGNORED_BLOCK_STYLE.test(property)) continue;
        signature.blockStyles.add(
          `${tag} ${property}: ${element.style.getPropertyValue(property)}`
        );
      }
    }
    for (const name of COMPARED_ATTRIBUTES) {
      const value = element.getAttribute(name);
      if (value === null || (name === "align" && BLOCK_TAG.test(tag)) || tag === "IMG") continue;
      signature.attributes.add(`${tag} ${name}=${value}`);
    }
    const next = applyElementStyle(key, element);
    element.childNodes.forEach((child) => walk(child, next));
  };
  body.childNodes.forEach((child) => walk(child, {}));
  return signature;
};

const missing = (before: Set<string>, after: Set<string>) =>
  [...before].filter((item) => !after.has(item));

const sameList = (before: string[], after: string[]) =>
  before.length === after.length && before.every((item, index) => item === after[index]);

/** Thuộc tính style khác nhau giữa hai chuỗi run (cùng nội dung chữ). */
const differentRunProperties = (before: HtmlSignature["runs"], after: HtmlSignature["runs"]) => {
  const expand = (runs: HtmlSignature["runs"]) => {
    const keys: TextStyleKey[] = [];
    for (const [key, count] of runs) for (let index = 0; index < count; index++) keys.push(key);
    return keys;
  };
  const left = expand(before);
  const right = expand(after);
  const properties = new Set<string>();
  for (let index = 0; index < Math.min(left.length, right.length); index++) {
    if (left[index] === right[index]) continue;
    for (const property of new Set([...Object.keys(left[index]), ...Object.keys(right[index])])) {
      if (left[index][property] !== right[index][property]) properties.add(property);
    }
  }
  return [...properties];
};

/** Những phần hiển thị của HTML gốc thay đổi sau khi qua trình soạn (rỗng = giữ nguyên). */
export const compareHtml = (original: string, roundTrip: string): string[] => {
  const before = htmlSignature(original);
  const after = htmlSignature(roundTrip);
  const reasons: string[] = [];
  if (before.text !== after.text) reasons.push("nội dung chữ");
  else {
    for (const property of differentRunProperties(before.runs, after.runs)) {
      reasons.push(PROPERTY_LABEL[property] ?? property);
    }
  }
  if (!sameList(before.images, after.images)) reasons.push("ảnh");
  if (!sameList(before.links, after.links)) reasons.push("liên kết");
  if (!sameList(before.embeds, after.embeds)) reasons.push("nội dung nhúng");
  if (!sameList(before.cells, after.cells)) reasons.push("ô bảng");
  for (const tag of missing(before.tags, after.tags)) reasons.push(TAG_LABEL[tag]);
  const lostStyles = missing(before.blockStyles, after.blockStyles);
  if (lostStyles.length) {
    const properties = [...new Set(lostStyles.map((item) => item.split(":")[0].split(" ")[1]))];
    reasons.push(
      `định dạng khối ${properties.slice(0, 3).join(", ")}${properties.length > 3 ? "…" : ""}`
    );
  }
  const lostAttributes = missing(before.attributes, after.attributes);
  if (lostAttributes.length) {
    reasons.push(
      `thuộc tính ${lostAttributes.slice(0, 3).join(", ")}${lostAttributes.length > 3 ? "…" : ""}`
    );
  }
  return [...new Set(reasons)];
};

// ---------------------------------------------------------------------------------------------------------
// Dán từ Word / trang web khác
// ---------------------------------------------------------------------------------------------------------

const WORD_STYLE = /^(mso-|tab-stops|layout-grid|page-break|text-autospace|punctuation-wrap)/i;

export interface PasteCleanResult {
  html: string;
  /** Ảnh dán từ Word dạng `file:///` (không đọc được): đã bỏ, người dùng cần chèn lại. */
  droppedLocalImages: number;
}

/** Bỏ phần đánh dấu riêng của Word (mso-*, comment điều kiện, `<o:p>`, class Mso…) nhưng giữ định dạng chữ. */
export const cleanPastedHtml = (html: string): PasteCleanResult => {
  const stripped = html
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, "")
    .replace(/<!\[if[^\]]*\]>|<!\[endif\]>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<\/?(o|v|w|m|st1):[^>]*>/gi, "")
    .replace(/<(style|xml|meta|link|title)[^>]*>[\s\S]*?<\/\1>/gi, "")
    .replace(/<(meta|link)[^>]*>/gi, "");
  const template = parseFragment(stripped);
  let droppedLocalImages = 0;
  for (const element of Array.from(template.content.querySelectorAll<HTMLElement>("*"))) {
    if (element.tagName === "IMG" && /^file:/i.test(element.getAttribute("src") ?? "")) {
      element.remove();
      droppedLocalImages++;
      continue;
    }
    const className = element.getAttribute("class");
    if (className && /(^|\s)Mso/i.test(className)) element.removeAttribute("class");
    element.removeAttribute("lang");
    if (!element.hasAttribute("style")) continue;
    const kept: string[] = [];
    for (const declaration of element.getAttribute("style")!.split(";")) {
      const [property] = declaration.split(":");
      if (!property?.trim() || WORD_STYLE.test(property.trim())) continue;
      kept.push(declaration.trim());
    }
    if (kept.length) element.setAttribute("style", kept.join("; "));
    else element.removeAttribute("style");
  }
  return { html: template.innerHTML, droppedLocalImages };
};

/** Clipboard chỉ có ảnh (chụp màn hình, sao chép ảnh từ trình duyệt): tải ảnh lên thay vì dán HTML. */
export const isImageOnlyHtml = (html: string) => {
  if (!html.trim()) return true;
  const body = new DOMParser().parseFromString(html, "text/html").body;
  return !(body.textContent ?? "").trim() && body.querySelectorAll("img").length <= 1;
};

/** Ảnh dán dạng `data:` → File để tải lên (không lưu base64 vào bài). Không dùng `fetch` (CSP `connect-src`). */
export const dataUrlToFile = (dataUrl: string, index: number) => {
  const match = /^data:(image\/[a-z0-9.+-]+);base64,(.*)$/i.exec(dataUrl);
  if (!match) return null;
  const binary = atob(match[2]);
  const bytes = new Uint8Array(binary.length);
  for (let offset = 0; offset < binary.length; offset++) bytes[offset] = binary.charCodeAt(offset);
  const type = match[1].toLowerCase();
  const extension = (type.split("/")[1] ?? "png").replace("jpeg", "jpg").replace("svg+xml", "svg");
  return new File([bytes], `anh-dan-${Date.now()}-${index}.${extension}`, { type });
};
