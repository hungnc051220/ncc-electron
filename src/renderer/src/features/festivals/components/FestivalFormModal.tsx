import type { UploadRequestOption } from "@rc-component/upload/lib/interface";
import {
  useCreateFestival,
  useUpdateFestival
} from "@renderer/hooks/festivals/useFestivalMutations";
import { useFestivalDetail } from "@renderer/hooks/festivals/useFestivals";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { useUploadImage } from "@renderer/hooks/useUploadImage";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import type { FestivalDetail, FestivalFilmOption, FestivalIneligibleFilm } from "@shared/types";
import {
  Alert,
  Button,
  DatePicker,
  Form,
  Image,
  Input,
  InputNumber,
  Modal,
  Spin,
  Switch,
  Tag,
  Upload
} from "antd";
import { CalendarRange, ImageUp, Plus } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import {
  appendFilmRows,
  classifyFestivalError,
  DAY_FORMAT,
  DISPLAY_DAY_FORMAT,
  DISPLAY_STATUS_COLOR,
  DISPLAY_STATUS_LABEL,
  FESTIVAL_BANNER_URL_MAX_LENGTH,
  FESTIVAL_DISPLAY_ORDER_MAX,
  FESTIVAL_NAME_MAX_LENGTH,
  filmDisplayName,
  getFestivalErrorMessage,
  getIneligibleReasonLabel,
  isHttpsUrl,
  parseDay,
  previewDisplayStatus,
  resolveFormAccess,
  runWithImpactConfirmation,
  toFilmRows,
  toSaveFestivalDto,
  validateFestivalInput,
  vietnamToday,
  type FestivalError,
  type FestivalFilmRow,
  type FestivalFormValues,
  type FestivalPermissions
} from "../festival.utils";
import { useFestivalImpactConfirm } from "../useFestivalImpactConfirm";
import FestivalFilmPickerModal from "./FestivalFilmPickerModal";
import FestivalFilmTable from "./FestivalFilmTable";

const { RangePicker } = DatePicker;

const EMPTY_VALUES: FestivalFormValues = {
  name: "",
  description: "",
  bannerUrl: "",
  eventDays: null,
  displayDays: null,
  isPublished: false,
  displayOrder: 0
};

const toFormValues = (festival: FestivalDetail): FestivalFormValues => ({
  name: festival.name,
  description: festival.description ?? "",
  bannerUrl: festival.bannerUrl ?? "",
  eventDays: [parseDay(festival.startDate), parseDay(festival.endDate)],
  displayDays: [parseDay(festival.displayFrom), parseDay(festival.displayTo)],
  isPublished: festival.isPublished,
  displayOrder: festival.displayOrder
});

const MODAL_CLASS_NAMES = {
  wrapper: "py-4",
  container: "overflow-hidden p-0!",
  header:
    "mb-0! border-b border-slate-200 px-5 py-3 dark:border-app-border dark:bg-app-bg-container",
  body: "max-h-[calc(100vh-144px)] overflow-y-auto px-5! py-4! dark:bg-app-bg-container",
  footer:
    "mt-0! border-t border-slate-200 px-5 py-2.5 dark:border-app-border dark:bg-app-bg-container"
};

const Section = ({
  title,
  hint,
  extra,
  children
}: {
  title: string;
  hint?: ReactNode;
  extra?: ReactNode;
  children: ReactNode;
}) => (
  <section
    aria-label={title}
    className="min-w-0 rounded-lg border border-slate-200 px-4 pt-3 pb-1 dark:border-app-border"
  >
    <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="m-0 text-sm font-semibold">{title}</h3>
        {hint && <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</div>}
      </div>
      {extra}
    </div>
    {children}
  </section>
);

const ACCEPTED_BANNER_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MAX_BANNER_SIZE = 5 * 1024 * 1024;

interface FestivalFormModalProps {
  open: boolean;
  /** `null` = tạo mới. */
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
  const uploadImage = useUploadImage();
  const [rows, setRows] = useState<FestivalFilmRow[]>([]);
  const [version, setVersion] = useState<number | null>(null);
  const [ineligible, setIneligible] = useState<FestivalIneligibleFilm[]>([]);
  const [saveError, setSaveError] = useState<FestivalError | null>(null);
  const [isPickerOpen, setIsPickerOpen] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const [isReloading, setIsReloading] = useState(false);
  const loadedRef = useRef(false);
  const isSaving = createFestival.isPending || updateFestival.isPending;

  const bannerUrl = Form.useWatch("bannerUrl", form) as string | undefined;
  const isPublished = Form.useWatch("isPublished", form) as boolean | undefined;
  const displayDays = Form.useWatch("displayDays", form) as FestivalFormValues["displayDays"];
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

  // Chỉ nạp dữ liệu một lần mỗi lần mở: lần tải lại sau 409 do người dùng chủ động bấm, không ghi đè thay đổi.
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
      content: "Các thay đổi trên form và danh sách phim sẽ không được lưu.",
      okText: "Bỏ thay đổi",
      okButtonProps: { danger: true },
      cancelText: "Tiếp tục sửa",
      onOk: onClose
    });
  };

  const handleUpload = async ({ file, onSuccess, onError }: UploadRequestOption) => {
    try {
      if (!(file instanceof File)) throw new Error("File không hợp lệ");
      const url = await uploadImage.mutateAsync(file);
      onSuccess?.(url);
      form.setFieldValue("bannerUrl", url);
      void form.validateFields(["bannerUrl"]);
      setIsDirty(true);
    } catch (error) {
      message.error(getApiErrorMessage(error, "Tải ảnh banner thất bại"));
      onError?.(error as Error);
    }
  };

  const beforeUpload = (file: File) => {
    if (!ACCEPTED_BANNER_TYPES.includes(file.type)) {
      message.error("Ảnh banner phải là JPG, PNG hoặc WebP");
      return Upload.LIST_IGNORE;
    }
    if (file.size > MAX_BANNER_SIZE) {
      message.error("Ảnh banner phải nhỏ hơn 5 MB");
      return Upload.LIST_IGNORE;
    }
    return true;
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

  const handleFinish = async (values: FestivalFormValues) => {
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

  const copyEventDays = () => {
    if (!eventDays) return;
    form.setFieldValue("displayDays", eventDays);
    void form.validateFields(["displayDays"]);
    setIsDirty(true);
  };

  const statusPreview = previewDisplayStatus(
    {
      isPublished: !!isPublished,
      displayFrom: displayDays?.[0]?.format(DAY_FORMAT),
      displayTo: displayDays?.[1]?.format(DAY_FORMAT)
    },
    vietnamToday()
  );

  const title = isCreate
    ? "Thêm Liên hoan phim"
    : isReadOnly
      ? `Chi tiết Liên hoan phim #${festivalId}`
      : `Sửa Liên hoan phim #${festivalId}`;
  const isLoading = !isCreate && !loadedRef.current && detail.isFetching;
  const loadError = !isCreate && !loadedRef.current && detail.isError;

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
        <div className="flex justify-end gap-2">
          <Button onClick={requestClose} disabled={isSaving}>
            {isReadOnly ? "Đóng" : "Hủy"}
          </Button>
          {!isReadOnly && (
            <Button
              type="primary"
              loading={isSaving}
              disabled={uploadImage.isPending || isLoading || !!loadError || isReloading}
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
        <Spin spinning={isLoading || isReloading}>
          <Form<FestivalFormValues>
            form={form}
            layout="vertical"
            requiredMark
            disabled={isSaving}
            initialValues={EMPTY_VALUES}
            onFinish={handleFinish}
            onValuesChange={() => setIsDirty(true)}
            scrollToFirstError
          >
            {isReadOnly && (
              <Alert
                className="mb-3!"
                type="info"
                showIcon
                title="Bạn chỉ có quyền xem Liên hoan phim này."
              />
            )}
            {saveError?.kind === "changed" && (
              <Alert
                className="mb-3!"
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
                className="mb-3!"
                type="error"
                showIcon
                title={saveError.message}
                description={
                  <ul className="m-0 pl-5">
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
              <Alert className="mb-3!" type="error" showIcon title={saveError.message} />
            )}

            <div className="grid gap-4 xl:grid-cols-2">
              <Section title="Thông tin sự kiện">
                <Form.Item<FestivalFormValues>
                  name="name"
                  label="Tên Liên hoan phim"
                  className="mb-3!"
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
                    disabled={!access.info || isSaving}
                  />
                </Form.Item>
                <Form.Item<FestivalFormValues> name="description" label="Mô tả" className="mb-3!">
                  <Input.TextArea
                    placeholder="Giới thiệu ngắn về Liên hoan phim"
                    autoSize={{ minRows: 2, maxRows: 5 }}
                    disabled={!access.info || isSaving}
                  />
                </Form.Item>
                <Form.Item<FestivalFormValues>
                  label="Ảnh banner"
                  className="mb-3!"
                  extra="Tải ảnh lên hoặc dán đường dẫn ảnh bắt đầu bằng https://"
                >
                  <div className="flex flex-col gap-2">
                    <div className="flex gap-2">
                      <Form.Item<FestivalFormValues>
                        name="bannerUrl"
                        noStyle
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
                        <Input
                          aria-label="Đường dẫn ảnh banner"
                          placeholder="https://..."
                          allowClear
                          disabled={!access.info || isSaving}
                        />
                      </Form.Item>
                      {access.info && (
                        <Upload
                          showUploadList={false}
                          accept={ACCEPTED_BANNER_TYPES.join(",")}
                          customRequest={handleUpload}
                          beforeUpload={beforeUpload}
                        >
                          <Button icon={<ImageUp size={14} />} loading={uploadImage.isPending}>
                            Tải ảnh
                          </Button>
                        </Upload>
                      )}
                    </div>
                    {bannerUrl && isHttpsUrl(bannerUrl) && (
                      <div className="flex h-24 items-center justify-center overflow-hidden rounded border border-slate-200 bg-slate-50 dark:border-app-border dark:bg-slate-900">
                        <Image
                          src={bannerUrl}
                          alt="Ảnh banner Liên hoan phim"
                          rootClassName="h-full"
                          className="h-full! w-auto! max-w-full object-contain"
                        />
                      </div>
                    )}
                  </div>
                </Form.Item>
                <Form.Item<FestivalFormValues>
                  name="eventDays"
                  label="Ngày diễn ra (bắt đầu – kết thúc)"
                  className="mb-3!"
                  rules={[{ required: true, message: "Chọn ngày bắt đầu và kết thúc" }]}
                  extra="Thời gian tổ chức sự kiện; không quyết định việc hiện trên website."
                >
                  <RangePicker
                    className="w-full"
                    format={DISPLAY_DAY_FORMAT}
                    placeholder={["Ngày bắt đầu", "Ngày kết thúc"]}
                    disabled={!access.info || isSaving}
                  />
                </Form.Item>
              </Section>

              <Section title="Hiển thị trên website">
                <Alert
                  className="mb-3!"
                  type="info"
                  showIcon
                  title="Website tự hiện/ẩn theo ngày hiển thị (giờ Việt Nam)"
                  description="Khi đã bật Công khai, Liên hoan phim hiện trên trang /festivals từ 00:00 ngày bắt đầu đến hết 23:59:59 ngày kết thúc hiển thị, không cần bật/tắt thủ công. Phim trong Liên hoan phim vẫn hiện trên /festivals kể cả khi chưa có lịch chiếu (hiện nhãn “Chưa có lịch”)."
                />
                <Form.Item<FestivalFormValues>
                  label="Ngày hiển thị (bắt đầu – kết thúc)"
                  required
                  className="mb-3!"
                >
                  <div className="flex flex-wrap gap-2">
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
                        disabled={!access.info || isSaving}
                        aria-label="Ngày hiển thị"
                      />
                    </Form.Item>
                    {access.info && (
                      <Button
                        icon={<CalendarRange size={14} />}
                        disabled={!eventDays || isSaving}
                        onClick={copyEventDays}
                      >
                        Theo ngày diễn ra
                      </Button>
                    )}
                  </div>
                </Form.Item>
                <div className="grid grid-cols-2 gap-x-4">
                  <Form.Item<FestivalFormValues>
                    name="isPublished"
                    label="Công khai"
                    valuePropName="checked"
                    className="mb-3!"
                    extra={access.publish ? undefined : "Cần quyền “Duyệt” để đổi."}
                  >
                    <Switch
                      checkedChildren="Công khai"
                      unCheckedChildren="Chưa công khai"
                      disabled={!access.publish || isSaving}
                    />
                  </Form.Item>
                  <Form.Item<FestivalFormValues>
                    name="displayOrder"
                    label="Thứ tự hiển thị"
                    className="mb-3!"
                    extra="Số nhỏ hiện trước."
                    rules={[{ required: true, message: "Nhập thứ tự hiển thị" }]}
                  >
                    <InputNumber
                      className="w-full!"
                      min={0}
                      max={FESTIVAL_DISPLAY_ORDER_MAX}
                      precision={0}
                      disabled={!access.info || isSaving}
                    />
                  </Form.Item>
                </div>
                <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
                  <span className="text-slate-500 dark:text-slate-400">
                    Trạng thái sau khi lưu:
                  </span>
                  {statusPreview ? (
                    <Tag color={DISPLAY_STATUS_COLOR[statusPreview]}>
                      {DISPLAY_STATUS_LABEL[statusPreview]}
                    </Tag>
                  ) : (
                    <span>—</span>
                  )}
                </div>
              </Section>
            </div>

            <div className="mt-4">
              <Section
                title={`Danh sách phim (${rows.length})`}
                hint={
                  <>
                    Kéo biểu tượng ⠿ hoặc dùng nút mũi tên để đổi thứ tự.
                    {hiddenFilmCount > 0 &&
                      ` ${hiddenFilmCount} phim đang ẩn trong Liên hoan phim.`}
                    {invalidFilmCount > 0 &&
                      ` ${invalidFilmCount} phim có cảnh báo: phim không bị gỡ tự động, chỉ không hiện trên website.`}
                    {!access.films && " Cần quyền “Cấu hình” để sửa danh sách phim."}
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
                <div className="pb-3">
                  <FestivalFilmTable
                    rows={rows}
                    editable={access.films && !isSaving}
                    ineligible={ineligible}
                    onChange={changeRows}
                  />
                </div>
              </Section>
            </div>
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
