// Tab "Cấu hình phụ thu vé" (Danh sách giá vé): một cấu hình duy nhất (TicketSurchargeConfig) gồm phụ thu loại ghế,
// phiên bản phim (theo nhóm ngày của Lịch áp giá) và phim dài. Backend tự cộng vào giá khi tạo suất chiếu; FE không
// tính giá. Chỉ lưu khi bấm "Lưu cấu hình" (kèm `version`, 409 nếu người khác vừa lưu). Quyền: ticket_prices.update.
// Badge "Đang bật/Đang tắt" = giá trị đã lưu trên backend; công tắc và các ô là bản nháp. Rời màn hình (đổi tab, Làm
// mới, menu/route khác) khi còn thay đổi chưa lưu → hộp thoại "Thay đổi chưa được lưu".
import { SaveOutlined, UndoOutlined } from "@ant-design/icons";
import {
  TICKET_SURCHARGE_CONFIG_CHANGED,
  TICKET_SURCHARGE_CONFIG_UNAVAILABLE
} from "@renderer/api/ticketSurchargeSettings.api";
import { usePricingVersions } from "@renderer/hooks/ticketPrices/usePricingVersions";
import {
  useTicketSurchargeSettings,
  useUpdateTicketSurchargeSettings
} from "@renderer/hooks/ticketPrices/useTicketSurchargeSettings";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorCode, getSafeApiErrorMessage } from "@renderer/lib/apiError";
import type { TicketSurchargeConfig, TicketSurchargeValues } from "@shared/types";
import {
  Alert,
  Button,
  Card,
  DatePicker,
  InputNumber,
  Modal,
  Skeleton,
  Switch,
  Tag,
  theme,
  Tooltip,
  Typography
} from "antd";
import dayjs from "dayjs";
import { InfoIcon } from "lucide-react";
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type MutableRefObject,
  type ReactNode
} from "react";
import { createPortal } from "react-dom";
import { useBlocker } from "react-router";
import {
  resolvePriceTables,
  surchargeDateHint,
  surchargeDateMismatchError
} from "../priceTables/priceTables";
import {
  coupleSurchargePerTicket,
  formatSurchargeDate,
  formatSurchargeValue,
  formatVnd,
  getChangedSurchargeFields,
  getSurchargeErrors,
  LONG_FILM_MIN_DURATION_MAX,
  LONG_FILM_MIN_DURATION_MIN,
  SURCHARGE_FIELD_LABELS,
  SURCHARGE_MAX_AMOUNT,
  type SurchargeDraft,
  toSurchargeDraft,
  toSurchargeUpdateDto
} from "./surchargeSettings";

const { Text } = Typography;

export const ENABLE_SURCHARGE_WARNING =
  "Phụ thu chỉ cộng cho suất chiếu từ ngày bắt đầu áp dụng, cùng ngày áp dụng bảng giá mới. Đảm bảo bảng giá mới đã nhập đủ giá vé cơ bản (chưa gồm phụ thu) trước khi kích hoạt.";

// Tắt không làm hệ thống quay về giá cũ: suất chiếu thuộc bảng giá mới bị chặn xác nhận giá (backend), không tính thiếu
// phụ thu.
export const DISABLE_SURCHARGE_WARNING =
  "Khi tắt, suất chiếu thuộc bảng giá mới sẽ bị chặn xác nhận giá (không dùng giá cơ bản thiếu phụ thu, không tự quay về giá cũ). Suất chiếu đã xác nhận giá không thay đổi.";

/** Thông báo phạm vi áp dụng của ngày bắt đầu áp dụng phụ thu. */
export const effectiveFromMessage = (date: string) =>
  `Áp dụng cho các suất chiếu từ ngày ${formatSurchargeDate(date)}. Không ảnh hưởng đến các suất chiếu đã xác nhận giá.`;

export const UNSAVED_CHANGES_WARNING =
  "Có thay đổi chưa lưu. Nhấn Lưu cấu hình để áp dụng thay đổi.";
export const LEAVE_CONFIRM_TITLE = "Thay đổi chưa được lưu";
export const LEAVE_CONFIRM_CONTENT =
  "Bạn có thay đổi cấu hình phụ thu vé chưa được lưu. Bạn muốn lưu cấu hình trước khi rời khỏi màn hình không?";

/**
 * Trang cha gọi trước khi rời tab (đổi tab, Làm mới): chạy `proceed` ngay nếu không có thay đổi chưa lưu, ngược lại
 * hỏi người dùng và chỉ chạy `proceed` khi họ chọn "Không lưu" hoặc "Lưu và tiếp tục" lưu thành công.
 */
export type SurchargeLeaveGuard = (proceed: () => void) => void;

type NumberField = Exclude<keyof TicketSurchargeValues, "isEnabled">;

type LeaveRequest = { proceed: () => void; stay?: () => void };

type AmountInputProps = {
  field: NumberField;
  value: number | null;
  unit: string;
  disabled: boolean;
  error?: string;
  onChange: (field: NumberField, value: number | null) => void;
  max?: number;
  min?: number;
  step?: number;
  money?: boolean;
};

const AmountInput = ({
  field,
  value,
  unit,
  disabled,
  error,
  onChange,
  max = SURCHARGE_MAX_AMOUNT,
  min = 0,
  step = 1000,
  money = true
}: AmountInputProps) => (
  <div className="flex flex-col gap-1">
    <InputNumber<number>
      className="w-full!"
      min={min}
      max={max}
      step={step}
      precision={0}
      value={value}
      status={error ? "error" : undefined}
      aria-label={SURCHARGE_FIELD_LABELS[field]}
      data-testid={`surcharge-${field}`}
      disabled={disabled}
      suffix={unit}
      formatter={(input) =>
        input === undefined || input === null || `${input}` === ""
          ? ""
          : money
            ? Number(input).toLocaleString("vi-VN")
            : `${input}`
      }
      parser={(input) =>
        input ? Number(String(input).replace(/[^\d]/g, "")) : (null as unknown as number)
      }
      onChange={(next) => onChange(field, typeof next === "number" ? next : null)}
    />
    {error && (
      <Text type="danger" className="text-xs" data-testid={`surcharge-${field}-error`}>
        {error}
      </Text>
    )}
  </div>
);

const Row = ({
  label,
  hint,
  children
}: {
  label: ReactNode;
  hint?: ReactNode;
  children: ReactNode;
}) => (
  <div className="grid grid-cols-[minmax(110px,1fr)_minmax(170px,1.3fr)] items-start gap-3">
    <div className="flex flex-col pt-1">
      <span className="font-medium">{label}</span>
      {hint && (
        <Text type="secondary" className="text-xs">
          {hint}
        </Text>
      )}
    </div>
    {children}
  </div>
);

const ChangeList = ({ saved, draft }: { saved: TicketSurchargeConfig; draft: SurchargeDraft }) => (
  <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="surcharge-change-list">
    {getChangedSurchargeFields(saved, draft).map((field) => (
      <li key={field}>
        {SURCHARGE_FIELD_LABELS[field]}: {formatSurchargeValue(field, saved[field])} →{" "}
        <strong>{formatSurchargeValue(field, draft[field])}</strong>
      </li>
    ))}
  </ul>
);

type TicketSurchargeTabProps = {
  canUpdate: boolean;
  /** Trang cha đặt guard vào đây để chặn đổi tab / Làm mới khi còn thay đổi chưa lưu. */
  leaveGuardRef?: MutableRefObject<SurchargeLeaveGuard | null>;
  /**
   * Chỗ trên header trang (bên phải nút Làm mới) để đặt "Khôi phục dữ liệu đã lưu" và "Lưu cấu hình". Không truyền
   * (test riêng tab) → hai nút nằm ngay đầu tab.
   */
  actionsContainer?: HTMLElement | null;
};

const UnsavedChangesModal = ({
  open,
  saving,
  onStay,
  onDiscard,
  onSave
}: {
  open: boolean;
  saving: boolean;
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) => (
  <Modal
    open={open}
    title={LEAVE_CONFIRM_TITLE}
    onCancel={saving ? undefined : onStay}
    closable={!saving}
    maskClosable={false}
    destroyOnHidden
    footer={[
      <Button key="stay" onClick={onStay} disabled={saving}>
        Tiếp tục chỉnh sửa
      </Button>,
      <Button key="discard" danger onClick={onDiscard} disabled={saving}>
        Không lưu
      </Button>,
      <Button key="save" type="primary" icon={<SaveOutlined />} loading={saving} onClick={onSave}>
        Lưu và tiếp tục
      </Button>
    ]}
  >
    <Text>{LEAVE_CONFIRM_CONTENT}</Text>
  </Modal>
);

const TicketSurchargeTab = ({
  canUpdate,
  leaveGuardRef,
  actionsContainer
}: TicketSurchargeTabProps) => {
  const { token } = theme.useToken();
  const { message, modal } = useAntdApp();
  const { data: config, isLoading, error, refetch } = useTicketSurchargeSettings();
  const updateConfig = useUpdateTicketSurchargeSettings();
  const [draft, setDraft] = useState<SurchargeDraft | null>(null);
  const loadedVersion = useRef<number | null>(null);
  // Backend có ngày bắt đầu áp dụng (20261215_04): đọc các bảng giá để liên kết ngày phụ thu với bảng giá cơ chế mới.
  const supportsEffectiveFrom = config?.effectiveFrom !== undefined;
  const pricingVersions = usePricingVersions(supportsEffectiveFrom);

  // Nạp bản nháp khi có cấu hình mới (lần đầu, sau khi lưu, sau khi tải lại vì 409); không ghi đè khi chỉ refetch.
  useEffect(() => {
    if (!config || loadedVersion.current === config.version) return;
    loadedVersion.current = config.version;
    setDraft(toSurchargeDraft(config));
  }, [config]);

  const changedFields = useMemo(
    () => (config && draft ? getChangedSurchargeFields(config, draft) : []),
    [config, draft]
  );
  const priceTables = useMemo(
    () => resolvePriceTables(pricingVersions.data?.versions),
    [pricingVersions.data]
  );
  // Ngày bắt đầu áp dụng phụ thu phải trùng ngày áp dụng của bảng giá mới (một mốc chung cho chính sách giá mới).
  const errors = useMemo(() => {
    if (!draft) return {};
    const result = getSurchargeErrors(draft);
    const mismatch = pricingVersions.data
      ? surchargeDateMismatchError({
          isEnabled: draft.isEnabled,
          effectiveFrom: draft.effectiveFrom ?? null,
          tables: priceTables
        })
      : null;
    if (mismatch && !result.effectiveFrom) result.effectiveFrom = mismatch;
    return result;
  }, [draft, pricingVersions.data, priceTables]);
  const isDirty = changedFields.length > 0;
  const hasErrors = Object.keys(errors).length > 0;
  const isReadOnly = !canUpdate || updateConfig.isPending;
  const [leaveRequest, setLeaveRequest] = useState<LeaveRequest | null>(null);
  const [isLeaveSaving, setIsLeaveSaving] = useState(false);
  const isDirtyRef = useRef(isDirty);
  useLayoutEffect(() => {
    isDirtyRef.current = isDirty;
  }, [isDirty]);

  // Menu khác / điều hướng route khác (cơ chế useBlocker như trang sửa bài viết).
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && currentLocation.pathname !== nextLocation.pathname
  );
  useEffect(() => {
    if (blocker.state !== "blocked") return;
    setLeaveRequest(
      (previous) => previous ?? { proceed: () => blocker.proceed(), stay: () => blocker.reset() }
    );
  }, [blocker]);

  // Đổi tab / Làm mới của trang cha.
  const guard = useCallback<SurchargeLeaveGuard>((proceed) => {
    if (!isDirtyRef.current) {
      proceed();
      return;
    }
    setLeaveRequest({ proceed });
  }, []);
  useEffect(() => {
    if (!leaveGuardRef) return undefined;
    leaveGuardRef.current = guard;
    return () => {
      if (leaveGuardRef.current === guard) leaveGuardRef.current = null;
    };
  }, [guard, leaveGuardRef]);

  if (error) {
    const unavailable = getApiErrorCode(error) === TICKET_SURCHARGE_CONFIG_UNAVAILABLE;
    return (
      <Alert
        type="error"
        showIcon
        title="Không đọc được cấu hình phụ thu vé"
        description={
          unavailable
            ? "Máy chủ trả lỗi TICKET_SURCHARGE_CONFIG_UNAVAILABLE: chưa có bảng hoặc bản ghi cấu hình (migration 20261214_01). Liên hệ quản trị viên hệ thống."
            : getSafeApiErrorMessage(error, "Không tải được cấu hình phụ thu vé")
        }
        action={
          <Button size="small" onClick={() => refetch()}>
            Thử lại
          </Button>
        }
      />
    );
  }
  if (isLoading || !config || !draft) return <Skeleton active />;

  const setField = (field: NumberField, value: number | null) =>
    setDraft((previous) => (previous ? { ...previous, [field]: value } : previous));

  // Chỉ đổi bản nháp: không gọi API, không đổi badge trạng thái đã lưu (cảnh báo hiện ngay dưới công tắc).
  const toggleEnabled = (next: boolean) =>
    setDraft((previous) => (previous ? { ...previous, isEnabled: next } : previous));

  const setEffectiveFrom = (next: string | null) =>
    setDraft((previous) => (previous ? { ...previous, effectiveFrom: next } : previous));

  const reset = () => setDraft(toSurchargeDraft(config));

  /** true chỉ khi backend lưu thành công; lỗi giữ nguyên bản nháp (409: tải lại bản mới như trước). */
  const save = async (): Promise<boolean> => {
    try {
      await updateConfig.mutateAsync(toSurchargeUpdateDto(draft, config.version));
      message.success(
        "Đã lưu cấu hình phụ thu vé. Áp dụng cho suất chiếu tạo hoặc sửa giá từ bây giờ."
      );
      return true;
    } catch (saveError) {
      if (getApiErrorCode(saveError) === TICKET_SURCHARGE_CONFIG_CHANGED) {
        message.warning(
          "Cấu hình vừa được người khác lưu. Đã tải lại cấu hình mới, vui lòng kiểm tra rồi lưu lại."
        );
        loadedVersion.current = null;
        refetch();
        return false;
      }
      message.error(getSafeApiErrorMessage(saveError, "Lưu cấu hình phụ thu vé thất bại"));
      return false;
    }
  };

  const stayOnPage = () => {
    leaveRequest?.stay?.();
    setLeaveRequest(null);
  };

  const discardAndLeave = () => {
    const request = leaveRequest;
    setDraft(toSurchargeDraft(config));
    isDirtyRef.current = false;
    setLeaveRequest(null);
    request?.proceed();
  };

  const saveAndLeave = async () => {
    const request = leaveRequest;
    if (!request) return;
    if (!canUpdate || hasErrors) {
      message.error(
        hasErrors
          ? "Sửa các ô đang báo lỗi trước khi lưu."
          : "Bạn không có quyền lưu cấu hình phụ thu vé."
      );
      stayOnPage();
      return;
    }
    setIsLeaveSaving(true);
    const saved = await save();
    setIsLeaveSaving(false);
    if (!saved) {
      stayOnPage();
      return;
    }
    isDirtyRef.current = false;
    setLeaveRequest(null);
    request.proceed();
  };

  const confirmSave = () =>
    modal.confirm({
      title: "Lưu cấu hình phụ thu vé?",
      width: 520,
      content: (
        <div className="flex flex-col gap-2">
          <ChangeList saved={config} draft={draft} />
          {draft.isEnabled !== config.isEnabled && (
            <Alert
              type="warning"
              title={draft.isEnabled ? ENABLE_SURCHARGE_WARNING : DISABLE_SURCHARGE_WARNING}
              data-testid="surcharge-save-switch-warning"
            />
          )}
          <Text type="secondary">
            Chỉ áp dụng cho suất chiếu tạo hoặc sửa giá sau khi lưu. Suất chiếu và đơn hàng đã có
            giữ nguyên giá.
          </Text>
        </div>
      ),
      okText: "Lưu",
      cancelText: "Hủy",
      onOk: save
    });

  const actions = (
    <div className="flex items-center gap-2" data-testid="surcharge-actions">
      <Button icon={<UndoOutlined />} onClick={reset} disabled={!isDirty || updateConfig.isPending}>
        Khôi phục dữ liệu đã lưu
      </Button>
      <Tooltip title={hasErrors ? "Sửa các ô đang báo lỗi trước khi lưu" : undefined}>
        <Button
          type="primary"
          icon={<SaveOutlined />}
          onClick={confirmSave}
          disabled={!canUpdate || !isDirty || hasErrors}
          loading={updateConfig.isPending}
          data-testid="surcharge-save"
        >
          Lưu cấu hình
        </Button>
      </Tooltip>
    </div>
  );

  const couplePerTicket = coupleSurchargePerTicket(draft.coupleSeatSurcharge);
  const isTurningOn = draft.isEnabled && !config.isEnabled;
  const isTurningOff = !draft.isEnabled && config.isEnabled;
  const versionHint = pricingVersions.data
    ? surchargeDateHint({
        isEnabled: draft.isEnabled,
        effectiveFrom: draft.effectiveFrom ?? null,
        tables: priceTables
      })
    : null;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="ticket-surcharge-tab">
      {actionsContainer ? (
        createPortal(actions, actionsContainer)
      ) : (
        <div className="flex justify-end">{actions}</div>
      )}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto pb-2">
        <Card size="small" data-testid="surcharge-main-card">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex flex-wrap items-center gap-2">
                <Text strong>Tự động cộng phụ thu khi tạo suất chiếu</Text>
                <Tag
                  color={config.isEnabled ? "green" : "default"}
                  data-testid="surcharge-saved-state"
                >
                  {config.isEnabled ? "Đang bật" : "Đang tắt"}
                </Tag>
                {isDirty && <Tag color="orange">Chưa lưu</Tag>}
              </div>
              <Text type="secondary" className="text-xs">
                Giá vé cuối cùng = Giá vé cơ bản (Giá vé thường) + Phụ thu loại ghế + Phụ thu phiên
                bản phim + Phụ thu phim dài
              </Text>
            </div>
            <div className="flex items-center gap-2">
              <Text>{draft.isEnabled ? "Bật" : "Tắt"}</Text>
              <Switch
                checked={draft.isEnabled}
                disabled={isReadOnly}
                aria-label="Bật/tắt tự động cộng phụ thu"
                data-testid="surcharge-enabled-switch"
                onChange={toggleEnabled}
              />
            </div>
          </div>
          {draft.effectiveFrom !== undefined && (
            <div
              className="mt-3 flex flex-wrap items-center gap-3"
              data-testid="surcharge-effective-from-row"
            >
              <Text strong>Ngày bắt đầu áp dụng</Text>
              <DatePicker
                format="DD/MM/YYYY"
                placeholder="Chọn ngày chiếu"
                value={draft.effectiveFrom ? dayjs(draft.effectiveFrom) : null}
                status={errors.effectiveFrom ? "error" : undefined}
                disabled={isReadOnly}
                allowClear={!draft.isEnabled}
                aria-label="Ngày bắt đầu áp dụng"
                data-testid="surcharge-effective-from"
                onChange={(day) => setEffectiveFrom(day ? day.format("YYYY-MM-DD") : null)}
              />
              <Text type="secondary" className="text-xs">
                Ngày suất chiếu, không phải ngày tạo suất hay ngày bán vé.
              </Text>
              {errors.effectiveFrom && (
                <Text type="danger" className="text-xs" data-testid="surcharge-effectiveFrom-error">
                  {errors.effectiveFrom}
                </Text>
              )}
            </div>
          )}
          {draft.effectiveFrom && (
            <Alert
              className="mt-3"
              type="info"
              showIcon
              data-testid="surcharge-effective-message"
              title={effectiveFromMessage(draft.effectiveFrom)}
            />
          )}
          {versionHint && (
            <Alert
              className="mt-3"
              type={versionHint.type}
              showIcon
              data-testid="surcharge-version-hint"
              title={versionHint.message}
              action={
                versionHint.suggest && !isReadOnly ? (
                  <Button
                    size="small"
                    onClick={() => setEffectiveFrom(versionHint.suggest ?? null)}
                  >
                    Dùng ngày {formatSurchargeDate(versionHint.suggest)}
                  </Button>
                ) : undefined
              }
            />
          )}
          {isDirty && (
            <Alert
              className="mt-3"
              type="warning"
              showIcon
              title={UNSAVED_CHANGES_WARNING}
              data-testid="surcharge-unsaved-warning"
            />
          )}
          {isTurningOn && (
            <Alert
              className="mt-3"
              type="warning"
              showIcon
              title={ENABLE_SURCHARGE_WARNING}
              data-testid="surcharge-enable-warning"
            />
          )}
          {isTurningOff && (
            <Alert
              className="mt-3"
              type="warning"
              showIcon
              title={DISABLE_SURCHARGE_WARNING}
              data-testid="surcharge-disable-warning"
            />
          )}
          {!config.isEnabled && !isTurningOn && (
            <Alert
              className="mt-3"
              type="info"
              showIcon
              title="Đang tắt: suất chiếu mới tính giá theo Giá vé thường, không cộng phụ thu. Các mức phụ thu dưới đây chỉ áp dụng khi bật."
            />
          )}
        </Card>

        <div className="grid grid-cols-1 gap-3 xl:grid-cols-3">
          <Card size="small" title="Phụ thu loại ghế">
            <div className="flex flex-col gap-3">
              <Row label="Ghế thường">
                <AmountInput
                  field="normalSeatSurcharge"
                  value={draft.normalSeatSurcharge}
                  unit="đ/vé"
                  disabled={isReadOnly}
                  error={errors.normalSeatSurcharge}
                  onChange={setField}
                />
              </Row>
              <Row label="Ghế VIP">
                <AmountInput
                  field="vipSeatSurcharge"
                  value={draft.vipSeatSurcharge}
                  unit="đ/vé"
                  disabled={isReadOnly}
                  error={errors.vipSeatSurcharge}
                  onChange={setField}
                />
              </Row>
              <Row
                label="Ghế đôi"
                hint={
                  couplePerTicket === null
                    ? "Một cặp gồm 2 vé"
                    : `Một cặp gồm 2 vé (${formatVnd(couplePerTicket)}/vé)`
                }
              >
                <AmountInput
                  field="coupleSeatSurcharge"
                  value={draft.coupleSeatSurcharge}
                  unit="đ/cặp"
                  disabled={isReadOnly}
                  error={errors.coupleSeatSurcharge}
                  onChange={setField}
                />
              </Row>
            </div>
          </Card>

          <Card size="small" title="Phụ thu phiên bản phim">
            <div className="flex flex-col gap-3">
              <div
                className="grid grid-cols-[70px_1fr_1fr] items-center gap-x-3 gap-y-2"
                role="table"
                aria-label="Phụ thu phiên bản phim"
              >
                <Text type="secondary" role="columnheader">
                  Phiên bản
                </Text>
                <Text type="secondary" role="columnheader">
                  Ngày thường
                </Text>
                <Text type="secondary" role="columnheader">
                  Cuối tuần/Ngày lễ
                </Text>
                <span className="font-medium">2D</span>
                <InputNumber
                  className="w-full!"
                  value={0}
                  disabled
                  suffix="đ/vé"
                  aria-label="2D ngày thường"
                />
                <InputNumber
                  className="w-full!"
                  value={0}
                  disabled
                  suffix="đ/vé"
                  aria-label="2D cuối tuần/ngày lễ"
                />
                <span className="self-start pt-1 font-medium">3D</span>
                <AmountInput
                  field="normal3DSurcharge"
                  value={draft.normal3DSurcharge}
                  unit="đ/vé"
                  disabled={isReadOnly}
                  error={errors.normal3DSurcharge}
                  onChange={setField}
                />
                <AmountInput
                  field="holiday3DSurcharge"
                  value={draft.holiday3DSurcharge}
                  unit="đ/vé"
                  disabled={isReadOnly}
                  error={errors.holiday3DSurcharge}
                  onChange={setField}
                />
              </div>
              <Text type="secondary" className="text-xs">
                Loại ngày được xác định tự động theo Lịch áp giá. Phiên bản khác 3D (2D, 4D…) không
                cộng phụ thu phiên bản.
              </Text>
            </div>
          </Card>

          <Card size="small" title="Phụ thu phim dài">
            <div className="flex flex-col gap-3">
              <Row label="Thời lượng phim từ">
                <AmountInput
                  field="longFilmMinDuration"
                  value={draft.longFilmMinDuration}
                  unit="phút"
                  min={LONG_FILM_MIN_DURATION_MIN}
                  max={LONG_FILM_MIN_DURATION_MAX}
                  step={1}
                  money={false}
                  disabled={isReadOnly}
                  error={errors.longFilmMinDuration}
                  onChange={setField}
                />
              </Row>
              <Row label="Mức phụ thu">
                <AmountInput
                  field="longFilmSurcharge"
                  value={draft.longFilmSurcharge}
                  unit="đ/vé"
                  disabled={isReadOnly}
                  error={errors.longFilmSurcharge}
                  onChange={setField}
                />
              </Row>
              <div
                className="flex items-start gap-2 rounded-md p-2 text-xs"
                style={{ background: token.colorFillAlter, color: token.colorTextSecondary }}
                data-testid="surcharge-long-film-example"
              >
                <InfoIcon className="mt-0.5 size-3.5 shrink-0" />
                <span>
                  {draft.longFilmMinDuration && !errors.longFilmMinDuration
                    ? `Phim có thời lượng từ ${draft.longFilmMinDuration} phút trở lên cộng ${formatVnd(draft.longFilmSurcharge)}/vé; phim ${draft.longFilmMinDuration - 1} phút không cộng.`
                    : "Nhập thời lượng tối thiểu của phim dài."}{" "}
                  Thời lượng lấy từ thông tin phim, không nhập phụ thu riêng từng phim.
                </span>
              </div>
            </div>
          </Card>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-end gap-3 pb-3">
        {!canUpdate && (
          <Text type="secondary" className="mr-auto">
            Bạn chỉ có quyền xem cấu hình này.
          </Text>
        )}
        <Text type="secondary" className="text-right" data-testid="surcharge-last-update">
          Cập nhật lần cuối: {config.updatedUser} ·{" "}
          {dayjs(config.updatedOnUtc).format("DD/MM/YYYY HH:mm")}
        </Text>
      </div>

      <UnsavedChangesModal
        open={leaveRequest !== null}
        saving={isLeaveSaving}
        onStay={stayOnPage}
        onDiscard={discardAndLeave}
        onSave={saveAndLeave}
      />
    </div>
  );
};

export default TicketSurchargeTab;
