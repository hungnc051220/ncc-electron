// Menu "Cấu hình phụ thu vé" (Quản lý danh sách): hai công tắc độc lập trong một cấu hình có phiên bản
// (RevenueSplitConfig): 1. phân chia doanh thu phụ thu + giá vé gốc (báo cáo), 2. phụ thu phim dài cho vé U22 (giá bán).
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
import { Alert, Button, Card, Skeleton, Typography } from "antd";
import dayjs from "dayjs";
import { useEffect, useState } from "react";
import {
  DEFAULT_BASE_TICKET_PRICE_LIMITS,
  getConfigChanges,
  type SurchargeConfigChange,
  type SurchargeConfigValues,
  validateBaseTicketPrice
} from "../revenueSharing/revenueSplit";
import ConfigHistoryTable from "./components/ConfigHistoryTable";
import RevenueSplitGroup from "./components/RevenueSplitGroup";
import U22SurchargeGroup from "./components/U22SurchargeGroup";

const { Text } = Typography;

export const TICKET_SURCHARGE_PERMISSION_KEY = "ticket_surcharge_config";

const NEVER_CONFIGURED: SurchargeConfigValues = {
  enabled: false,
  baseTicketPrice: null,
  u22SurchargeEnabled: false
};

const ChangeList = ({ changes }: { changes: SurchargeConfigChange[] }) => (
  <ul className="m-0 flex list-none flex-col gap-1 p-0" data-testid="surcharge-config-changes">
    {changes.map((change) => (
      <li key={change.key} className={change.affectsSellingPrice ? "text-[#d4380d]" : undefined}>
        {change.label}: {change.before} → <strong>{change.after}</strong>
      </li>
    ))}
  </ul>
);

const ConfirmContent = ({ changes }: { changes: SurchargeConfigChange[] }) => {
  const affectsSellingPrice = changes.some((change) => change.affectsSellingPrice);
  const affectsReport = changes.some((change) => !change.affectsSellingPrice);
  return (
    <div className="flex flex-col gap-2">
      <ChangeList changes={changes} />
      {affectsSellingPrice && (
        <Alert
          type="warning"
          showIcon
          title={
            <strong>Giá vé U22 thay đổi ngay khi lưu trên POS, website và ViettelMoney.</strong>
          }
        />
      )}
      {affectsReport && (
        <Text type="secondary">
          Phân chia doanh thu áp dụng cho đơn tạo từ thời điểm lưu; vé đã bán giữ nguyên cách chia
          cũ.
        </Text>
      )}
    </div>
  );
};

const toValues = (config: {
  enabled: boolean;
  baseTicketPrice: number | null;
  u22SurchargeEnabled?: boolean;
}): SurchargeConfigValues => ({
  enabled: config.enabled,
  baseTicketPrice: config.baseTicketPrice,
  u22SurchargeEnabled: config.u22SurchargeEnabled ?? false
});

const TicketSurchargeConfigPage = () => {
  const { message, modal } = useAntdApp();
  const { can } = usePermission();
  const canUpdate = can(TICKET_SURCHARGE_PERMISSION_KEY, "update");
  const { data: config, isLoading, isFetching, error, refetch } = useRevenueSplitConfig();
  const updateConfig = useUpdateRevenueSplitConfig();
  const [draft, setDraft] = useState<SurchargeConfigValues>(NEVER_CONFIGURED);

  useEffect(() => {
    if (config) setDraft(toValues(config));
  }, [config]);

  const saved = config ? toValues(config) : NEVER_CONFIGURED;
  const limits = config?.limits ?? DEFAULT_BASE_TICKET_PRICE_LIMITS;
  const validationError = validateBaseTicketPrice(draft.baseTicketPrice, draft.enabled, limits);
  const changes = getConfigChanges(saved, draft);
  const isEditable = canUpdate && !!config?.schemaReady;
  const update = (patch: Partial<SurchargeConfigValues>) =>
    setDraft((previous) => ({ ...previous, ...patch }));

  const save = async () => {
    try {
      await updateConfig.mutateAsync({
        enabled: draft.enabled,
        baseTicketPrice: draft.baseTicketPrice ?? undefined,
        u22SurchargeEnabled: draft.u22SurchargeEnabled,
        expectedVersionId: config?.current?.id ?? null
      });
      message.success("Đã lưu cấu hình phụ thu vé.");
    } catch (saveError) {
      if (getApiErrorCode(saveError) === REVENUE_SPLIT_CONFIG_CHANGED) {
        message.warning(
          "Cấu hình vừa được người khác thay đổi. Đã tải lại, vui lòng kiểm tra rồi lưu lại."
        );
        refetch();
        return;
      }
      message.error(getSafeApiErrorMessage(saveError, "Lưu cấu hình phụ thu vé thất bại"));
    }
  };

  const confirmSave = () => {
    modal.confirm({
      title: "Lưu cấu hình phụ thu vé?",
      width: 520,
      content: <ConfirmContent changes={changes} />,
      okText: "Lưu",
      cancelText: "Hủy",
      onOk: save
    });
  };

  const header = (
    <PageHeader
      left={<AppBreadcrumb />}
      right={
        <>
          <RefreshButton loading={isFetching} onRefresh={() => refetch()} />
          <Button
            onClick={() => setDraft(saved)}
            disabled={!changes.length || updateConfig.isPending}
          >
            Hoàn tác
          </Button>
          <Button
            type="primary"
            onClick={confirmSave}
            disabled={!isEditable || !changes.length || !!validationError}
            loading={updateConfig.isPending}
          >
            Lưu cấu hình
          </Button>
        </>
      }
    />
  );

  if (error || isLoading || !config) {
    return (
      <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4 pb-3">
        {header}
        {error ? (
          <Alert
            type="error"
            showIcon
            title="Không tải được cấu hình phụ thu vé"
            description={getSafeApiErrorMessage(error, "Không tải được cấu hình phụ thu vé")}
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
            title="Cơ sở dữ liệu chưa có cấu hình phụ thu vé (migration 20261130_02_revenue_split): báo cáo chia doanh thu và giá U22 giữ như cũ."
          />
        )}
        {!canUpdate && (
          <Alert
            type="info"
            showIcon
            title="Bạn chỉ có quyền xem (cần quyền Sửa của Cấu hình phụ thu vé để thay đổi)."
          />
        )}
        <Text type="secondary" data-testid="surcharge-config-current">
          {config.current
            ? `Đang áp dụng từ ${dayjs(config.current.effectiveFrom).format("DD/MM/YYYY HH:mm:ss")} (${config.current.createdUser}). Hai công tắc hoạt động độc lập.`
            : "Chưa cấu hình: chia toàn bộ doanh thu vé theo tỷ lệ và giá U22 chưa gồm phụ thu phim dài (như trước)."}
        </Text>
        <RevenueSplitGroup
          enabled={draft.enabled}
          baseTicketPrice={draft.baseTicketPrice}
          limits={limits}
          validationError={validationError}
          disabled={!isEditable}
          onEnabledChange={(enabled) => update({ enabled })}
          onBaseTicketPriceChange={(baseTicketPrice) => update({ baseTicketPrice })}
        />
        <U22SurchargeGroup
          enabled={draft.u22SurchargeEnabled}
          disabled={!isEditable}
          onEnabledChange={(u22SurchargeEnabled) => update({ u22SurchargeEnabled })}
        />
        {changes.length > 0 && (
          <Alert
            type="info"
            showIcon
            title="Thay đổi chưa lưu"
            description={<ChangeList changes={changes} />}
          />
        )}
        <Card size="small" title="Lịch sử thay đổi">
          <ConfigHistoryTable history={config.history} />
        </Card>
      </div>
    </div>
  );
};

export default TicketSurchargeConfigPage;
