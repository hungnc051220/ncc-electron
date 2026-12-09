import { Editor } from "@tiptap/core";
import StarterKit from "@tiptap/starter-kit";
import { afterEach, describe, expect, it } from "vitest";
import { prepareLegacyHtml, toStoredHtml } from "./html";

let editor: Editor | undefined;
afterEach(() => editor?.destroy());

/** Mở HTML đã lưu trong Tiptap (như trình soạn) rồi xuất lại HTML để lưu. */
const roundTrip = (html: string) => {
  editor = new Editor({ extensions: [StarterKit], content: prepareLegacyHtml(html) });
  return toStoredHtml(editor.getHTML());
};

describe("prepareLegacyHtml", () => {
  it("opens a website blank line (<p><br></p>) as an empty block, so the editor shows one line like the website", () => {
    const inputHtml = "<p>Một</p><p><br></p><h3><br></h3><p>Hai<br></p>";

    const actual = prepareLegacyHtml(inputHtml);

    expect(actual).toBe("<p>Một</p><p></p><h3></h3><p>Hai<br></p>");
  });

  it("keeps the stored HTML unchanged after opening and saving in the editor", () => {
    const inputHtml = "<p>Một</p><p><br></p><p>Hai</p>";

    const actual = roundTrip(inputHtml);

    expect(actual).toBe(inputHtml);
  });

  it("does not turn a blank line into a hard break (two lines in the editor)", () => {
    editor = new Editor({ extensions: [StarterKit], content: prepareLegacyHtml("<p><br></p>") });

    const actual = editor.getJSON().content?.[0];

    expect(actual).toEqual({ type: "paragraph" });
  });

  it("copies the alignment of a wrapping <div> down to its blocks", () => {
    const inputHtml = '<div style="text-align: center"><p>Giữa</p></div>';

    const actual = prepareLegacyHtml(inputHtml);

    expect(actual).toBe(
      '<div style="text-align: center"><p style="text-align: center;">Giữa</p></div>'
    );
  });

  it("returns HTML without <div> or <br> untouched", () => {
    const inputHtml = "<p>Không đổi &amp; giữ nguyên</p>";

    expect(prepareLegacyHtml(inputHtml)).toBe(inputHtml);
  });
});
