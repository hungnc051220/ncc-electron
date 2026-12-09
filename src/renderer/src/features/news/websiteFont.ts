import latinFont from "@fontsource-variable/montserrat/files/montserrat-latin-wght-normal.woff2?inline";
import vietnameseFont from "@fontsource-variable/montserrat/files/montserrat-vietnamese-wght-normal.woff2?inline";

/**
 * Font mặc định của Website NCC: `next/font/google` Montserrat (biến thiên 100–900, kiểu thường) cho cả trang, nội
 * dung bài (`div.news-content`) kế thừa. CHỈ dùng cho trang Xem trước: trình soạn và HTML lưu xuống không gán font (app
 * mobile có thể dùng font khác). Iframe `sandbox=""` không nạp được file của app nên font được nhúng dạng `data:`.
 */
export const WEBSITE_FONT_FAMILY = '"NCC Website Montserrat", Arial, sans-serif';

const VIETNAMESE_RANGE =
  "U+0102-0103,U+0110-0111,U+0128-0129,U+0168-0169,U+01A0-01A1,U+01AF-01B0,U+0300-0301,U+0303-0304,U+0308-0309,U+0323,U+0329,U+1EA0-1EF9,U+20AB";
const LATIN_RANGE =
  "U+0000-00FF,U+0131,U+0152-0153,U+02BB-02BC,U+02C6,U+02DA,U+02DC,U+0304,U+0308,U+0329,U+2000-206F,U+20AC,U+2122,U+2191,U+2193,U+2212,U+2215,U+FEFF,U+FFFD";

const fontFace = (src: string, range: string) =>
  `@font-face{font-family:"NCC Website Montserrat";font-style:normal;font-weight:100 900;font-display:swap;src:url(${src}) format("woff2");unicode-range:${range}}`;

/** `@font-face` nhúng sẵn cho trang xem trước. */
export const WEBSITE_FONT_FACE_CSS =
  fontFace(vietnameseFont, VIETNAMESE_RANGE) + fontFace(latinFont, LATIN_RANGE);
