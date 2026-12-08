import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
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
  InputNumber,
  Result,
  Select,
  Skeleton,
  Switch,
  Tooltip
} from "antd";
import { useEffect, useMemo, useRef, useState } from "react";
import { useBlocker, useNavigate, useSearchParams } from "react-router";
import NewsContentEditor, { type NewsEditorMode } from "./components/NewsContentEditor";
import { NewsCoverField, NewsGalleryField } from "./components/NewsImageFields";
import { newsBreadcrumb, useNewsIdParam, useReturnTo } from "./NewsDetailPage";
import {
  checkNewsPayloadSize,
  classifyNewsError,
  detectLegacyHtml,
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

const EMPTY_VALUES: NewsFormValues = {
  title: "",
  short: "",
  orderNo: 0,
  startDate: null,
  endDate: null,
  allowComments: false,
  isHot: false,
  isFocus: false,
  metaTitle: "",
  metaKeywords: "",
  metaDescription: "",
  // Mặc định Ẩn: bài mới chỉ hiện khi người có quyền Duyệt bật Công khai.
  published: false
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
  const legacyReasons = useMemo(() => (initial ? detectLegacyHtml(initial.full) : []), [initial]);
  const [mode, setMode] = useState<NewsEditorMode>(legacyReasons.length > 0 ? "html" : "visual");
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
  const leavingRef = useRef(false);
  const zoneId = Form.useWatch("zoneId", form) ?? initial?.zoneId ?? defaultZoneId;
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

  const zoneOptions = useMemo(() => {
    const byTab = new Map<NewsTab, { label: string; value: number }[]>();
    for (const category of categories) {
      if (category.deleted && category.id !== initial?.zoneId) continue;
      const list = byTab.get(category.tab) ?? [];
      list.push({
        value: category.id,
        label: `${category.name}${category.deleted ? " (đã xóa)" : ""}`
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

  const leave = (path: string) => {
    leavingRef.current = true;
    navigate(path, { replace: isCreate, state: { returnTo } });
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
      if (field in EMPTY_VALUES || field === "zoneId") {
        form.setFields([{ name: field as keyof NewsFormValues, errors: [classified.message] }]);
      }
    }
    message.error(classified.message);
  };

  const confirmPublish = (published: boolean, hideEffective: boolean) =>
    new Promise<boolean>((resolve) => {
      if (published || hideEffective) {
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

  const save = async () => {
    let values: NewsFormValues;
    try {
      values = await form.validateFields();
    } catch {
      message.error("Vui lòng kiểm tra lại các trường được đánh dấu.");
      return;
    }
    if ((isCreate || content.touched) && !hasVisibleContent(content.html)) {
      message.error("Nội dung bài viết không được để trống.");
      return;
    }
    setSaving(true);
    try {
      if (isCreate) {
        const dto = toCreateNewsDto(values, content.html, images, options.galleryZoneId);
        const sizeError = checkNewsPayloadSize(dto, limits);
        if (sizeError) {
          message.error(sizeError);
          return;
        }
        const created = await createNews.mutateAsync(
          canPublish ? dto : { ...dto, published: false }
        );
        setDirty(false);
        message.success("Đã thêm bài viết");
        leave(`/news/${created.id}`);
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
      leave(`/news/${initial.id}`);
    } catch (error) {
      showSaveError(error);
    } finally {
      setSaving(false);
    }
  };

  const cancel = () =>
    navigate(isCreate ? returnTo : `/news/${initial.id}`, { state: { returnTo } });
  const upload = (file: File) => uploadImage.mutateAsync(file);
  const showGallery = zoneId === options.galleryZoneId;

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={
          <AppBreadcrumb
            items={newsBreadcrumb(
              returnTo,
              isCreate ? "Thêm bài viết" : `Sửa bài viết #${initial.id}`
            )}
          />
        }
        right={
          <>
            <Button onClick={cancel} disabled={saving}>
              Hủy
            </Button>
            <Button type="primary" onClick={() => void save()} loading={saving} disabled={!canEdit}>
              {isCreate ? "Thêm bài viết" : "Lưu thay đổi"}
            </Button>
          </>
        }
      />
      <h2 className="m-0 text-lg font-semibold">
        {isCreate ? "Thêm bài viết" : `Sửa bài viết #${initial.id}`}
        {dirty && <span className="ml-2 text-xs font-normal text-amber-600">● Chưa lưu</span>}
      </h2>
      <Form<NewsFormValues>
        form={form}
        layout="vertical"
        disabled={!canEdit || saving}
        initialValues={initial ? toFormValues(initial) : { ...EMPTY_VALUES, zoneId: defaultZoneId }}
        onValuesChange={markDirty}
        className="min-h-0 flex-1 overflow-auto pb-4"
      >
        <div className="grid grid-cols-1 gap-4 xl:grid-cols-[minmax(0,1fr)_340px]">
          <div className="flex min-w-0 flex-col">
            <Form.Item
              name="title"
              label="Tiêu đề"
              rules={[
                { required: true, whitespace: true, message: "Vui lòng nhập tiêu đề" },
                { max: limits.titleMax, message: `Tiêu đề tối đa ${limits.titleMax} ký tự` }
              ]}
            >
              <Input showCount maxLength={limits.titleMax} placeholder="Tiêu đề bài viết" />
            </Form.Item>
            <Form.Item
              name="short"
              label="Mô tả ngắn"
              rules={[{ max: limits.shortMax, message: `Mô tả tối đa ${limits.shortMax} ký tự` }]}
            >
              <Input.TextArea autoSize={{ minRows: 2, maxRows: 6 }} maxLength={limits.shortMax} />
            </Form.Item>
            <Form.Item label="Nội dung" required>
              <NewsContentEditor
                value={content.html}
                mode={mode}
                legacyReasons={legacyReasons}
                readOnly={!canEdit || saving}
                imageMaxBytes={limits.imageMaxBytes}
                uploadImage={upload}
                onModeChange={setMode}
                onChange={(html) => {
                  setContent({ html, touched: true });
                  markDirty();
                }}
              />
            </Form.Item>
          </div>
          <div className="flex flex-col">
            <Form.Item
              name="zoneId"
              label="Nhóm bài viết"
              rules={[{ required: true, message: "Vui lòng chọn nhóm bài viết" }]}
            >
              <Select<number>
                showSearch={{ optionFilterProp: "label" }}
                placeholder="Chọn nhóm"
                options={zoneOptions}
              />
            </Form.Item>
            <Tooltip
              title={canPublish ? undefined : "Cần quyền “Duyệt” để công khai/ẩn"}
              placement="topLeft"
            >
              <Form.Item name="published" label="Công khai" valuePropName="checked">
                <Switch disabled={!canPublish} />
              </Form.Item>
            </Tooltip>
            <Form.Item name="startDate" label="Ngày bắt đầu hiển thị">
              <DatePicker showTime className="w-full" format={DISPLAY_DATE_TIME_FORMAT} />
            </Form.Item>
            <Form.Item
              name="endDate"
              label="Ngày kết thúc hiển thị"
              dependencies={["startDate"]}
              rules={[
                ({ getFieldValue }) => ({
                  validator: (_, value) => {
                    const start = getFieldValue("startDate");
                    return value && start && value.isBefore(start)
                      ? Promise.reject(new Error("Ngày kết thúc phải sau hoặc bằng ngày bắt đầu"))
                      : Promise.resolve();
                  }
                })
              ]}
              extra="Danh sách Tin tức/Khuyến mãi/Liên hoan phim chỉ hiện bài đã Công khai, có đủ ngày bắt đầu và kết thúc (giờ Việt Nam)."
            >
              <DatePicker showTime className="w-full" format={DISPLAY_DATE_TIME_FORMAT} />
            </Form.Item>
            <Form.Item name="orderNo" label="Thứ tự hiển thị">
              <InputNumber className="w-full!" min={0} max={2147483647} precision={0} />
            </Form.Item>
            <div className="mb-4 flex flex-wrap gap-x-4 gap-y-1">
              <Form.Item name="isHot" valuePropName="checked" noStyle>
                <Checkbox>Tin nổi bật</Checkbox>
              </Form.Item>
              <Form.Item name="isFocus" valuePropName="checked" noStyle>
                <Checkbox>Tiêu điểm</Checkbox>
              </Form.Item>
              <Form.Item name="allowComments" valuePropName="checked" noStyle>
                <Checkbox>Cho bình luận</Checkbox>
              </Form.Item>
            </div>
            <Form.Item label="Ảnh đại diện">
              <NewsCoverField
                storedUrl={initial?.coverUrl ?? null}
                storedSource={initial?.coverSource ?? "NONE"}
                value={images.coverImageUrl}
                writeEnabled={options.coverImageWriteEnabled}
                disabled={!canEdit || saving}
                imageMaxBytes={limits.imageMaxBytes}
                uploadImage={upload}
                onChange={(coverImageUrl) => {
                  setImages((prev) => ({ ...prev, coverImageUrl }));
                  markDirty();
                }}
              />
            </Form.Item>
            {showGallery && (
              <Form.Item label="Ảnh bài viết (Giới thiệu)">
                <NewsGalleryField
                  value={images.galleryUrls}
                  max={limits.galleryMax}
                  disabled={!canEdit || saving}
                  imageMaxBytes={limits.imageMaxBytes}
                  uploadImage={upload}
                  onChange={(galleryUrls) => {
                    setImages((prev) => ({ ...prev, galleryUrls }));
                    markDirty();
                  }}
                />
              </Form.Item>
            )}
            <Form.Item name="metaTitle" label="Meta title">
              <Input maxLength={limits.metaTitleMax} />
            </Form.Item>
            <Form.Item name="metaKeywords" label="Meta keywords">
              <Input maxLength={limits.metaKeywordsMax} />
            </Form.Item>
            <Form.Item name="metaDescription" label="Meta description">
              <Input.TextArea
                autoSize={{ minRows: 2, maxRows: 5 }}
                maxLength={limits.metaDescriptionMax}
              />
            </Form.Item>
          </div>
        </div>
      </Form>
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
  const title = isCreate ? "Thêm bài viết" : `Sửa bài viết #${id}`;
  const allowed = isCreate ? permissions.canCreate : permissions.canUpdate;
  const options = useNewsOptions(allowed);
  const categories = useNewsCategories(allowed);
  const detail = useNewsDetail(allowed && !isCreate ? id : null);
  // Bản đã tải được "chụp" lại: tải lại nền (mạng có lại, lưu ở nơi khác) không ghi đè bản đang sửa.
  const [snapshot, setSnapshot] = useState<{ news: NewsDetail; version: number } | null>(null);
  useEffect(() => {
    if (detail.data && !snapshot) setSnapshot({ news: detail.data, version: 1 });
  }, [detail.data, snapshot]);

  const reload = async () => {
    const result = await detail.refetch();
    if (result.data)
      setSnapshot((prev) => ({ news: result.data, version: (prev?.version ?? 0) + 1 }));
  };

  if (!allowed) {
    return (
      <div className="px-4 pt-4">
        <PageHeader left={<AppBreadcrumb items={newsBreadcrumb(returnTo, title)} />} />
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
      <div className="px-4 pt-4">
        <PageHeader left={<AppBreadcrumb items={newsBreadcrumb(returnTo, title)} />} />
        <Result
          status={classified.kind === "notFound" ? "404" : "warning"}
          title={classified.message}
        />
      </div>
    );
  }

  if (!options.data || !categories.data || (!isCreate && !snapshot)) {
    return (
      <div className="px-4 pt-4">
        <PageHeader left={<AppBreadcrumb items={newsBreadcrumb(returnTo, title)} />} />
        <Skeleton active paragraph={{ rows: 12 }} />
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
