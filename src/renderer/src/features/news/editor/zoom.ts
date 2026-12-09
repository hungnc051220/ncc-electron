/**
 * Vùng soạn được dựng đúng khổ nội dung của website (1440px + lề trong 28px mỗi bên) rồi thu nhỏ bằng CSS `zoom`
 * cho vừa khung, giống Xem trước. Tọa độ chuột và `getBoundingClientRect` là kích thước đã thu nhỏ, còn
 * `clientWidth`/`offsetWidth` và kích thước lưu vào bài là kích thước thật: chia cho hệ số zoom để quy đổi.
 */
export const NEWS_EDITOR_PAGE_WIDTH = 1440 + 2 * 28;

export const editorZoomFor = (availableWidth: number) =>
  availableWidth > 0 ? Math.min(1, availableWidth / NEWS_EDITOR_PAGE_WIDTH) : 1;

/** Hệ số zoom thực tế của phần tử (Chromium 128+); môi trường không hỗ trợ coi như 1. */
export const cssZoomOf = (element: Element | null | undefined) => {
  const zoom = (element as (Element & { currentCSSZoom?: number }) | null | undefined)
    ?.currentCSSZoom;
  return typeof zoom === "number" && zoom > 0 ? zoom : 1;
};
