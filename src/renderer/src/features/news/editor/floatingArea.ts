import type { Editor } from "@tiptap/react";

/** Khoảng cách giữa menu nổi và ảnh/đoạn chữ được chọn (px). */
export const MENU_GAP = 8;

/** Đánh dấu khối thanh công cụ dính ở đầu trình soạn (thanh chính, thanh bảng, tìm kiếm). */
export const NEWS_TOOLBAR_ATTR = "data-news-toolbar";

interface AreaRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

const viewportRect = (): DOMRect => new DOMRect(0, 0, window.innerWidth, window.innerHeight);

/**
 * Phần nhìn thấy được của vùng soạn để đặt menu nổi: khung cuộn trừ thanh công cụ dính phía trên.
 * floating-ui không biết thanh công cụ `sticky` che mất đầu khung cuộn, nên nếu không trừ đi,
 * menu "đủ chỗ" phía trên ảnh đầu bài nhưng thực tế nằm dưới thanh công cụ và bị che.
 */
export const visibleEditorArea = (
  editorRoot: Element | null,
  scrollTarget: HTMLElement | null
): AreaRect => {
  const area = scrollTarget?.getBoundingClientRect() ?? viewportRect();
  const toolbar = editorRoot?.querySelector(`[${NEWS_TOOLBAR_ATTR}]`);
  const toolbarBottom = toolbar?.getBoundingClientRect().bottom ?? area.top;
  const top = Math.min(Math.max(area.top, toolbarBottom), area.bottom);
  return { x: area.left, y: top, width: area.width, height: area.bottom - top };
};

/**
 * Tùy chọn floating-ui cho menu nổi của trình soạn.
 * - flip: lật xuống dưới khi phía trên không đủ chỗ (đã trừ thanh công cụ); chừa thêm MENU_GAP
 *   vì Tiptap áp dụng offset sau flip.
 * - shift theo cả trục dọc: ảnh cao hơn vùng nhìn thấy thì menu ghim ngay dưới thanh công cụ.
 * - hide: ảnh/chữ được chọn cuộn khuất hẳn thì ẩn menu, không để menu trôi lơ lửng.
 */
export const floatingMenuOptions = (editor: Editor, scrollTarget: HTMLElement | null) => {
  const boundary = () => visibleEditorArea(editor.view.dom.closest(".news-editor"), scrollTarget);
  return {
    placement: "top" as const,
    offset: MENU_GAP,
    flip: () => ({ boundary: boundary(), padding: MENU_GAP * 2 }),
    shift: () => ({ boundary: boundary(), padding: MENU_GAP * 2, crossAxis: true }),
    hide: () => ({ boundary: boundary() }),
    scrollTarget: scrollTarget ?? window
  };
};
