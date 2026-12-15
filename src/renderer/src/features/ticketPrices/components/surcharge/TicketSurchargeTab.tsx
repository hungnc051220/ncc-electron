// Tab "Cấu hình phụ thu vé" (Danh sách giá vé): một cấu hình duy nhất (TicketSurchargeConfig) gồm phụ thu loại ghế,
// phiên bản phim (theo nhóm ngày của Lịch áp giá) và phim dài. Backend tự cộng vào giá khi tạo suất chiếu; FE không
// tính giá. Chỉ lưu khi bấm "Lưu cấu hình" (kèm `version`, 409 nếu người khác vừa lưu). Quyền: ticket_prices.update.
import {
  TICKET_SURCHARGE_CONFIG_CHANGED,
  TICKET_SURCHARGE_CONFIG_UNAVAILABLE
} from "@renderer/api/ticketSurchargeSettings.api";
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
  InputNumber,
  Skeleton,
  Switch,
  Tag,
  theme,
  Tooltip,
  Typography
} from "antd";
import dayjs from "dayjs";
import { InfoIcon } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  coupleSurchargePerTicket,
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

const { Text, Title } = Typography;

export const ENABLE_SURCHARGE_WARNING =
  "Đảm bảo bảng giá vé thường đã được cấu hình thành giá vé cơ bản, chưa bao gồm phụ thu, trước khi kích hoạt.";

// Tắt = quay về cơ chế cũ (giá vé thường + giá cộng thêm đã lưu của phim). Sau khi NCC đã chuyển bảng giá vé thường
// thành giá vé cơ bản, tắt mà không khôi phục bảng giá cũ sẽ làm suất chiếu mới thiếu phụ thu.
export const DISABLE_SURCHARGE_WARNING =
  "Nếu bảng giá vé thường đã được chuyển thành giá vé cơ bản, sau khi tắt, suất chiếu tạo hoặc sửa giá mới chỉ còn giá vé cơ bản + giá cộng thêm cũ của phim, thiếu phụ thu loại ghế, 3D và phim dài. Chỉ tắt khi đã khôi phục bảng giá vé thường về giá đã bao gồm phụ thu.";

type NumberField = Exclude<keyof TicketSurchargeValues, "isEnabled">;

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
};

const TicketSurchargeTab = ({ canUpdate }: TicketSurchargeTabProps) => {
  const { token } = theme.useToken();
  const { message, modal } = useAntdApp();
  const { data: config, isLoading, error, refetch } = useTicketSurchargeSettings();
  const updateConfig = useUpdateTicketSurchargeSettings();
  const [draft, setDraft] = useState<SurchargeDraft | null>(null);
  const loadedVersion = useRef<number | null>(null);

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
  const errors = useMemo(() => (draft ? getSurchargeErrors(draft) : {}), [draft]);
  const isDirty = changedFields.length > 0;
  const hasErrors = Object.keys(errors).length > 0;
  const isReadOnly = !canUpdate || updateConfig.isPending;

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

  const toggleEnabled = (next: boolean) =>
    modal.confirm({
      title: next ? "Bật tự động cộng phụ thu?" : "Tắt tự động cộng phụ thu?",
      width: 520,
      content: next ? (
        <Alert type="warning" showIcon title={ENABLE_SURCHARGE_WARNING} />
      ) : (
        <div className="flex flex-col gap-2">
          <Text>
            Suất chiếu tạo hoặc sửa giá sau khi lưu sẽ tính theo cơ chế cũ (giá vé thường + giá cộng
            thêm đã lưu của phim), không cộng các phụ thu ở đây. Suất chiếu đã tạo giữ nguyên giá.
          </Text>
          <Alert type="warning" showIcon title={DISABLE_SURCHARGE_WARNING} />
        </div>
      ),
      okText: next ? "Bật" : "Tắt",
      cancelText: "Hủy",
      onOk: () => setDraft((previous) => (previous ? { ...previous, isEnabled: next } : previous))
    });

  const reset = () => setDraft(toSurchargeDraft(config));

  const save = async () => {
    try {
      await updateConfig.mutateAsync(toSurchargeUpdateDto(draft, config.version));
      message.success(
        "Đã lưu cấu hình phụ thu vé. Áp dụng cho suất chiếu tạo hoặc sửa giá từ bây giờ."
      );
    } catch (saveError) {
      if (getApiErrorCode(saveError) === TICKET_SURCHARGE_CONFIG_CHANGED) {
        message.warning(
          "Cấu hình vừa được người khác lưu. Đã tải lại cấu hình mới, vui lòng kiểm tra rồi lưu lại."
        );
        loadedVersion.current = null;
        refetch();
        return;
      }
      message.error(getSafeApiErrorMessage(saveError, "Lưu cấu hình phụ thu vé thất bại"));
    }
  };

  const confirmSave = () =>
    modal.confirm({
      title: "Lưu cấu hình phụ thu vé?",
      width: 520,
      content: (
        <div className="flex flex-col gap-2">
          <ChangeList saved={config} draft={draft} />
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

  const couplePerTicket = coupleSurchargePerTicket(draft.coupleSeatSurcharge);
  const isTurningOn = draft.isEnabled && !config.isEnabled;
  const isTurningOff = !draft.isEnabled && config.isEnabled;

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-3" data-testid="ticket-surcharge-tab">
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto pb-2">
        <Card size="small">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-0.5">
              <div className="flex items-center gap-2">
                <Title level={5} className="m-0!">
                  Cấu hình phụ thu vé
                </Title>
                <Tag
                  color={config.isEnabled ? "green" : "default"}
                  data-testid="surcharge-saved-state"
                >
                  {config.isEnabled ? "Đang bật" : "Đang tắt"}
                </Tag>
                {isDirty && <Tag color="orange">Chưa lưu</Tag>}
              </div>
              <Text type="secondary">Tự động cộng phụ thu khi tạo suất chiếu.</Text>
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
              title="Đang tắt: suất chiếu mới tính giá theo cơ chế cũ (giá vé thường + giá cộng thêm đã lưu của phim). Các mức phụ thu dưới đây chỉ áp dụng khi bật."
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
              <Text type="secondary" className="text-xs">
                Ghế Hạng A, B, C, D giữ giá riêng trong bảng giá, không cộng phụ thu.
              </Text>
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

      <div
        className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 pb-3"
        style={{ borderColor: token.colorBorderSecondary }}
      >
        <Text type="secondary" data-testid="surcharge-last-update">
          Cập nhật lần cuối: {config.updatedUser} ·{" "}
          {dayjs(config.updatedOnUtc).format("DD/MM/YYYY HH:mm")}
        </Text>
        <div className="flex items-center gap-2">
          {!canUpdate && <Text type="secondary">Bạn chỉ có quyền xem cấu hình này.</Text>}
          <Button onClick={reset} disabled={!isDirty || updateConfig.isPending}>
            Khôi phục dữ liệu đã lưu
          </Button>
          <Tooltip title={hasErrors ? "Sửa các ô đang báo lỗi trước khi lưu" : undefined}>
            <Button
              type="primary"
              onClick={confirmSave}
              disabled={!canUpdate || !isDirty || hasErrors}
              loading={updateConfig.isPending}
              data-testid="surcharge-save"
            >
              Lưu cấu hình
            </Button>
          </Tooltip>
        </div>
      </div>
    </div>
  );
};

export default TicketSurchargeTab;
