import {
  useCreateFestival,
  useUpdateFestival
} from "@renderer/hooks/festivals/useFestivalMutations";
import { useFestivalDetail } from "@renderer/hooks/festivals/useFestivals";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { FestivalDetail, FestivalFilmOption, FestivalIneligibleFilm } from "@shared/types";
import { Alert, Button, DatePicker, Form, Input, Modal, Spin, Switch, Tooltip } from "antd";
import { CalendarRange, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  appendFilmRows,
  classifyFestivalError,
  DISPLAY_DAY_FORMAT,
  FESTIVAL_BANNER_URL_MAX_LENGTH,
  FESTIVAL_NAME_MAX_LENGTH,
  filmDisplayName,
  getFestivalErrorMessage,
  getIneligibleReasonLabel,
  isHttpsUrl,
  parseDay,
  resolveFormAccess,
  runWithImpactConfirmation,
  toFilmRows,
  toSaveFestivalDto,
  validateFestivalInput,
  type FestivalError,
  type FestivalFilmRow,
  type FestivalFormValues,
  type FestivalPermissions
} from "../festival.utils";
import { useFestivalImpactConfirm } from "../useFestivalImpactConfirm";
import FestivalBannerUpload from "./FestivalBannerUpload";
import FestivalFilmPickerModal from "./FestivalFilmPickerModal";
import FestivalFilmTable from "./FestivalFilmTable";

const { RangePicker } = DatePicker;

const PUBLISH_SWITCH_ID = "festival-form-is-published";

const EMPTY_VALUES: FestivalFormValues = {
  name: "",
  description: "",
  bannerUrl: null,
  eventDays: null,
  displayDays: null,
  isPublished: false
};

const toFormValues = (festival: FestivalDetail): FestivalFormValues => ({
  name: festival.name,
  description: festival.description ?? "",
  bannerUrl: festival.bannerUrl,
  eventDays: [parseDay(festival.startDate), parseDay(festival.endDate)],
  displayDays: [parseDay(festival.displayFrom), parseDay(festival.displayTo)],
  isPublished: festival.isPublished
});

/**
 * Fixed-height modal: header and footer stay put, the body is a flex column where the film table takes the
 * remaining height and scrolls inside (`min-height: 0` all the way down), so only the table scrolls. The two date
 * pickers sit side by side whenever the info column is wide enough (container query, not viewport). The body
 * itself only scrolls as a fallback when error banners leave the table less than its minimum height.
 */
const MODAL_CLASS_NAMES = {
  wrapper: "py-4",
  container: "flex h-[min(calc(100vh-32px),960px)] flex-col overflow-hidden p-0!",
  header:
    "mb-0! shrink-0 border-b border-slate-200 px-5 py-3 dark:border-app-border dark:bg-app-bg-container",
  body: "flex min-h-0 flex-1 flex-col overflow-x-hidden overflow-y-auto px-5! py-3! dark:bg-app-bg-container",
  footer:
    "mt-0! shrink-0 border-t border-slate-200 px-5 py-2.5 dark:border-app-border dark:bg-app-bg-container"
};

const FLEX_FILL = "flex min-h-0 flex-1 flex-col";

const Section = ({
  title,
  hint,
  extra,
  className = "",
  children
}: {
  title: string;
  hint?: ReactNode;
  extra?: ReactNode;
  className?: string;
  children: ReactNode;
}) => (
  <section
    aria-label={title}
    className={`min-w-0 rounded-lg border border-slate-200 px-4 pt-2.5 pb-3 dark:border-app-border ${className}`}
  >
    <div className="mb-2 flex shrink-0 flex-wrap items-center justify-between gap-2">
      <div className="min-w-0">
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
        {hint && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
      </div>
      {extra}
    </div>
    {children}
  </section>
);

interface FestivalFormModalProps {
  open: boolean;
  /** `null` = create. */
  festivalId: number | null;
  permissions: FestivalPermissions;
  onClose: () => void;
}

const FestivalFormModal = ({ open, festivalId, permissions, onClose }: FestivalFormModalProps) => {
  const isCreate = festivalId === null;
  const access = resolveFormAccess(permissions, isCreate);
  const isReadOnly = !access.info && !access.publish && !access.films;
  const [form] = Form.useForm<FestivalFormValues>();
  const { message, modal } = useAntdApp();
  const confirmImpact = useFestivalImpactConfirm();
  const detail = useFestivalDetail(open ? festivalId : null);
  const createFestival = useCreateFestival();
  const updateFestival = useUpdateFestival();
  const [rows, setRows] = useState<FestivalFilmRow[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [ineligible, setIneligible] = useState<FestivalIneligibleFilm[]>([]);
  const [saveError, setSaveError] = useState<FestivalError | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const loadedRef = useRef(false);
  /** Blocks a second submit while the first one (incl. the impact confirmation) is still running. */
  const submittingRef = useRef(false);
  const isSaving = createFestival.isPending || updateFestival.isPending;

  const eventDays = Form.useWatch("eventDays", form) as FestivalFormValues["eventDays"];

  const loadFestival = (festival: FestivalDetail) => {
    form.resetFields();
    form.setFieldsValue(toFormValues(festival));
    setRows(toFilmRows(festival.films));
    setVersion(festival.version);
    setIneligible([]);
    setSaveError(null);
    setIsDirty(false);
  };

  // Load once per opening: the reload after a 409 is user-triggered so it never overwrites edits silently.
  useEffect(() => {
    if (!open) {
      loadedRef.current = false;
      return;
    }
    if (loadedRef.current) return;
    if (isCreate) {
      loadedRef.current = true;
      form.resetFields();
      form.setFieldsValue(EMPTY_VALUES);
      setRows([]);
      setVersion(null);
      setIneligible([]);
      setSaveError(null);
      setIsDirty(false);
      return;
    }
    if (detail.data && detail.data.id === festivalId) {
      loadedRef.current = true;
      loadFestival(detail.data);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, isCreate, festivalId, detail.data]);

  const reloadLatest = async () => {
    setIsReloading(true);
    try {
      const result = await detail.refetch();
      if (result.data) loadFestival(result.data);
      else if (result.error)
        message.error(getFestivalErrorMessage(result.error, "Không tải lại được"));
    } finally {
      setIsReloading(false);
    }
  };

  const changeRows = (next: FestivalFilmRow[]) => {
    setRows(next);
    setIsDirty(true);
  };

  const addFilms = (options: FestivalFilmOption[]) => {
    changeRows(appendFilmRows(rows, options));
    setIsPickerOpen(false);
    if (options.length) message.success(`Đã thêm ${options.length} phim vào danh sách (chưa lưu)`);
  };

  const requestClose = () => {
    if (isSaving) return;
    if (!isDirty || isReadOnly) {
      onClose();
      return;
    }
    modal.confirm({
      title: "Bỏ các thay đổi chưa lưu?",
      content: "Các thay đổi trên form và danh sách phim (kể cả thứ tự) sẽ không được lưu.",
      okText: "Bỏ thay đổi",
      okButtonProps: { danger: true },
      cancelText: "Tiếp tục sửa",
      onOk: onClose
    });
  };

  const applyError = (error: FestivalError) => {
    if (error.kind === "invalid" && error.field && error.field !== "films") {
      form.setFields([{ name: error.field, errors: [error.message] }]);
      return;
    }
    if (error.kind === "duplicate") {
      form.setFields([{ name: "name", errors: [error.message] }]);
      return;
    }
    if (error.kind === "notEligible") setIneligible(error.films);
    if (error.kind === "notFound") {
      message.error(error.message);
      onClose();
      return;
    }
    setSaveError(error);
  };

  const submit = async (values: FestivalFormValues) => {
    setSaveError(null);
    setIneligible([]);
    const dto = toSaveFestivalDto(values, rows);
    const clientErrors = validateFestivalInput({
      ...dto,
      filmIds: dto.films.map((film) => film.filmId)
    });
    if (clientErrors.films) {
      setSaveError({ kind: "invalid", field: "films", message: clientErrors.films });
      return;
    }

    try {
      const outcome = await runWithImpactConfirmation((acknowledgeImpact) => {
        const ack = acknowledgeImpact ? { acknowledgeImpact: true } : {};
        return isCreate
          ? createFestival.mutateAsync({ ...dto, ...ack })
          : updateFestival.mutateAsync({
              id: festivalId,
              dto: { ...dto, version: version ?? 0, ...ack }
            });
      }, confirmImpact);
      if (outcome.status === "cancelled") return;
      message.success(isCreate ? "Đã tạo Liên hoan phim" : "Đã lưu Liên hoan phim");
      onClose();
    } catch (error) {
      applyError(
        classifyFestivalError(
          error,
          isCreate ? "Không tạo được Liên hoan phim" : "Không lưu được Liên hoan phim"
        )
      );
    }
  };

  const handleFinish = async (values: FestivalFormValues) => {
    if (isUploading || submittingRef.current) return;
    submittingRef.current = true;
    try {
      await submit(values);
    } finally {
      submittingRef.current = false;
    }
  };

  const copyEventDays = () => {
    if (!eventDays) return;
    form.setFieldValue("displayDays", eventDays);
    void form.validateFields(["displayDays"]);
    setIsDirty(true);
  };

  const title = isCreate
    ? "Thêm Liên hoan phim"
    : isReadOnly
      ? `Chi tiết Liên hoan phim #${festivalId}`
      : `Sửa Liên hoan phim #${festivalId}`;
  const isLoading = !isCreate && !loadedRef.current && detail.isFetching;
  const loadError = !isCreate && !loadedRef.current && detail.isError;
  const infoDisabled = !access.info || isSaving;

  const hiddenFilmCount = rows.filter((row) => !row.isPublished).length;
  const invalidFilmCount = rows.filter((row) => row.warnings.length > 0).length;

  return (
    <Modal
      open={open}
      title={title}
      width="min(1120px, calc(100vw - 32px))"
      onCancel={requestClose}
      destroyOnHidden
      centered
      mask={{ closable: false }}
      classNames={MODAL_CLASS_NAMES}
      footer={
        <div className="flex items-center justify-end gap-2">
          {isUploading && (
            <span className="mr-auto text-xs text-slate-500 dark:text-slate-400">
              Đang tải ảnh banner, vui lòng chờ…
            </span>
          )}
          <Button onClick={requestClose} disabled={isSaving}>
            {isReadOnly ? "Đóng" : "Hủy"}
          </Button>
          {!isReadOnly && (
            <Button
              type="primary"
              loading={isSaving}
              disabled={isUploading || isLoading || !!loadError || isReloading}
              onClick={() => form.submit()}
            >
              {isCreate ? "Tạo Liên hoan phim" : "Lưu thay đổi"}
            </Button>
          )}
        </div>
      }
    >
      {loadError ? (
        <Alert
          type="error"
          showIcon
          title={getFestivalErrorMessage(detail.error, "Không tải được Liên hoan phim")}
          action={
            <Button size="small" onClick={() => void detail.refetch()}>
              Thử lại
            </Button>
          }
        />
      ) : (
        <Spin
          spinning={isLoading || isReloading}
          classNames={{ root: FLEX_FILL, container: FLEX_FILL }}
        >
          <Form<FestivalFormValues>
            form={form}
            layout="vertical"
            requiredMark
            disabled={isSaving}
            initialValues={EMPTY_VALUES}
            onFinish={handleFinish}
            onValuesChange={() => setIsDirty(true)}
            scrollToFirstError
            className={`${FLEX_FILL} gap-3`}
          >
            {isReadOnly && (
              <Alert
                className="shrink-0"
                type="info"
                showIcon
                title="Bạn chỉ có quyền xem Liên hoan phim này."
              />
            )}
            {saveError?.kind === "changed" && (
              <Alert
                className="shrink-0"
                type="warning"
                showIcon
                title="Có người khác vừa lưu Liên hoan phim này"
                description={`${saveError.message} Tải bản mới nhất sẽ bỏ các thay đổi bạn chưa lưu trên form này.`}
                action={
                  <Button size="small" loading={isReloading} onClick={() => void reloadLatest()}>
                    Tải bản mới nhất
                  </Button>
                }
              />
            )}
            {saveError?.kind === "notEligible" && (
              <Alert
                className="shrink-0"
                type="error"
                showIcon
                title={saveError.message}
                description={
                  <ul className="m-0 max-h-24 overflow-y-auto pl-5">
                    {saveError.films.map((film) => {
                      const row = rows.find((item) => item.filmId === film.filmId);
                      return (
                        <li key={film.filmId}>
                          {filmDisplayName({
                            filmId: film.filmId,
                            filmName: row?.filmName ?? null
                          })}
                          : {getIneligibleReasonLabel(film.reason)}
                        </li>
                      );
                    })}
                  </ul>
                }
              />
            )}
            {saveError && !["changed", "notEligible"].includes(saveError.kind) && (
              <Alert className="shrink-0" type="error" showIcon title={saveError.message} />
            )}

            <Section title="Thông tin sự kiện" className="shrink-0">
              <div className="grid gap-x-4 md:grid-cols-[minmax(0,1fr)_minmax(220px,300px)]">
                <div className="@container min-w-0">
                  <Form.Item<FestivalFormValues>
                    name="name"
                    label="Tên Liên hoan phim"
                    className="mb-2!"
                    rules={[
                      {
                        required: true,
                        whitespace: true,
                        message: "Vui lòng nhập tên Liên hoan phim"
                      },
                      {
                        max: FESTIVAL_NAME_MAX_LENGTH,
                        message: `Tên tối đa ${FESTIVAL_NAME_MAX_LENGTH} ký tự`
                      }
                    ]}
                  >
                    <Input
                      placeholder="Ví dụ: Liên hoan phim Châu Âu 2026"
                      maxLength={FESTIVAL_NAME_MAX_LENGTH}
                      showCount
                      disabled={infoDisabled}
                    />
                  </Form.Item>
                  <div className="grid gap-x-3 @lg:grid-cols-2">
                    <Form.Item<FestivalFormValues>
                      name="eventDays"
                      label="Ngày diễn ra"
                      tooltip="Thời gian tổ chức sự kiện; không quyết định việc hiện trên website."
                      className="mb-2! min-w-0"
                      rules={[{ required: true, message: "Chọn ngày bắt đầu và kết thúc" }]}
                    >
                      <RangePicker
                        className="w-full"
                        format={DISPLAY_DAY_FORMAT}
                        placeholder={["Bắt đầu", "Kết thúc"]}
                        disabled={infoDisabled}
                      />
                    </Form.Item>
                    <Form.Item<FestivalFormValues>
                      label="Ngày hiển thị trên website"
                      tooltip="Khi đã Công khai, website tự hiện từ 00:00 ngày bắt đầu đến hết 23:59:59 ngày kết thúc (giờ Việt Nam)."
                      required
                      className="mb-2! min-w-0"
                    >
                      <div className="flex min-w-0 gap-1.5">
                        <Form.Item<FestivalFormValues>
                          name="displayDays"
                          noStyle
                          rules={[
                            { required: true, message: "Chọn ngày bắt đầu và kết thúc hiển thị" }
                          ]}
                        >
                          <RangePicker
                            className="min-w-0 flex-1"
                            format={DISPLAY_DAY_FORMAT}
                            placeholder={["Hiển thị từ", "Hiển thị đến"]}
                            disabled={infoDisabled}
                            aria-label="Ngày hiển thị"
                          />
                        </Form.Item>
                        {access.info && (
                          <Tooltip title="Theo ngày diễn ra">
                            <Button
                              aria-label="Theo ngày diễn ra"
                              icon={<CalendarRange size={14} />}
                              disabled={!eventDays || isSaving}
                              onClick={copyEventDays}
                            />
                          </Tooltip>
                        )}
                      </div>
                    </Form.Item>
                  </div>
                  <Form.Item<FestivalFormValues> name="description" label="Mô tả" className="mb-0!">
                    <Input.TextArea
                      placeholder="Giới thiệu ngắn về Liên hoan phim"
                      autoSize={{ minRows: 2, maxRows: 4 }}
                      disabled={infoDisabled}
                    />
                  </Form.Item>
                </div>
                <div className="min-w-0">
                  <Form.Item<FestivalFormValues>
                    name="bannerUrl"
                    label="Ảnh banner"
                    className="mb-2!"
                    rules={[
                      {
                        validator: async (_, value?: string | null) => {
                          const url = value?.trim();
                          if (!url) return;
                          if (!isHttpsUrl(url))
                            throw new Error("Ảnh banner phải là đường dẫn https://");
                          if (url.length > FESTIVAL_BANNER_URL_MAX_LENGTH)
                            throw new Error(
                              `Đường dẫn tối đa ${FESTIVAL_BANNER_URL_MAX_LENGTH} ký tự`
                            );
                        }
                      }
                    ]}
                  >
                    <FestivalBannerUpload
                      disabled={!access.info}
                      onUploadingChange={setIsUploading}
                    />
                  </Form.Item>
                  <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                    <Form.Item<FestivalFormValues>
                      name="isPublished"
                      valuePropName="checked"
                      noStyle
                    >
                      <Switch id={PUBLISH_SWITCH_ID} disabled={!access.publish || isSaving} />
                    </Form.Item>
                    <label
                      htmlFor={PUBLISH_SWITCH_ID}
                      className={access.publish ? "cursor-pointer select-none" : "select-none"}
                    >
                      Công khai
                    </label>
                    {!access.publish && (
                      <span className="text-xs text-slate-500 dark:text-slate-400">
                        Cần quyền “Duyệt” để đổi.
                      </span>
                    )}
                  </div>
                </div>
              </div>
            </Section>

            <Section
              title={`Danh sách phim (${rows.length})`}
              className={`${FLEX_FILL} min-h-[180px]`}
              hint={
                <>
                  {access.films
                    ? "Kéo biểu tượng ⠿ (hoặc Space + phím mũi tên) để đổi thứ tự; thứ tự chỉ lưu khi bấm Lưu."
                    : "Cần quyền “Cấu hình” để sửa danh sách phim."}
                  {hiddenFilmCount > 0 && ` ${hiddenFilmCount} phim đang ẩn trong Liên hoan phim.`}
                  {invalidFilmCount > 0 &&
                    ` ${invalidFilmCount} phim có cảnh báo: phim không bị gỡ tự động, chỉ không hiện trên website.`}
                </>
              }
              extra={
                access.films && (
                  <Button icon={<Plus size={14} />} onClick={() => setIsPickerOpen(true)}>
                    Thêm phim
                  </Button>
                )
              }
            >
              <FestivalFilmTable
                rows={rows}
                editable={access.films && !isSaving}
                ineligible={ineligible}
                onChange={changeRows}
              />
            </Section>
          </Form>
        </Spin>
      )}
      {isPickerOpen && (
        <FestivalFilmPickerModal
          open={isPickerOpen}
          festivalId={festivalId}
          existingFilmIds={rows.map((row) => row.filmId)}
          onClose={() => setIsPickerOpen(false)}
          onAdd={addFilms}
        />
      )}
    </Modal>
  );
};

export default FestivalFormModal;
