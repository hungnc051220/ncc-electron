// Menu "Cấu hình phân chia doanh thu" (Quản lý danh sách, route /ticket-surcharge-config, trước 15/12/2026 tên
// "Cấu hình phụ thu vé"): hai nhóm độc lập trong một cấu hình có phiên bản (RevenueSplitConfig):
// 1. phân chia doanh thu phụ thu (báo cáo, có ngày bắt đầu áp dụng), 2. phụ thu cho vé U22 (giá bán, áp dụng ngay).
// Quyền riêng `ticket_surcharge_config` (access: xem, update: lưu).
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { REVENUE_SPLIT_CONFIG_CHANGED } from "@renderer/api/revenueSplitConfig.api";
import {
  useRevenueSplitConfig,
  useUpdateRevenueSplitConfig
} from "@renderer/hooks/sharingRates/useRevenueSplitConfig";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorCode, getSafeApiErrorMessage } from "@renderer/lib/apiError";
import { usePermission } from "@renderer/permissions/usePermission";
import type { RevenueSplitConfig } from "@shared/types";
import { Alert, Button, Skeleton, Typography } from "antd";
import { useEffect, useState } from "react";
import {
  DEFAULT_BASE_TICKET_PRICE_LIMITS,
  formatDay,
  getConfigChanges,
  type SurchargeConfigChange,
  type SurchargeConfigContext,
  type SurchargeConfigValues,
  validateBaseTicketPrice
} from "../revenueSharing/revenueSplit";
import RevenueSplitGroup from "./components/RevenueSplitGroup";
import U22SurchargeGroup from "./components/U22SurchargeGroup";

const { Text } = Typography;

export const TICKET_SURCHARGE_PERMISSION_KEY = "ticket_surcharge_config";

const dayOf = (instant: string | null | undefined) => (instant ? instant.slice(0, 10) : null);

/** Hôm nay theo giờ VN (YYYY-MM-DD) trên máy, phòng khi trang mở qua ngày. */
const vietnamToday = () => new Date(Date.now() + 7 * 3600_000).toISOString().slice(0, 10);

/** Giá trị của kế hoạch đang sửa (chờ áp dụng, nếu không thì đang áp dụng). */
const savedValuesOf = (config: RevenueSplitConfig): SurchargeConfigValues => ({
  enabled: config.enabled,
  baseTicketPrice: config.baseTicketPrice,
  effectiveDate: dayOf(config.effectiveFrom),
  u22SurchargeEnabled: config.u22SurchargeEnabled
});

/** Bản nháp ban đầu: ngày chờ áp dụng nếu có, nếu không là hôm nay (thay đổi mới áp dụng ngay). */
const initialDraftOf = (config: RevenueSplitConfig): SurchargeConfigValues => ({
  ...savedValuesOf(config),
  effectiveDate: dayOf(config.pending?.effectiveFrom) ?? config.today
});

const contextOf = (config: RevenueSplitConfig): SurchargeConfigContext => ({
  today: config.today,
  active: config.active && {
    enabled: config.active.enabled,
    baseTicketPrice: config.active.baseTicketPrice
  },
  pending: config.pending && {
    enabled: config.pending.enabled,
    baseTicketPrice: config.pending.baseTicketPrice,
    effectiveDate: config.pending.effectiveFrom.slice(0, 10)
  }
});

const ChangeList = ({ changes }: { changes: SurchargeConfigChange[] }) => (
  <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="surcharge-config-changes">
    {changes.map((change) => (
      <li key={change.key} className={change.affectsSellingPrice ? "text-[#d4380d]" : undefined}>
        {change.label}: {change.before && `${change.before} → `}
        <strong>{change.after}</strong>
      </li>
    ))}
  </ul>
);

const TicketSurchargeConfigPage = () => {
  const { message, modal } = useAntdApp();
  const { can } = usePermission();
  const canUpdate = can(TICKET_SURCHARGE_PERMISSION_KEY, "update");
  const { data: config, isLoading, isFetching, error, refetch } = useRevenueSplitConfig();
  const updateConfig = useUpdateRevenueSplitConfig();
  const [draft, setDraft] = useState<SurchargeConfigValues | null>(null);

  useEffect(() => {
    if (config) setDraft(initialDraftOf(config));
  }, [config]);

  const limits = config?.limits ?? DEFAULT_BASE_TICKET_PRICE_LIMITS;
  const validationError = draft
    ? validateBaseTicketPrice(draft.baseTicketPrice, draft.enabled, limits)
    : null;
  const changesOf = (values: SurchargeConfigValues | null) =>
    config && values ? getConfigChanges(savedValuesOf(config), values, contextOf(config)) : [];
  const changes = changesOf(draft);
  const isEditable = canUpdate && !!config?.schemaReady;
  const update = (patch: Partial<SurchargeConfigValues>) =>
    setDraft((previous) => (previous ? { ...previous, ...patch } : previous));

  /** Bật khi ngày bắt đầu đã qua (vd trang mở từ hôm trước): cảnh báo và đặt về hôm nay. */
  const changeRevenueSplit = (patch: Partial<SurchargeConfigValues>) => {
    const today = [config?.today ?? "", vietnamToday()].sort().pop() ?? "";
    const day = patch.effectiveDate ?? draft?.effectiveDate ?? null;
    if (patch.enabled === true && day && day < today) {
      message.warning(`Ngày bắt đầu áp dụng đã qua, đã đặt về hôm nay (${formatDay(today)}).`);
      update({ ...patch, effectiveDate: today });
      return;
    }
    update(patch);
  };

  const save = async (values: SurchargeConfigValues) => {
    try {
      await updateConfig.mutateAsync({
        enabled: values.enabled,
        baseTicketPrice: values.baseTicketPrice ?? undefined,
        effectiveDate: values.effectiveDate ?? undefined,
        u22SurchargeEnabled: values.u22SurchargeEnabled,
        expectedVersionId: config?.current?.id ?? null
      });
      message.success("Đã lưu cấu hình phân chia doanh thu.");
    } catch (saveError) {
      if (getApiErrorCode(saveError) === REVENUE_SPLIT_CONFIG_CHANGED) {
        message.warning(
          "Cấu hình vừa được người khác thay đổi. Đã tải lại, vui lòng kiểm tra rồi lưu lại."
        );
        refetch();
        return;
      }
      message.error(getSafeApiErrorMessage(saveError, "Lưu cấu hình phân chia doanh thu thất bại"));
    }
  };

  const confirmSave = (
    values: SurchargeConfigValues,
    title = "Lưu cấu hình phân chia doanh thu?"
  ) => {
    const pendingChanges = changesOf(values);
    if (!pendingChanges.length) return;
    modal.confirm({
      title,
      width: 480,
      content: <ChangeList changes={pendingChanges} />,
      okText: "Lưu",
      cancelText: "Hủy",
      onOk: () => save(values)
    });
  };

  const header = (
    <PageHeader
      left={<AppBreadcrumb />}
      right={
        <>
          <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
          <Button
            onClick={() => config && setDraft(initialDraftOf(config))}
            disabled={!changes.length || updateConfig.isPending}
          >
            Hoàn tác
          </Button>
          <Button
            type="primary"
            onClick={() => draft && confirmSave(draft)}
            disabled={!isEditable || !changes.length || !!validationError}
            loading={updateConfig.isPending}
          >
            Lưu cấu hình
          </Button>
        </>
      }
    />
  );

  if (error || isLoading || !config || !draft) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4 pb-3">
        {header}
        {error ? (
          <Alert
            type="error"
            showIcon
            title="Không tải được cấu hình phân chia doanh thu"
            description={getSafeApiErrorMessage(
              error,
              "Không tải được cấu hình phân chia doanh thu"
            )}
            action={
              <Button size="small" onClick={() => refetch()}>
                Thử lại
              </Button>
            }
          />
        ) : (
          <Skeleton active />
        )}
      </div>
    );
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4 pb-3">
      {header}
      <div className="flex min-h-0 flex-1 flex-col gap-3 overflow-auto pb-4">
        {!config.schemaReady && (
          <Alert
            type="warning"
            showIcon
            title="Chưa chạy migration 20261130_02_revenue_split: chỉ xem, báo cáo và giá U22 giữ như cũ."
          />
        )}
        {config.schemaReady && !canUpdate && (
          <Text type="secondary">Bạn chỉ có quyền xem cấu hình này.</Text>
        )}
        <div className="flex flex-col gap-3">
          <RevenueSplitGroup
            config={config}
            enabled={draft.enabled}
            baseTicketPrice={draft.baseTicketPrice}
            effectiveDate={draft.effectiveDate}
            limits={limits}
            validationError={validationError}
            disabled={!isEditable}
            onChange={changeRevenueSplit}
          />
          <U22SurchargeGroup
            savedEnabled={config.u22SurchargeEnabled}
            enabled={draft.u22SurchargeEnabled}
            disabled={!isEditable}
            onEnabledChange={(u22SurchargeEnabled) => update({ u22SurchargeEnabled })}
          />
        </div>
      </div>
    </div>
  );
};

export default TicketSurchargeConfigPage;
