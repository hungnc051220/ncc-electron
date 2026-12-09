import { newsApi } from "@renderer/api/news.api";
import { useNewsCategories, useNewsDetail, useNewsOptions } from "@renderer/hooks/news/useNews";
import {
  useCreateNews,
  usePublishNews,
  useUpdateNews,
  useUploadNewsImage
} from "@renderer/hooks/news/useNewsMutations";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import type { NewsCategory, NewsDetail, NewsOptions, NewsTab } from "@shared/types";
import {
  Button,
  Checkbox,
  DatePicker,
  Form,
  Input,
  Result,
  Select,
  Skeleton,
  Switch,
  Tag,
  Tooltip
} from "antd";
import dayjs from "dayjs";
import { ArrowLeft, Eye, PanelRightClose, PanelRightOpen, Send } from "lucide-react";
import type { ReactNode } from "react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate, useSearchParams } from "react-router";
import NewsContentEditor from "./components/NewsContentEditor";
import { NewsCoverField, NewsGalleryField } from "./components/NewsImageFields";
import NewsPreviewModal from "./components/NewsPreviewModal";
import { useNewsIdParam, useReturnTo } from "./news.routes";
import {
  checkNewsPayloadSize,
  classifyNewsError,
  DISPLAY_DATE_TIME_FORMAT,
  hasUpdateChanges,
  hasVisibleContent,
  HIDE_NOT_EFFECTIVE_WARNING,
  resolveNewsPermissions,
  toCreateNewsDto,
  toFormValues,
  toUpdateNewsDto,
  type NewsFormField,
  type NewsFormValues,
  type NewsImageState,
  type NewsPermissions
} from "./news.utils";

/** Bài mới: thời gian hiển thị mặc định là lúc mở form. */
const emptyValues = (): NewsFormValues => ({
  title: "",
  short: "",
  startDate: dayjs().second(0),
  isHot: false,
  // Mặc định Ẩn: bài mới chỉ hiện khi người có quyền Duyệt bật Công khai.
  published: false
});

/** Trường nằm ở cột cấu hình bên phải (mở cột khi trường đó lỗi). */
const SIDEBAR_FIELDS = new Set(["published", "startDate", "zoneId", "isHot"]);
const SIDEBAR_STORAGE_KEY = "news-editor-sidebar";

const readSidebarOpen = () => {
  try {
    return localStorage.getItem(SIDEBAR_STORAGE_KEY) !== "closed";
  } catch {
    return true;
  }
};

interface EditorFormProps {
  options: NewsOptions;
  categories: NewsCategory[];
  permissions: NewsPermissions;
  /** `null` = tạo mới. */
  initial: NewsDetail | null;
  defaultZoneId?: number;
  returnTo: string;
  onReload: () => void;
}

const HEADER_CLASS =
  "flex shrink-0 flex-wrap items-center gap-x-3 gap-y-2 border-b border-(--ant-color-border-secondary) px-4 py-3";

/**
 * Đầu trang thêm/sửa (mẫu "quay lại + tiêu đề", không breadcrumb): nút ← về danh sách (giữ tab/bộ lọc, vẫn hỏi khi
 * chưa lưu), H1 "Thêm/Sửa bài viết", tag mã bài, rồi trạng thái lưu. Tên bài không lặp lại: đã có ô tiêu đề lớn.
 */
const EditorHeading = ({
  returnTo,
  articleId,
  children
}: {
  returnTo: string;
  articleId: number | null;
  children?: ReactNode;
}) => {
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
      <h1 className="m-0 text-xl leading-7 font-semibold whitespace-nowrap">
        {articleId === null ? "Thêm bài viết" : "Sửa bài viết"}
      </h1>
      {articleId !== null && <Tag className="m-0!">#{articleId}</Tag>}
      {children}
    </div>
  );
};

const SaveStatus = ({ tone, children }: { tone: "muted" | "warning"; children: ReactNode }) => (
  <span
    className={`inline-flex items-center gap-1.5 text-xs whitespace-nowrap ${
      tone === "warning" ? "text-(--ant-color-warning-text)" : "text-(--ant-color-text-tertiary)"
    }`}
  >
    <span
      aria-hidden
      className={`size-1.5 rounded-full ${
        tone === "warning" ? "bg-(--ant-color-warning)" : "bg-(--ant-color-text-quaternary)"
      }`}
    />
    {children}
  </span>
);

const NewsEditorForm = ({
  options,
  categories,
  permissions,
  initial,
  defaultZoneId,
  returnTo,
  onReload
}: EditorFormProps) => {
  const navigate = useNavigate();
  const { modal, message } = useAntdApp();
  const [form] = Form.useForm<NewsFormValues>();
  const isCreate = initial === null;
  const createNews = useCreateNews();
  const updateNews = useUpdateNews();
  const publishNews = usePublishNews();
  const uploadImage = useUploadNewsImage();
  const [content, setContent] = useState<{ html: string; touched: boolean }>({
    html: initial?.full ?? "",
    touched: false
  });
  const [images, setImages] = useState<NewsImageState>({
    coverImageUrl: undefined,
    galleryUrls: initial?.galleryUrls ?? []
  });
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [pendingUploads, setPendingUploads] = useState(0);
  const [sidebarOpen, setSidebarOpen] = useState(readSidebarOpen);
  const [previewOpen, setPreviewOpen] = useState(false);
  const leavingRef = useRef(false);
  const zoneId = Form.useWatch("zoneId", form) ?? initial?.zoneId ?? defaultZoneId;
  const published = Form.useWatch("published", form) ?? initial?.published ?? false;
  const limits = options.limits;

  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      dirty && !leavingRef.current && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    modal.confirm({
      title: "Rời trang khi chưa lưu?",
      content: "Các thay đổi của bài viết chưa được lưu sẽ bị mất.",
      okText: "Rời trang",
      okButtonProps: { danger: true },
      cancelText: "Ở lại",
      onOk: () => blocker.proceed(),
      onCancel: () => blocker.reset()
    });
  }, [blocker, modal]);

  useEffect(() => {
    try {
      localStorage.setItem(SIDEBAR_STORAGE_KEY, sidebarOpen ? "open" : "closed");
    } catch {
      // Không lưu được tùy chọn giao diện: bỏ qua.
    }
  }, [sidebarOpen]);

  const zoneOptions = useMemo(() => {
    const byTab = new Map<NewsTab, { label: string; value: number }[]>();
    for (const category of categories) {
      if (category.deleted && category.id !== initial?.zoneId) continue;
      const list = byTab.get(category.tab) ?? [];
      list.push({
        value: category.id,
        label: `${category.name.trim()}${category.deleted ? " (đã xóa)" : ""}`
      });
      byTab.set(category.tab, list);
    }
    return options.tabs
      .filter((tab) => byTab.has(tab.key))
      .map((tab) => ({ label: tab.label, options: byTab.get(tab.key)! }));
  }, [categories, initial?.zoneId, options.tabs]);

  const markDirty = () => setDirty(true);
  const canEdit = isCreate ? permissions.canCreate : permissions.canUpdate;
  const canPublish = permissions.canApprove;

  /** Lưu xong về danh sách (giữ tab/bộ lọc). */
  const leave = () => {
    leavingRef.current = true;
    navigate(returnTo, { replace: isCreate });
  };

  const revealField = (field: string) => {
    if (SIDEBAR_FIELDS.has(field)) setSidebarOpen(true);
  };

  const showSaveError = (error: unknown) => {
    const classified = classifyNewsError(error, "Không lưu được bài viết");
    if (classified.kind === "changed") {
      modal.confirm({
        title: "Bài viết vừa được người khác thay đổi",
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
    if (classified.kind === "invalid" && classified.field) {
      const field = classified.field as NewsFormField;
      if (field === "title" || field === "short" || field === "startDate" || field === "zoneId") {
        form.setFields([{ name: field as keyof NewsFormValues, errors: [classified.message] }]);
        revealField(field);
      }
    }
    message.error(classified.message);
  };

  const confirmPublish = (nextPublished: boolean, hideEffective: boolean) =>
    new Promise<boolean>((resolve) => {
      if (nextPublished || hideEffective) {
        resolve(true);
        return;
      }
      modal.confirm({
        title: "Ẩn bài viết?",
        content: HIDE_NOT_EFFECTIVE_WARNING,
        okText: "Vẫn ẩn",
        cancelText: "Hủy",
        onOk: () => resolve(true),
        onCancel: () => resolve(false)
      });
    });

  const checkContent = () => {
    if (pendingUploads > 0) {
      message.warning(
        "Ảnh trong nội dung chưa tải lên xong. Chờ tải xong hoặc thử lại/xóa ảnh lỗi rồi lưu."
      );
      return false;
    }
    if ((isCreate || content.touched) && !hasVisibleContent(content.html)) {
      message.error("Nội dung bài viết không được để trống.");
      return false;
    }
    return true;
  };

  const save = async (publishNow = false) => {
    if (publishNow) form.setFieldValue("published", true);
    let values: NewsFormValues;
    try {
      values = await form.validateFields();
    } catch (error) {
      const fields = (error as { errorFields?: { name: (string | number)[] }[] }).errorFields ?? [];
      fields.forEach((field) => revealField(String(field.name[0])));
      message.error("Vui lòng kiểm tra lại các trường được đánh dấu.");
      return;
    }
    if (!checkContent()) return;
    setSaving(true);
    try {
      if (isCreate) {
        const dto = toCreateNewsDto(values, content.html, images, options.galleryZoneId);
        const sizeError = checkNewsPayloadSize(dto, limits);
        if (sizeError) {
          message.error(sizeError);
          return;
        }
        await createNews.mutateAsync(canPublish ? dto : { ...dto, published: false });
        setDirty(false);
        message.success(
          dto.published && canPublish ? "Đã thêm và công khai bài viết" : "Đã thêm bài viết"
        );
        leave();
        return;
      }
      const dto = toUpdateNewsDto(initial, values, {
        full: content.touched ? content.html : undefined,
        images,
        galleryZoneId: options.galleryZoneId
      });
      const publishChanged = canPublish && values.published !== initial.published;
      if (!hasUpdateChanges(dto) && !publishChanged) {
        message.info("Không có thay đổi để lưu.");
        return;
      }
      const sizeError = checkNewsPayloadSize(dto, limits);
      if (sizeError) {
        message.error(sizeError);
        return;
      }
      const saved = hasUpdateChanges(dto)
        ? await updateNews.mutateAsync({ id: initial.id, dto })
        : initial;
      if (publishChanged && (await confirmPublish(values.published, saved.hideEffective))) {
        await publishNews.mutateAsync({ id: initial.id, dto: { published: values.published } });
      }
      setDirty(false);
      message.success("Đã lưu bài viết");
      leave();
    } catch (error) {
      showSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  const cancel = () => navigate(returnTo);
  const upload = (file: File) => uploadImage.mutateAsync(file);
  const uploadContentImage = useCallback(
    (file: File, onProgress: (percent: number) => void) =>
      newsApi.uploadImage(file, { onProgress }),
    []
  );
  const onContentChange = useCallback((html: string) => {
    setContent({ html, touched: true });
    setDirty(true);
  }, []);
  const showGallery = zoneId === options.galleryZoneId;
  const disabled = !canEdit || saving;

  // Ảnh đại diện lên đầu; các mục luôn mở (không thu gọn).
  const sidebarItems = [
    {
      key: "cover",
      label: "Ảnh đại diện",
      children: (
        <NewsCoverField
          storedUrl={initial?.coverUrl ?? null}
          value={images.coverImageUrl}
          disabled={disabled}
          imageMaxBytes={limits.imageMaxBytes}
          uploadImage={upload}
          onChange={(coverImageUrl) => {
            setImages((prev) => ({ ...prev, coverImageUrl }));
            markDirty();
          }}
        />
      )
    },
    {
      key: "publish",
      label: "Xuất bản",
      children: (
        <>
          <Tooltip
            title={canPublish ? undefined : "Cần quyền “Duyệt” để công khai/ẩn"}
            placement="topLeft"
          >
            <Form.Item
              name="published"
              label="Công khai"
              valuePropName="checked"
              layout="horizontal"
              className="mb-3!"
            >
              <Switch disabled={!canPublish} checkedChildren="Hiện" unCheckedChildren="Ẩn" />
            </Form.Item>
          </Tooltip>
          <Form.Item
            name="startDate"
            label="Thời gian hiển thị"
            className="mb-0!"
            rules={[{ required: true, message: "Vui lòng chọn thời gian hiển thị" }]}
          >
            <DatePicker
              showTime
              className="w-full"
              format={DISPLAY_DATE_TIME_FORMAT}
              allowClear={false}
            />
          </Form.Item>
        </>
      )
    },
    {
      key: "classify",
      label: "Phân loại",
      children: (
        <>
          <Form.Item
            name="zoneId"
            label="Nhóm bài viết"
            className="mb-3!"
            rules={[{ required: true, message: "Vui lòng chọn nhóm bài viết" }]}
          >
            <Select<number>
              showSearch={{ optionFilterProp: "label" }}
              placeholder="Chọn nhóm"
              options={zoneOptions}
            />
          </Form.Item>
          <Form.Item name="isHot" valuePropName="checked" noStyle>
            <Checkbox>Tin nổi bật</Checkbox>
          </Form.Item>
        </>
      )
    },
    ...(showGallery
      ? [
          {
            key: "gallery",
            label: "Ảnh bài viết (Giới thiệu)",
            children: (
              <NewsGalleryField
                value={images.galleryUrls}
                max={limits.galleryMax}
                disabled={disabled}
                imageMaxBytes={limits.imageMaxBytes}
                uploadImage={upload}
                onChange={(galleryUrls) => {
                  setImages((prev) => ({ ...prev, galleryUrls }));
                  markDirty();
                }}
              />
            )
          }
        ]
      : [])
  ];

  return (
    <div className="flex h-full min-h-0 flex-col overflow-hidden">
      <header className={HEADER_CLASS}>
        <EditorHeading returnTo={returnTo} articleId={isCreate ? null : initial.id}>
          {pendingUploads > 0 ? (
            <SaveStatus tone="warning">Đang tải ảnh…</SaveStatus>
          ) : dirty ? (
            <SaveStatus tone="warning">Chưa lưu</SaveStatus>
          ) : (
            !isCreate && <SaveStatus tone="muted">Chưa có thay đổi</SaveStatus>
          )}
        </EditorHeading>
        <div className="flex items-center gap-2">
          <Button icon={<Eye size={16} />} onClick={() => setPreviewOpen(true)}>
            Xem trước
          </Button>
          <Button onClick={cancel} disabled={saving}>
            Hủy
          </Button>
          {canPublish && !published && (
            <Tooltip title="Bật Công khai rồi lưu bài viết">
              <Button
                icon={<Send size={15} />}
                onClick={() => void save(true)}
                loading={saving}
                disabled={!canEdit}
              >
                Lưu & công khai
              </Button>
            </Tooltip>
          )}
          <Button type="primary" onClick={() => void save()} loading={saving} disabled={!canEdit}>
            {isCreate ? "Lưu bài viết" : "Lưu thay đổi"}
          </Button>
          <Tooltip title={sidebarOpen ? "Thu gọn cột cấu hình" : "Mở cột cấu hình"}>
            <Button
              type="text"
              aria-label={sidebarOpen ? "Thu gọn cột cấu hình" : "Mở cột cấu hình"}
              icon={sidebarOpen ? <PanelRightClose size={18} /> : <PanelRightOpen size={18} />}
              onClick={() => setSidebarOpen((value) => !value)}
            />
          </Tooltip>
        </div>
      </header>
      <Form<NewsFormValues>
        form={form}
        layout="vertical"
        disabled={disabled}
        initialValues={
          initial ? toFormValues(initial) : { ...emptyValues(), zoneId: defaultZoneId }
        }
        onValuesChange={markDirty}
        className="flex min-h-0 flex-1"
      >
        <main data-news-scroll className="min-w-0 flex-1 overflow-auto">
          <div className="mx-auto flex max-w-270 flex-col gap-3 px-5 pt-4 pb-6">
            <Form.Item
              name="title"
              className="mb-0!"
              rules={[
                { required: true, whitespace: true, message: "Vui lòng nhập tiêu đề" },
                { max: limits.titleMax, message: `Tiêu đề tối đa ${limits.titleMax} ký tự` }
              ]}
            >
              <Input.TextArea
                aria-label="Tiêu đề"
                variant="borderless"
                autoSize={{ minRows: 1, maxRows: 3 }}
                showCount
                maxLength={limits.titleMax}
                placeholder="Tiêu đề bài viết"
                className="px-0! [&_.ant-input-data-count]:text-xs [&_textarea]:text-2xl! [&_textarea]:leading-snug! [&_textarea]:font-semibold!"
                onPressEnter={(event) => event.preventDefault()}
              />
            </Form.Item>
            <Form.Item
              name="short"
              label="Tóm tắt"
              className="mb-0!"
              rules={[{ max: limits.shortMax, message: `Tóm tắt tối đa ${limits.shortMax} ký tự` }]}
            >
              <Input.TextArea
                aria-label="Mô tả ngắn"
                autoSize={{ minRows: 2, maxRows: 5 }}
                maxLength={limits.shortMax}
                showCount
                placeholder="Đoạn mô tả ngắn hiển thị ở danh sách bài và khi chia sẻ"
              />
            </Form.Item>
            <div>
              <div className="mb-1.5 text-sm">
                <span className="mr-1 text-(--ant-color-error)">*</span>Nội dung
              </div>
              <NewsContentEditor
                initialHtml={initial?.full ?? ""}
                readOnly={disabled}
                imageMaxBytes={limits.imageMaxBytes}
                uploadImage={uploadContentImage}
                onChange={onContentChange}
                onPendingUploadsChange={setPendingUploads}
              />
            </div>
          </div>
        </main>
        {/* Đóng/mở mượt: cột ngoài đổi bề rộng, nội dung giữ bề rộng cố định và trượt + mờ dần
            (không bị dồn chữ khi thu hẹp). Đóng thì `inert`: không Tab vào các ô đang ẩn. */}
        <aside
          aria-label="Cấu hình bài viết"
          aria-hidden={!sidebarOpen}
          inert={!sidebarOpen}
          className={`shrink-0 overflow-hidden border-l bg-(--ant-color-bg-container) transition-[width,border-color] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none ${
            sidebarOpen
              ? "w-[300px] border-(--ant-color-border-secondary) 2xl:w-[340px]"
              : "w-0 border-transparent"
          }`}
        >
          <div
            className={`h-full w-[300px] overflow-auto transition-[opacity,translate] duration-300 ease-[cubic-bezier(0.2,0,0,1)] motion-reduce:transition-none 2xl:w-[340px] ${
              sidebarOpen ? "translate-x-0 opacity-100" : "translate-x-6 opacity-0"
            }`}
          >
            {sidebarItems.map((item) => (
              <section
                key={item.key}
                aria-label={item.label}
                className="border-b border-(--ant-color-border-secondary) px-4 py-3 last:border-b-0"
              >
                <h3 className="mt-0 mb-2.5 text-sm font-semibold">{item.label}</h3>
                {item.children}
              </section>
            ))}
          </div>
        </aside>
      </Form>
      <NewsPreviewModal
        open={previewOpen}
        title={form.getFieldValue("title") ?? ""}
        html={content.html}
        onClose={() => setPreviewOpen(false)}
      />
    </div>
  );
};

const NewsEditorPage = () => {
  const id = useNewsIdParam();
  const [searchParams] = useSearchParams();
  const returnTo = useReturnTo();
  const { can } = usePermission();
  const permissions = useMemo(() => resolveNewsPermissions(can), [can]);
  const isCreate = id === null;
  const allowed = isCreate ? permissions.canCreate : permissions.canUpdate;
  const options = useNewsOptions(allowed);
  const categories = useNewsCategories(allowed);
  const detail = useNewsDetail(allowed && !isCreate ? id : null);
  // Bản đã tải được "chụp" lại: tải lại nền (mạng có lại, lưu ở nơi khác) không ghi đè bản đang sửa.
  const [snapshot, setSnapshot] = useState<{ news: NewsDetail; version: number } | null>(null);
  useEffect(() => {
    // Mở bài khác (đổi id trên URL) thì chụp lại bản mới.
    if (detail.data && (!snapshot || snapshot.news.id !== detail.data.id))
      setSnapshot({ news: detail.data, version: 1 });
  }, [detail.data, snapshot]);

  const reload = async () => {
    const result = await detail.refetch();
    if (result.data)
      setSnapshot((prev) => ({ news: result.data, version: (prev?.version ?? 0) + 1 }));
  };

  if (!allowed) {
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} articleId={id} />
        </header>
        <Result
          status="403"
          title={isCreate ? "Bạn chưa có quyền thêm bài viết" : "Bạn chưa có quyền sửa bài viết"}
          subTitle="Liên hệ quản trị viên cấp quyền “Thêm”/“Sửa” của mục Danh sách bài viết."
        />
      </div>
    );
  }

  const error = options.error ?? categories.error ?? (isCreate ? null : detail.error);
  if (error) {
    const classified = classifyNewsError(error, "Không tải được bài viết");
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} articleId={id} />
        </header>
        <Result
          status={classified.kind === "notFound" ? "404" : "warning"}
          title={classified.message}
        />
      </div>
    );
  }

  if (!options.data || !categories.data || (!isCreate && snapshot?.news.id !== id)) {
    return (
      <div>
        <header className={HEADER_CLASS}>
          <EditorHeading returnTo={returnTo} articleId={id} />
        </header>
        <Skeleton active paragraph={{ rows: 12 }} className="px-4 pt-4" />
      </div>
    );
  }

  const defaultZoneId = Number(searchParams.get("zoneId")) || undefined;
  const validDefaultZone = categories.data.data.some(
    (category) => category.id === defaultZoneId && !category.deleted
  );

  return (
    <NewsEditorForm
      key={snapshot ? `${snapshot.news.id}:${snapshot.version}` : "new"}
      options={options.data}
      categories={categories.data.data}
      permissions={permissions}
      initial={isCreate ? null : snapshot!.news}
      defaultZoneId={validDefaultZone ? defaultZoneId : undefined}
      returnTo={returnTo}
      onReload={() => void reload()}
    />
  );
};

export default NewsEditorPage;
