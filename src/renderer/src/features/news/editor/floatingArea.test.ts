import { afterEach, describe, expect, it, vi } from "vitest";
import { visibleEditorArea } from "./floatingArea";

const withRect = (element: HTMLElement, top: number, bottom: number, left = 0, width = 800) => {
  vi.spyOn(element, "getBoundingClientRect").mockReturnValue(
    new DOMRect(left, top, width, bottom - top)
  );
  return element;
};

const buildEditor = (toolbarTop: number, toolbarBottom: number) => {
  const root = document.createElement("div");
  root.className = "news-editor";
  const toolbar = document.createElement("div");
  toolbar.setAttribute("data-news-toolbar", "");
  root.appendChild(toolbar);
  withRect(toolbar, toolbarTop, toolbarBottom);
  return root;
};

describe("visibleEditorArea", () => {
  afterEach(() => vi.restoreAllMocks());

  it("trừ thanh công cụ dính khỏi đầu khung cuộn (ảnh đầu bài không bị che)", () => {
    const inputScroll = withRect(document.createElement("div"), 100, 700, 20);
    const inputEditor = buildEditor(100, 190);

    const actual = visibleEditorArea(inputEditor, inputScroll);

    expect(actual).toEqual({ x: 20, y: 190, width: 800, height: 510 });
  });

  it("thanh công cụ chưa dính (còn nằm dưới đầu khung) thì lấy cạnh dưới thanh công cụ", () => {
    const inputScroll = withRect(document.createElement("div"), 100, 700);
    const inputEditor = buildEditor(300, 380);

    expect(visibleEditorArea(inputEditor, inputScroll).y).toBe(380);
  });

  it("thanh công cụ đã cuộn khuất phía trên thì dùng đầu khung cuộn", () => {
    const inputScroll = withRect(document.createElement("div"), 100, 700);
    const inputEditor = buildEditor(-200, -120);

    expect(visibleEditorArea(inputEditor, inputScroll)).toMatchObject({ y: 100, height: 600 });
  });

  it("không có khung cuộn thì dùng cửa sổ; không bao giờ trả chiều cao âm", () => {
    const inputEditor = buildEditor(0, window.innerHeight + 50);

    const actual = visibleEditorArea(inputEditor, null);

    expect(actual).toEqual({
      x: 0,
      y: window.innerHeight,
      width: window.innerWidth,
      height: 0
    });
  });

  it("không có thanh công cụ thì là toàn bộ khung cuộn", () => {
    const inputScroll = withRect(document.createElement("div"), 50, 450);

    expect(visibleEditorArea(null, inputScroll)).toEqual({ x: 0, y: 50, width: 800, height: 400 });
  });
});
