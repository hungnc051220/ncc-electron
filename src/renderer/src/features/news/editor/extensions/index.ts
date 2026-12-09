import type { Extensions } from "@tiptap/core";
import Subscript from "@tiptap/extension-subscript";
import Superscript from "@tiptap/extension-superscript";
import { TableKit } from "@tiptap/extension-table";
import TextAlign from "@tiptap/extension-text-align";
import {
  BackgroundColor,
  Color,
  FontFamily,
  FontSize,
  LineHeight
} from "@tiptap/extension-text-style";
import { CharacterCount, Placeholder } from "@tiptap/extensions";
import StarterKit from "@tiptap/starter-kit";
import type { ImageUploadStore } from "../uploadStore";
import { BlockStyle } from "./blockStyle";
import { LegacyIframe, NewsParagraph } from "./legacy";
import { NewsBold, NewsItalic, NewsTextStyle } from "./marks";
import { NewsImage } from "./newsImage";
import { PreserveHtml } from "./preserveHtml";
import { SearchReplace } from "./searchReplace";

export interface NewsExtensionOptions {
  uploads: ImageUploadStore;
  placeholder?: string;
}

/** Bộ extension của trình soạn bài viết (chỉ extension MIT của Tiptap và extension tự viết). */
export const buildNewsExtensions = ({
  uploads,
  placeholder = "Nhập nội dung bài viết… Có thể kéo thả hoặc dán ảnh trực tiếp."
}: NewsExtensionOptions): Extensions => [
  StarterKit.configure({
    bold: false,
    italic: false,
    paragraph: false,
    code: false,
    codeBlock: false,
    // Không tự thêm đoạn trống cuối bài (chỉ mở bài cũ cũng làm đổi nội dung).
    trailingNode: false,
    heading: { levels: [1, 2, 3, 4, 5, 6] },
    dropcursor: { color: "#1677ff", width: 2 },
    link: {
      openOnClick: false,
      autolink: true,
      linkOnPaste: true,
      defaultProtocol: "https",
      protocols: ["http", "https", "mailto", "tel"],
      // Bài cũ không có target/rel thì giữ nguyên (mặc định của Tiptap tự thêm target="_blank").
      HTMLAttributes: { target: null, rel: null, class: null }
    }
  }),
  NewsParagraph,
  NewsBold,
  NewsItalic,
  NewsTextStyle,
  Color,
  BackgroundColor,
  FontFamily,
  FontSize,
  LineHeight,
  Subscript,
  Superscript,
  TextAlign.configure({
    types: ["heading", "paragraph"],
    alignments: ["left", "center", "right", "justify"]
  }),
  TableKit.configure({ table: { resizable: true, cellMinWidth: 40, lastColumnResizable: false } }),
  BlockStyle,
  PreserveHtml,
  SearchReplace,
  NewsImage.configure({ uploads }),
  LegacyIframe,
  CharacterCount,
  Placeholder.configure({ placeholder })
];
