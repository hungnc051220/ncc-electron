import { render, screen } from "@testing-library/react";
import { ConfigProvider } from "antd";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { WEBSITE_PREVIEW_VIEWPORT_WIDTH } from "../news.utils";
import NewsPreviewModal from "./NewsPreviewModal";

let observed: Element[] = [];
let originalResizeObserver: typeof ResizeObserver;

// Khung chứa giả lập rộng bằng nửa khổ website, cao 600px.
class FakeResizeObserver {
  constructor(private callback: ResizeObserverCallback) {}
  observe(element: Element) {
    observed.push(element);
    const contentRect = {
      width: WEBSITE_PREVIEW_VIEWPORT_WIDTH / 2,
      height: 600
    } as DOMRectReadOnly;
    this.callback([{ target: element, contentRect } as ResizeObserverEntry], this as never);
  }
  disconnect() {}
  unobserve() {}
}

beforeEach(() => {
  observed = [];
  originalResizeObserver = window.ResizeObserver;
  // setup.ts khai báo ResizeObserver writable nhưng không configurable: gán trực tiếp thay vì vi.stubGlobal.
  window.ResizeObserver = FakeResizeObserver as unknown as typeof ResizeObserver;
});

afterEach(() => {
  window.ResizeObserver = originalResizeObserver;
});

const renderModal = (open: boolean) =>
  render(
    <ConfigProvider theme={{ token: { motion: false } }}>
      <NewsPreviewModal open={open} title="Tiêu đề" html="<p>Nội dung</p>" onClose={() => {}} />
    </ConfigProvider>
  );

describe("NewsPreviewModal", () => {
  it("renders the website at desktop width and scales it down to fit once the modal opens", async () => {
    const { rerender } = renderModal(false);
    expect(observed).toHaveLength(0);

    rerender(
      <ConfigProvider theme={{ token: { motion: false } }}>
        <NewsPreviewModal open title="Tiêu đề" html="<p>Nội dung</p>" onClose={() => {}} />
      </ConfigProvider>
    );

    const iframe = await screen.findByTitle("Xem trước bài viết");
    expect(iframe.style.width).toBe(`${WEBSITE_PREVIEW_VIEWPORT_WIDTH}px`);
    expect(iframe.style.transform).toBe("scale(0.5)");
    expect(iframe.style.height).toBe("1200px");
  });
});
