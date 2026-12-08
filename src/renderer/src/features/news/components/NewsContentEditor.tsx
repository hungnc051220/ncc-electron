import { Skeleton } from "antd";
import { lazy, Suspense } from "react";
import type { NewsRichEditorProps } from "../editor/NewsRichEditor";

/** Trình soạn Tiptap tải riêng (lazy): màn bán vé và các màn khác không phải tải thư viện soạn thảo. */
const NewsRichEditor = lazy(() => import("../editor/NewsRichEditor"));

const EditorLoading = () => (
  <div className="rounded-lg border border-(--ant-color-border) p-4" aria-busy="true">
    <Skeleton.Input active block size="small" className="mb-4" />
    <Skeleton active paragraph={{ rows: 10 }} title={false} />
  </div>
);

const NewsContentEditor = (props: NewsRichEditorProps) => (
  <Suspense fallback={<EditorLoading />}>
    <NewsRichEditor {...props} />
  </Suspense>
);

export default NewsContentEditor;
