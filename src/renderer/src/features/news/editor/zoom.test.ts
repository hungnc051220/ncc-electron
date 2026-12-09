import { describe, expect, it } from "vitest";
import { cssZoomOf, editorZoomFor, NEWS_EDITOR_PAGE_WIDTH } from "./zoom";

describe("editor zoom", () => {
  it("lays the content out at the website width (1440px plus padding)", () => {
    expect(NEWS_EDITOR_PAGE_WIDTH).toBe(1496);
  });

  it("shrinks to fit a narrower frame and never enlarges", () => {
    expect(editorZoomFor(748)).toBe(0.5);
    expect(editorZoomFor(3000)).toBe(1);
    expect(editorZoomFor(0)).toBe(1);
  });

  it("reads the effective CSS zoom, defaulting to 1", () => {
    const element = document.createElement("div");
    expect(cssZoomOf(element)).toBe(1);
    Object.defineProperty(element, "currentCSSZoom", { value: 0.6 });
    expect(cssZoomOf(element)).toBe(0.6);
    expect(cssZoomOf(null)).toBe(1);
  });
});
