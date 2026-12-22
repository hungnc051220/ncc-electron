import { newsApi } from "@renderer/api/news.api";
import { useNewsOptions, useTicketPriceContent } from "@renderer/hooks/news/useNews";
import { useUpdateTicketPriceContent } from "@renderer/hooks/news/useNewsMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import type { NewsLimits, TicketPriceContent } from "@shared/types";
import { Alert, Button, DatePicker, Form, Input, Result, Skeleton, Tooltip } from "antd";
import { ArrowLeft, Eye } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate } from "react-router";
import NewsContentEditor from "../components/NewsContentEditor";
import NewsPreviewModal from "../components/NewsPreviewModal";
import { useReturnTo } from "../news.routes";
import {
  classifyNewsError,
  hasVisibleContent,
  NEWS_IMAGE_DEFAULT_MAX_BYTES,
  NEWS_WRITE_BODY_MAX_BYTES,
  resolveNewsPermissions
} from "../news.utils";
import {
  hasTicketPriceChanges,
  parseTicketPriceDate,
  TICKET_PRICE_DISPLAY_DATE_FORMAT,
  TICKET_PRICE_NOTICE,
  TICKET_PRICE_STYLE_HINT,
  toTicketPricePreviewDocument,
  toUpdateTicketPriceDto,
  type TicketPriceFormValues
} from "./ticketPriceContent";

const TICKET_PRICE_LIST_PATH = "/news?tab=ticket-price";

const HEADER_CLASS =
  "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--ant-color-border-secondary) px-4 py-3";
const DEFAULT_TITLE_MAX = 1000;

const EditorHeading = ({ returnTo, children }: { returnTo: string; children?: ReactNode }) => {
  const navigate = useNavigate();
  return (
    <div className="flex min-w-0 flex-1 items-center gap-3">
      <Tooltip title="Quay lại danh sách bài viết">
        <Button
          aria-label="Quay lại danh sách bài viết"
          icon={<ArrowLeft size={16} />}
          onClick={() => navigate(returnTo)}
        />
      </Tooltip>
      <h1 className="m-0 text-xl leading-7 font-semibold whitespace-nowrap">Sửa nội dung Giá vé</h1>
      {children}
    </div>
  );
};

const SaveStatus = ({ children }: { children: ReactNode }) => (
  <span className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap text-(--ant-color-warning-text)">
    <span aria-hidden className="size-1.5 rounded-full bg-(--ant-color-warning)" />
    {children}
  </span>
);

interface EditorFormProps {
  initial: TicketPriceContent;
  limits: Pick<NewsLimits, "titleMax" | "fullMaxChars" | "imageMaxBytes"> | null;
  canEdit: boolean;
  returnTo: string;
  onReload: () => void;
}

const utf8Length = (value: string) => new TextEncoder().encode(value).length;

const TicketPriceEditorForm = ({
  initial,
  limits,
  canEdit,
  returnTo,
  onReload
}: EditorFormProps) => {
  const navigate = useNavigate();
  const { modal, message } = useAntdApp();
  const [form] = Form.useForm<TicketPriceFormValues>();
  const updateContent = useUpdateTicketPriceContent();
  const [content, setContent] = useState({ html: initial.body, touched: false });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [preview, setPreview] = useState<string | null>(null);
  const leavingRef = useRef(false);
  const titleMax = limits?.titleMax ?? DEFAULT_TITLE_MAX;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leavingRef.current && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    modal.confirm({
      title: "Rời trang khi chưa lưu?",
      content: "Các thay đổi của nội dung Giá vé chưa được lưu sẽ bị mất.",
      okText: "Rời trang",
      okButtonProps: { danger: true },
      cancelText: "Ở lại",
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset()
    });
  }, [blocker, modal]);

  const leave = () => {
    leavingRef.current = true;
    navigate(returnTo);
  };

  const showSaveError = (error: unknown) => {
    const classified = classifyNewsError(error, "Không lưu được nội dung Giá vé");
    if (classified.kind === "changed") {
      modal.confirm({
        title: "Nội dung Giá vé vừa được người khác thay đổi",
        content:
          "Tải lại để xem bản mới nhất (các thay đổi chưa lưu trên màn hình này sẽ mất). Có thể chọn Ở lại để sao chép nội dung trước khi tải lại.",
        okText: "Tải lại",
        cancelText: "Ở lại",
        onOk: () => {
          setDirty(false);
          onReload();
        }
      });
      return;
    }
    message.error(classified.message);
  };

  const checkContent = (body: string | undefined) => {
    if (pendingUploads > 0) {
      message.warning(
        "Ảnh trong nội dung chưa tải lên xong. Chờ tải xong hoặc thử lại/xóa ảnh lỗi rồi lưu."
      );
      return false;
    }
    if (body === undefined) return true;
    if (!hasVisibleContent(body)) {
      message.error("Nội dung Giá vé không được để trống.");
      return false;
    }
    if (limits && body.length > limits.fullMaxChars) {
      message.error("Nội dung quá dài. Hãy thay ảnh dán trực tiếp bằng ảnh tải lên.");
      return false;
    }
    if (utf8Length(body) > NEWS_WRITE_BODY_MAX_BYTES) {
      message.error(
        "Dữ liệu vượt quá 20 MB. Hãy thay ảnh dán trực tiếp (base64) bằng ảnh tải lên."
      );
      return false;
    }
    return true;
  };

  const save = async () => {
    let values: TicketPriceFormValues;
    try {
      values = await form.validateFields();
    } catch {
      message.error("Vui lòng kiểm tra lại các trường được đánh dấu.");
      return;
    }
    const body = content.touched ? content.html : undefined;
    if (!checkContent(body)) return;
    const dto = toUpdateTicketPriceDto(initial, values, body);
    if (!hasTicketPriceChanges(dto)) {
      message.info("Không có thay đổi để lưu.");
      return;
    }
    setSaving(true);
    try {
      await updateContent.mutateAsync(dto);
      setDirty(false);
      message.success("Đã lưu nội dung Giá vé");
      leave();
    } catch (error) {
      showSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  const uploadContentImage = useCallback(
    (file: File, onProgress: (percent: number) => void) =>
      newsApi.uploadImage(file, { onProgress }),
    []
  );
  const onContentChange = useCallback((html: string) => {
    setContent({ html, touched: true });
    setDirty(true);
  }, []);
  const openPreview = () => {
    const title = (form.getFieldValue("title") as string | undefined) ?? "";
    const day = form.getFieldValue("effectiveDate") as TicketPriceFormValues["effectiveDate"];
    setPreview(
      toTicketPricePreviewDocument(
        title.trim() || "(Chưa có tiêu đề)",
        day ? day.format("YYYY-MM-DD") : "",
        content.html
      )
    );
  };
  const disabled = !canEdit || saving;

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className={HEADER_CLASS}>
        <EditorHeading returnTo={returnTo}>
          {pendingUploads > 0 ? (
            <SaveStatus>Đang tải ảnh…</SaveStatus>
          ) : (
            dirty && <SaveStatus>Chưa lưu</SaveStatus>
          )}
        </EditorHeading>
        <div className="flex items-center gap-2">
          <Button icon={<Eye size={16} />} onClick={openPreview}>
            Xem trước
          </Button>
          <Button onClick={() => navigate(returnTo)} disabled={saving}>
            Hủy
          </Button>
          <Button type="primary" onClick={() => void save()} loading={saving} disabled={!canEdit}>
            Lưu thông tin
          </Button>
        </div>
      </header>
      <Form<TicketPriceFormValues>
        form={form}
        layout="vertical"
        disabled={disabled}
        initialValues={{
          title: initial.title,
          effectiveDate: parseTicketPriceDate(initial.effectiveDate)
        }}
        onValuesChange={() => setDirty(true)}
        className="flex min-h-0 flex-1"
      >
        <main data-news-scroll className="min-w-0 flex-1 overflow-auto">
          <div className="mx-auto flex max-w-270 flex-col gap-3 px-5 pt-4 pb-6">
            <Alert type="info" showIcon title={TICKET_PRICE_NOTICE} />
            <Form.Item
              name="title"
              className="mb-0!"
              rules={[
                { required: true, whitespace: true, message: "Vui lòng nhập tiêu đề" },
                { max: titleMax, message: `Tiêu đề tối đa ${titleMax} ký tự` }
              ]}
            >
              <Input.TextArea
                aria-label="Tiêu đề"
                variant="borderless"
                autoSize={{ minRows: 1, maxRows: 3 }}
                showCount
                maxLength={titleMax}
                placeholder="Tiêu đề trang Giá vé"
                className="px-0! [&_.ant-input-data-count]:text-xs [&_textarea]:text-2xl! [&_textarea]:leading-snug! [&_textarea]:font-semibold!"
                onPressEnter={(event) => event.preventDefault()}
              />
            </Form.Item>
            <Form.Item
              name="effectiveDate"
              label="Ngày áp dụng"
              className="mb-0!"
              extra="Chỉ hiển thị dưới tiêu đề trang Giá vé, không dùng để áp giá bán."
              rules={[{ required: true, message: "Vui lòng chọn ngày áp dụng" }]}
            >
              <DatePicker
                className="w-56"
                format={TICKET_PRICE_DISPLAY_DATE_FORMAT}
                allowClear={false}
                aria-label="Ngày áp dụng"
              />
            </Form.Item>
            <div>
              <div className="mb-1.5 text-sm">
                <span className="mr-1 text-(--ant-color-error)">*</span>Nội dung
              </div>
              <div className="mb-2 text-xs text-(--ant-color-text-tertiary)">
                {TICKET_PRICE_STYLE_HINT}
              </div>
              <NewsContentEditor
                initialHtml={initial.body}
                readOnly={disabled}
                imageMaxBytes={limits?.imageMaxBytes ?? NEWS_IMAGE_DEFAULT_MAX_BYTES}
                uploadImage={uploadContentImage}
                onChange={onContentChange}
                onPendingUploadsChange={setPendingUploads}
              />
            </div>
          </div>
        </main>
      </Form>
      <NewsPreviewModal
        open={preview !== null}
        title=""
        html=""
        previewDocument={preview ?? undefined}
        onClose={() => setPreview(null)}
      />
    </div>
  );
};

/** Trang sửa nội dung Giá vé (Danh sách bài viết → tab Giá vé → Chỉnh sửa). Quyền `news.update`. */
const TicketPriceEditorPage = () => {
  // Mở thẳng (không đi từ danh sách): quay về tab Giá vé, không phải tab Tin tức.
  const listReturnTo = useReturnTo();
  const returnTo = listReturnTo === "/news" ? TICKET_PRICE_LIST_PATH : listReturnTo;
  const { can } = usePermission();
  const permissions = useMemo(() => resolveNewsPermissions(can), [can]);
  const allowed = permissions.canUpdate;
  const options = useNewsOptions(allowed);
  const detail = useTicketPriceContent(allowed);
  // Bản đã tải được "chụp" lại: tải lại nền không ghi đè bản đang sửa.
  const [snapshot, setSnapshot] = useState<{ content: TicketPriceContent; version: number } | null>(
    null
  );
  // Tab Giá vé dùng cùng query: chờ lần đọc mới khi mở trang sửa (không chụp bản đang cache của tab), để sửa trên
  // bản và revision mới nhất.
  const fresh = detail.isFetchedAfterMount && !detail.isFetching;
  useEffect(() => {
    if (detail.data && fresh && !snapshot) setSnapshot({ content: detail.data, version: 1 });
  }, [detail.data, fresh, snapshot]);

  const reload = async () => {
    const result = await detail.refetch();
    if (result.data)
      setSnapshot((prev) => ({ content: result.data, version: (prev?.version ?? 0) + 1 }));
  };

  if (!allowed) {
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} />
        </header>
        <Result
          status="403"
          title="Bạn chưa có quyền sửa nội dung Giá vé"
          subTitle="Liên hệ quản trị viên cấp quyền “Sửa” của mục Danh sách bài viết."
        />
      </div>
    );
  }

  if (detail.error && !snapshot) {
    const classified = classifyNewsError(detail.error, "Không tải được nội dung Giá vé");
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} />
        </header>
        <Result
          status={classified.kind === "notFound" ? "404" : "warning"}
          title={classified.message}
        />
      </div>
    );
  }

  if (!snapshot) {
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} />
        </header>
        <Skeleton active paragraph={{ rows: 12 }} className="px-4 pt-4" />
      </div>
    );
  }

  return (
    <TicketPriceEditorForm
      key={snapshot.version}
      initial={snapshot.content}
      limits={options.data?.limits ?? null}
      canEdit={permissions.canUpdate}
      returnTo={returnTo}
      onReload={() => void reload()}
    />
  );
};

export default TicketPriceEditorPage;
