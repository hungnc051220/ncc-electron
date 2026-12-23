/**
 * HTML nội dung trong trang Xem trước (bài viết của mọi tab và tab Giá vé), giống hệt website: mọi trang nội dung của
 * website hiển thị qua `toContentHtml` + lớp `.news-content` (`NEWS_CONTENT_CSS`).
 *
 * Giữ nguyên style inline, chỉ chỉnh màu chữ cho dễ đọc trên nền tối của website (#10141b) theo nền thật phía sau
 * (duyệt cây thẻ: `background-color`, `background`, `bgcolor`, `<mark>`): chữ quá tối hiện trắng; chữ trên nền sáng
 * không đọc được thì tô chữ tối; nền/màu không tính được thì không đụng. Chi tiết: chú thích ở `lib/content-html.ts`.
 *
 * GIỮ ĐỒNG BỘ với `lib/content-html.ts` của repo ncc-cinema-website — hai nơi phải ra cùng một HTML (test dùng chung
 * đầu vào và kết quả: `contentHtml.test.ts` ↔ `lib/content-html.test.ts`).
 */
/** Comment HTML (kể cả `<!--[if gte mso]>…` của Word) giữ nguyên, không coi thẻ bên trong là thẻ thật. */
const TAG = /<!--[\s\S]*?-->|<(\/?)([a-zA-Z][\w-]*)(\s[^>]*)?>/g;
const STYLE_ATTRIBUTE = /\sstyle\s*=\s*("([^"]*)"|'([^']*)')/i;
const BGCOLOR_ATTRIBUTE = /\sbgcolor\s*=\s*("([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "source",
  "track",
  "wbr"
]);

type Rgb = [number, number, number];
/** Màu tính được, hoặc `"unknown"` (ảnh nền, gradient, biến CSS, tên màu lạ). */
type Shade = Rgb | "unknown";

/** Nền và chữ của các trang nội dung website (Tailwind: nền #10141b, chữ trắng). */
const PAGE_BACKGROUND: Rgb = [16, 20, 27];
const PAGE_TEXT: Rgb = [255, 255, 255];
const DARK_TEXT = "rgb(16, 20, 27)";
const LIGHT_TEXT = "rgb(255, 255, 255)";
/** `<mark>` không có style: trình duyệt tô nền vàng, chữ đen. */
const MARK_BACKGROUND: Rgb = [255, 255, 0];
const MARK_TEXT: Rgb = [0, 0, 0];
/** Tỷ lệ tương phản tối thiểu để còn đọc được (WCAG; 1 = không phân biệt, 21 = đen/trắng). */
const MIN_CONTRAST = 2;

const HEX_COLOR = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/;
const RGB_COLOR =
  /^rgba?\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*(?:[,/]\s*(\d*\.?\d+%?)\s*)?\)$/;
/** Từ khóa = "theo thẻ cha": không phải màu riêng. */
const INHERITED_COLOR = new Set([
  "inherit",
  "currentcolor",
  "unset",
  "initial",
  "revert",
  "revert-layer"
]);

const NAMED_RGB: Record<string, Rgb> = {
  black: [0, 0, 0],
  windowtext: [0, 0, 0],
  white: [255, 255, 255],
  red: [255, 0, 0],
  yellow: [255, 255, 0],
  orange: [255, 165, 0],
  green: [0, 128, 0],
  lime: [0, 255, 0],
  blue: [0, 0, 255],
  navy: [0, 0, 128],
  maroon: [128, 0, 0],
  purple: [128, 0, 128],
  gray: [128, 128, 128],
  grey: [128, 128, 128],
  silver: [192, 192, 192]
};

interface Color {
  rgb: Rgb;
  alpha: number;
}

const normalize = (value: string) =>
  value
    .replace(/!important\s*$/i, "")
    .trim()
    .toLowerCase();

const parseAlpha = (value: string | undefined) => {
  if (!value) return 1;
  const alpha = value.endsWith("%") ? parseFloat(value) / 100 : parseFloat(value);
  return Math.min(1, Math.max(0, alpha));
};

/** Màu CSS → RGB + độ đục; `null` nếu không tính được. */
const parseColor = (raw: string): Color | null => {
  const value = normalize(raw);
  if (value === "transparent") return { rgb: [0, 0, 0], alpha: 0 };
  if (Object.prototype.hasOwnProperty.call(NAMED_RGB, value))
    return { rgb: NAMED_RGB[value], alpha: 1 };
  const hex = HEX_COLOR.exec(value)?.[1];
  if (hex) {
    const full = hex.length <= 4 ? hex.replace(/./g, (digit) => digit + digit) : hex;
    const rgb = [0, 2, 4].map((at) => parseInt(full.slice(at, at + 2), 16)) as Rgb;
    const alpha = full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1;
    return { rgb, alpha };
  }
  const match = RGB_COLOR.exec(value);
  if (!match) return null;
  const rgb = [match[1], match[2], match[3]].map((part) => Math.min(255, Number(part))) as Rgb;
  return { rgb, alpha: parseAlpha(match[4]) };
};

/** Màu bán trong suốt phủ lên nền phía sau (nền không tính được thì kết quả cũng không tính được, trừ màu đặc). */
const over = (color: Color, behind: Shade): Shade => {
  if (color.alpha >= 1) return color.rgb;
  if (behind === "unknown") return "unknown";
  return color.rgb.map((channel, index) =>
    Math.round(channel * color.alpha + behind[index] * (1 - color.alpha))
  ) as Rgb;
};

const luminance = (rgb: Rgb) => {
  const [r, g, b] = rgb.map((channel) => {
    const value = channel / 255;
    return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};

const contrast = (first: Rgb, second: Rgb) => {
  const [light, dark] = [luminance(first), luminance(second)].sort((a, b) => b - a);
  return (light + 0.05) / (dark + 0.05);
};

const readable = (text: Shade, behind: Shade) =>
  text !== "unknown" && behind !== "unknown" && contrast(text, behind) >= MIN_CONTRAST;

/** Tách theo `separator` ở mức ngoài cùng (không cắt trong ngoặc hay trong nháy: `url("data:…;base64,…")`). */
const splitTopLevel = (value: string, separator: RegExp): string[] => {
  const parts: string[] = [];
  let depth = 0;
  let quote = "";
  let current = "";
  for (const char of value) {
    if (quote) {
      if (char === quote) quote = "";
    } else if (char === '"' || char === "'") quote = char;
    else if (char === "(") depth++;
    else if (char === ")") depth = Math.max(0, depth - 1);
    else if (depth === 0 && separator.test(char)) {
      parts.push(current);
      current = "";
      continue;
    }
    current += char;
  }
  parts.push(current);
  return parts;
};

/**
 * Thuộc tính `style` ghi trong nháy kép mã hóa dấu nháy thành `&quot;` (`font-family: &quot;Times New Roman&quot;`):
 * giải mã trước khi tách khai báo để không cắt tại dấu `;` của entity; `rewriteStyle` mã hóa lại.
 */
const decodeQuotes = (value: string) =>
  value.replace(/&(?:quot|#0*34|#x0*22);/gi, '"').replace(/&(?:apos|#0*39|#x0*27);/gi, "'");

const propertyOf = (declaration: string) =>
  declaration.slice(0, declaration.indexOf(":")).trim().toLowerCase();

const valueOf = (declaration: string) => declaration.slice(declaration.indexOf(":") + 1);

/** Nền ghi bằng `background` viết gộp: màu trong đó, `null` = không nền, `"unknown"` = ảnh/gradient/không tính được. */
const shorthandBackground = (value: string): Color | null | "unknown" => {
  const normalized = normalize(value);
  if (/url\(|gradient\(|image-set\(|var\(/.test(normalized)) return "unknown";
  const tokens = splitTopLevel(normalized, /[\s,/]/).filter(Boolean);
  const colors = tokens.map(parseColor).filter((color): color is Color => !!color);
  if (colors.length) return colors[colors.length - 1];
  const keywordsOnly = tokens.every((token) =>
    /^(none|initial|unset|inherit|revert|repeat|no-repeat|repeat-x|repeat-y|scroll|fixed|local|center|top|bottom|left|right|auto|cover|contain|border-box|padding-box|content-box|\d+(\.\d+)?(px|%|em|rem)?)$/.test(
      token
    )
  );
  return keywordsOnly ? null : "unknown";
};

interface Context {
  name: string;
  background: Shade;
  text: Shade;
}

interface OwnStyle {
  /** Nền riêng của thẻ: `undefined` = không có. */
  background: Color | "unknown" | null | undefined;
  /** Màu chữ riêng: `undefined` = không có hoặc kế thừa. */
  text: Color | "unknown" | undefined;
}

const ownStyleOf = (name: string, attributes: string, declarations: string[]): OwnStyle => {
  const own: OwnStyle = { background: undefined, text: undefined };
  if (name === "mark") {
    own.background = { rgb: MARK_BACKGROUND, alpha: 1 };
    own.text = { rgb: MARK_TEXT, alpha: 1 };
  }
  const bgcolor = BGCOLOR_ATTRIBUTE.exec(attributes);
  if (bgcolor) {
    own.background = parseColor(bgcolor[2] ?? bgcolor[3] ?? bgcolor[4] ?? "") ?? "unknown";
  }
  for (const declaration of declarations) {
    const property = propertyOf(declaration);
    const value = valueOf(declaration);
    if (property === "background-color") {
      own.background = parseColor(value) ?? "unknown";
    } else if (property === "background") {
      own.background = shorthandBackground(value);
    } else if (property === "background-image" && normalize(value) !== "none") {
      own.background = "unknown";
    } else if (property === "color") {
      own.text = INHERITED_COLOR.has(normalize(value))
        ? undefined
        : (parseColor(value) ?? "unknown");
    }
  }
  return own;
};

interface Decision {
  context: Context;
  /** Khai báo style mới; `null` = giữ nguyên thẻ. */
  declarations: string[] | null;
}

const decide = (
  name: string,
  attributes: string,
  declarations: string[],
  parent: Context
): Decision => {
  const own = ownStyleOf(name, attributes, declarations);
  const behind: Shade =
    own.background === undefined || own.background === null
      ? parent.background
      : own.background === "unknown"
        ? "unknown"
        : over(own.background, parent.background);
  const ownText: Shade | undefined =
    own.text === undefined
      ? undefined
      : own.text === "unknown"
        ? "unknown"
        : over(own.text, behind);
  const text = ownText ?? parent.text;
  const keep = {
    context: { name, background: behind, text },
    declarations: null
  };
  if (behind === "unknown" || text === "unknown" || readable(text, behind)) {
    return keep;
  }
  const withoutOwn =
    ownText === undefined
      ? declarations
      : declarations.filter((item) => propertyOf(item) !== "color");
  if (ownText !== undefined && readable(parent.text, behind)) {
    return {
      context: { name, background: behind, text: parent.text },
      declarations: withoutOwn
    };
  }
  const lightBehind = contrast(PAGE_TEXT, behind) < MIN_CONTRAST;
  const fixed: Rgb = lightBehind ? PAGE_BACKGROUND : PAGE_TEXT;
  return {
    context: { name, background: behind, text: fixed },
    declarations: [...withoutOwn, `color: ${lightBehind ? DARK_TEXT : LIGHT_TEXT}`]
  };
};

const rewriteStyle = (name: string, attributes: string, declarations: string[]) => {
  const style = declarations.join("; ").replace(/"/g, "&quot;");
  const styleAttribute = style ? ` style="${style}"` : "";
  const replaced = STYLE_ATTRIBUTE.test(attributes)
    ? attributes.replace(STYLE_ATTRIBUTE, () => styleAttribute)
    : `${styleAttribute}${attributes}`;
  return `<${name}${replaced}>`;
};

/** Thẻ khối mở ra thì trình duyệt tự đóng `<p>` đang mở (HTML không cho khối nằm trong `<p>`). */
const CLOSES_PARAGRAPH = new Set([
  "address",
  "article",
  "aside",
  "blockquote",
  "details",
  "div",
  "dl",
  "fieldset",
  "figcaption",
  "figure",
  "footer",
  "form",
  "h1",
  "h2",
  "h3",
  "h4",
  "h5",
  "h6",
  "header",
  "hr",
  "main",
  "menu",
  "nav",
  "ol",
  "p",
  "pre",
  "section",
  "table",
  "ul"
]);

/**
 * Thẻ tự đóng thẻ cùng nhóm đang mở khi chưa có thẻ đóng (`<li>a<li>b`, `<td>1<td>2`): mở thẻ khóa thì đóng thẻ gần
 * nhất trong nhóm, trừ khi đã có thẻ chặn (danh sách/bảng lồng) mở sau nó.
 */
const IMPLIED_END: Record<string, { closes: string[]; boundary: string[] }> = {
  li: { closes: ["li"], boundary: ["ul", "ol", "menu"] },
  dt: { closes: ["dt", "dd"], boundary: ["dl"] },
  dd: { closes: ["dt", "dd"], boundary: ["dl"] },
  td: { closes: ["td", "th"], boundary: ["table", "tr"] },
  th: { closes: ["td", "th"], boundary: ["table", "tr"] },
  tr: {
    closes: ["tr", "td", "th"],
    boundary: ["table", "thead", "tbody", "tfoot"]
  },
  thead: {
    closes: ["thead", "tbody", "tfoot", "tr", "td", "th"],
    boundary: ["table"]
  },
  tbody: {
    closes: ["thead", "tbody", "tfoot", "tr", "td", "th"],
    boundary: ["table"]
  },
  tfoot: {
    closes: ["thead", "tbody", "tfoot", "tr", "td", "th"],
    boundary: ["table"]
  }
};

/** Không đóng `<p>` nằm ngoài các thẻ này (p của ô bảng khác, của mục danh sách khác…). */
const PARAGRAPH_SCOPE = new Set(["table", "td", "th", "li", "dd", "dt", "button", "caption"]);

/** Cắt ngăn xếp về vị trí của thẻ mà trình duyệt tự đóng trước khi mở thẻ `name`. */
const closeImplied = (stack: Context[], name: string) => {
  const names = stack.map((context) => context.name);
  if (CLOSES_PARAGRAPH.has(name)) {
    const at = names.lastIndexOf("p");
    if (at > 0 && !names.slice(at + 1).some((item) => PARAGRAPH_SCOPE.has(item))) stack.length = at;
  }
  const rule = IMPLIED_END[name];
  if (!rule) return;
  const current = stack.map((context) => context.name);
  const boundary = Math.max(...rule.boundary.map((item) => current.lastIndexOf(item)));
  const open = current
    .map((item, index) => (rule.closes.includes(item) && index > boundary ? index : -1))
    .filter((index) => index > 0);
  if (open.length) stack.length = Math.min(...open);
};

/** Chỉnh màu chữ cho dễ đọc trên nền tối theo nền thật phía sau; thẻ không cần đổi giữ nguyên từng ký tự. */
export const toContentHtml = (html: string | null | undefined): string => {
  const stack: Context[] = [{ name: "", background: PAGE_BACKGROUND, text: PAGE_TEXT }];
  return (html ?? "").replace(
    TAG,
    (tag, closing: string, rawName?: string, rawAttributes?: string) => {
      if (!rawName) return tag;
      const name = rawName.toLowerCase();
      if (closing) {
        const at = stack.map((context) => context.name).lastIndexOf(name);
        if (at > 0) stack.length = at;
        return tag;
      }
      closeImplied(stack, name);
      const attributes = rawAttributes ?? "";
      const style = STYLE_ATTRIBUTE.exec(attributes);
      const declarations = style
        ? splitTopLevel(decodeQuotes(style[2] ?? style[3] ?? ""), /;/)
            .map((item) => item.trim())
            .filter((item) => item.includes(":"))
        : [];
      const decision = decide(name, attributes, declarations, stack[stack.length - 1]);
      const selfClosing = VOID_TAGS.has(name) || /\/\s*$/.test(attributes);
      if (!selfClosing) stack.push(decision.context);
      return decision.declarations ? rewriteStyle(rawName, attributes, decision.declarations) : tag;
    }
  );
};
