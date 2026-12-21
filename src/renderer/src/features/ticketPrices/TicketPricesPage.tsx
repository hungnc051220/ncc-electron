import Icon, { EditOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useAllSeatTypes } from "@renderer/hooks/seatTypes/useAllSeatTypes";
import { useAllShowTimeSlots } from "@renderer/hooks/showTimeSlots/useAllShowTimeSlots";
import { usePricingVersions } from "@renderer/hooks/ticketPrices/usePricingVersions";
import { useAllTicketPrices } from "@renderer/hooks/ticketPrices/useTicketPrices";
import { useTicketSurchargeSettings } from "@renderer/hooks/ticketPrices/useTicketSurchargeSettings";
import { useU22PriceConfig } from "@renderer/hooks/ticketPrices/useU22PriceConfig";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { formatMoney } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import type { PricingVersionProps, TicketPriceProps } from "@shared/types";
import type { TabsProps } from "antd";
import { Alert, Button, Empty, Tabs } from "antd";
import { PlusIcon } from "lucide-react";
import { useCallback, useMemo, useRef, useState } from "react";
import DeleteTicketPriceDialog from "./components/DeleteTicketPriceDialog";
import PriceTableSwitch from "./components/priceTables/PriceTableSwitch";
import {
  type PriceTableView,
  legacyRangeText,
  priceTableNotices,
  resolvePriceTables
} from "./components/priceTables/priceTables";
import TicketSurchargeTab, {
  type SurchargeLeaveGuard
} from "./components/surcharge/TicketSurchargeTab";
import TicketPriceDialog, { type TicketPriceDialogDefaults } from "./components/TicketPriceDialog";
import U22PriceEditDialog from "./components/u22/U22PriceEditDialog";
import U22PriceTab from "./components/u22/U22PriceTab";
import { formatPricingDay, getDateTypeLabel, toPricingDay } from "./priceMatrix/priceMatrix";
import RegularPriceMatrix, { type CreatePriceTarget } from "./priceMatrix/RegularPriceMatrix";

type TicketPricesTab = "prices" | "u22" | "surcharge";

const TAB_ITEMS: TabsProps["items"] = [
  { key: "prices", label: "Giá vé thường" },
  { key: "u22", label: "Giá vé U22" },
  { key: "surcharge", label: "Cấu hình phụ thu vé" }
];

/**
 * Mô tả đủ để người dùng biết đang xóa đúng ô nào,
 * vd. "2D · Ngày thường · Trước 12h · Ghế thường · giá mặc định · 80.000 ₫".
 */
const describeTicketPrice = (item: TicketPriceProps) => {
  const day = toPricingDay(item.pricingDate);
  return [
    item.versionCode,
    item.daypart?.dateTypeId ? getDateTypeLabel(item.daypart.dateTypeId) : undefined,
    item.daypart?.name,
    item.position?.name,
    day ? `ngày ${formatPricingDay(day)}` : "giá mặc định",
    formatMoney(item.price)
  ]
    .filter(Boolean)
    .join(" · ");
};

const TicketPricesPage = () => {
  const [dialogOpen, setDialogOpen] = useState(false);
  const [deleteDialogOpen, setDeleteDialogOpen] = useState(false);
  const [selectedTicketPrice, setSelectedTicketPrice] = useState<TicketPriceProps | null>(null);
  const [createDefaults, setCreateDefaults] = useState<TicketPriceDialogDefaults | null>(null);
  const [activeTab, setActiveTab] = useState<TicketPricesTab>("prices");
  const [u22DialogOpen, setU22DialogOpen] = useState(false);
  // Tab Cấu hình phụ thu vé đặt guard: đổi tab / Làm mới khi còn thay đổi chưa lưu thì hỏi trước.
  const surchargeLeaveGuard = useRef<SurchargeLeaveGuard | null>(null);
  // Hai nút Khôi phục / Lưu cấu hình của tab phụ thu được đặt (portal) ngay bên phải nút Làm mới.
  const [surchargeActionsEl, setSurchargeActionsEl] = useState<HTMLSpanElement | null>(null);
  const runAfterSurchargeGuard = useCallback(
    (action: () => void) => {
      const guard = activeTab === "surcharge" ? surchargeLeaveGuard.current : null;
      if (guard) guard(action);
      else action();
    },
    [activeTab]
  );

  // Bảng giá đang xem: mặc định luôn là bảng giá mới (giá cơ bản + phụ thu); "Hiển thị giá cũ" chỉ đổi bảng xem / sửa
  // trên giao diện, không đổi cách hệ thống tính giá (backend tự chọn theo ngày suất chiếu). Mở lại màn hình: giá mới.
  const pricingVersions = usePricingVersions(activeTab === "prices");
  const [view, setView] = useState<PriceTableView>("current");
  const versionList = pricingVersions.data;
  const tables = useMemo(() => resolvePriceTables(versionList?.versions), [versionList]);
  // Backend chưa có bảng giá theo ngày hiệu lực (404): giữ màn hình như cũ (bảng giá gốc), không báo lỗi.
  const versionsUnavailable =
    (pricingVersions.error as { response?: { status?: number } } | null)?.response?.status === 404;
  const shownTable: PricingVersionProps | null = versionList
    ? view === "current"
      ? tables.current
      : tables.legacy
    : null;
  const tableVersionId = shownTable && !shownTable.isBase ? shownTable.id : null;
  // Chỉ tải / sửa giá khi đã xác định được bảng (hoặc backend cũ): không bao giờ hiện bảng này dưới tên bảng kia.
  const canShowMatrix = versionsUnavailable || !!shownTable;
  const notices = versionList
    ? [
        ...(tables.problem
          ? [{ key: "problem", type: "error" as const, text: tables.problem }]
          : []),
        ...priceTableNotices(view, tables, versionList.surcharge)
      ]
    : [];
  // Nút chuyển bảng: cùng hàng "Giá mặc định / Giá theo ngày cụ thể"; không có khi backend cũ (chỉ một bảng giá).
  const tableSwitch = versionList ? (
    <PriceTableSwitch
      view={view}
      legacyRange={view === "legacy" ? legacyRangeText(tables) : null}
      onToggle={() => setView((current) => (current === "current" ? "legacy" : "current"))}
      disabled={view === "current" && !tables.legacy}
    />
  ) : null;
  // Bảng giá của hộp thoại thêm / sửa / xóa: chốt lúc mở hộp thoại, thao tác luôn vào đúng bảng đang hiển thị.
  const [dialogTable, setDialogTable] = useState<PricingVersionProps | null>(null);

  const ticketPrices = useAllTicketPrices(tableVersionId, canShowMatrix);
  const dayparts = useAllShowTimeSlots();
  const seatTypes = useAllSeatTypes();
  // Giá của bảng giá phiên bản không kèm khung giờ / loại ghế: gắn từ danh mục để ma trận và hộp thoại hiện tên.
  const priceRecords = useMemo(
    () =>
      (ticketPrices.data ?? []).map((item) =>
        tableVersionId
          ? {
              ...item,
              daypart:
                item.daypart ?? dayparts.data?.find((daypart) => daypart.id === item.daypartId),
              position:
                item.position ?? seatTypes.data?.find((seatType) => seatType.id === item.positionId)
            }
          : item
      ),
    [ticketPrices.data, tableVersionId, dayparts.data, seatTypes.data]
  );
  const u22Config = useU22PriceConfig(activeTab === "u22");
  // Bảng giá mới (giá cơ bản + phụ thu): thêm dòng giá đã gồm phụ thu theo cấu hình đã lưu. Không đọc được cấu hình (kể
  // cả lỗi khi làm mới) thì không hiện dòng này, không suy diễn từ số cũ.
  const showsSurchargedPrices = activeTab === "prices" && shownTable?.priceMechanism === "CONFIG";
  const surchargeSettings = useTicketSurchargeSettings(
    activeTab === "surcharge" || showsSurchargedPrices
  );
  const surchargeConfig =
    showsSurchargedPrices && !surchargeSettings.isError ? surchargeSettings.data : null;
  const { can } = usePermission();
  const canCreate = can("ticket_prices", "create");
  const canUpdate = can("ticket_prices", "update");
  const canDelete = can("ticket_prices", "delete");

  const pricesFetching =
    ticketPrices.isFetching ||
    dayparts.isFetching ||
    seatTypes.isFetching ||
    pricingVersions.isFetching;

  const { refetch: refetchPrices } = ticketPrices;
  const { refetch: refetchDayparts } = dayparts;
  const { refetch: refetchSeatTypes } = seatTypes;
  const { refetch: refetchVersions } = pricingVersions;
  const { refetch: refetchSurcharge } = surchargeSettings;
  const refreshPrices = useCallback(() => {
    refetchVersions();
    refetchPrices();
    refetchDayparts();
    refetchSeatTypes();
    if (showsSurchargedPrices) refetchSurcharge();
  }, [
    refetchVersions,
    refetchPrices,
    refetchDayparts,
    refetchSeatTypes,
    showsSurchargedPrices,
    refetchSurcharge
  ]);

  const handleAdd = useCallback(() => {
    setSelectedTicketPrice(null);
    setCreateDefaults(null);
    setDialogTable(shownTable);
    setDialogOpen(true);
  }, [shownTable]);

  const handleCreateFromCell = useCallback(
    (target: CreatePriceTarget) => {
      setSelectedTicketPrice(null);
      setCreateDefaults({
        versionCode: target.versionCode,
        daypartId: target.daypartId,
        positionId: target.positionId,
        pricingDay: target.pricingDay,
        daypartLabel:
          dayparts.data?.find((item) => item.id === target.daypartId)?.name ??
          priceRecords.find((item) => item.daypartId === target.daypartId)?.daypart?.name,
        positionLabel:
          seatTypes.data?.find((item) => item.id === target.positionId)?.name ??
          priceRecords.find((item) => item.positionId === target.positionId)?.position?.name
      });
      setDialogTable(shownTable);
      setDialogOpen(true);
    },
    [dayparts.data, seatTypes.data, priceRecords, shownTable]
  );

  const handleEdit = useCallback(
    (item: TicketPriceProps) => {
      setCreateDefaults(null);
      setSelectedTicketPrice(item);
      setDialogTable(shownTable);
      setDialogOpen(true);
    },
    [shownTable]
  );

  const handleDelete = useCallback(
    (item: TicketPriceProps) => {
      setSelectedTicketPrice(item);
      setDialogTable(shownTable);
      setDeleteDialogOpen(true);
    },
    [shownTable]
  );

  const handleDialogClose = useCallback((open: boolean) => {
    setDialogOpen(open);
    if (!open) {
      setSelectedTicketPrice(null);
      setCreateDefaults(null);
    }
  }, []);

  const handleDeleteDialogClose = useCallback((open: boolean) => {
    setDeleteDialogOpen(open);
    if (!open) {
      setSelectedTicketPrice(null);
    }
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4">
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          <>
            {activeTab === "prices" && (
              <RefreshButton loading={pricesFetching} onRefresh={refreshPrices} />
            )}
            {activeTab === "u22" && (
              <RefreshButton loading={u22Config.isFetching} onRefresh={() => u22Config.refetch()} />
            )}
            {activeTab === "surcharge" && (
              <RefreshButton
                loading={surchargeSettings.isFetching}
                onRefresh={() => runAfterSurchargeGuard(() => surchargeSettings.refetch())}
              />
            )}
            {activeTab === "surcharge" && (
              <span
                ref={setSurchargeActionsEl}
                className="contents"
                data-testid="surcharge-actions-slot"
              />
            )}
            {activeTab === "prices" && canCreate && canShowMatrix && (
              <Button type="primary" onClick={handleAdd} icon={<Icon component={PlusIcon} />}>
                Thêm giá vé
              </Button>
            )}
            {activeTab === "u22" && canUpdate && u22Config.data && !u22Config.error && (
              <Button type="primary" onClick={() => setU22DialogOpen(true)} icon={<EditOutlined />}>
                Chỉnh sửa giá
              </Button>
            )}
          </>
        }
      />

      <Tabs
        activeKey={activeTab}
        type="card"
        onChange={(key) => runAfterSurchargeGuard(() => setActiveTab(key as TicketPricesTab))}
        items={TAB_ITEMS}
      />

      {activeTab === "surcharge" && (
        <TicketSurchargeTab
          canUpdate={canUpdate}
          leaveGuardRef={surchargeLeaveGuard}
          actionsContainer={surchargeActionsEl}
        />
      )}
      {activeTab === "u22" && (
        <U22PriceTab
          config={u22Config.data}
          isLoading={u22Config.isLoading}
          error={u22Config.error}
          onRetry={() => u22Config.refetch()}
        />
      )}
      {activeTab === "prices" &&
        notices.map((notice) => (
          <Alert
            key={notice.key}
            type={notice.type}
            showIcon
            data-testid={`price-table-notice-${notice.key}`}
            title={notice.text}
          />
        ))}
      {activeTab === "prices" && pricingVersions.error && !versionsUnavailable && (
        <Alert
          type="error"
          showIcon
          title="Không tải được thông tin bảng giá nên chưa hiển thị giá vé (tránh xem hoặc sửa nhầm bảng giá)."
          description={getApiErrorMessage(pricingVersions.error, "")}
          action={
            <Button size="small" onClick={() => refetchVersions()}>
              Thử lại
            </Button>
          }
        />
      )}
      {activeTab === "prices" && versionList && !canShowMatrix && (
        <Empty
          className="py-10"
          data-testid="price-table-empty"
          description={
            tables.problem
              ? "Chưa hiển thị giá vé vì dữ liệu bảng giá không như dự kiến."
              : view === "current"
                ? "Chưa có bảng giá mới (giá cơ bản + phụ thu). Suất chiếu vẫn tính theo bảng giá cũ cho tới khi quản trị hệ thống khởi tạo bảng giá mới."
                : "Chưa có bảng giá cũ."
          }
        >
          {tableSwitch}
        </Empty>
      )}
      {activeTab === "prices" && (canShowMatrix || pricingVersions.isLoading) && (
        <RegularPriceMatrix
          records={priceRecords}
          dayparts={dayparts.data}
          seatTypes={seatTypes.data}
          loading={pricesFetching}
          error={ticketPrices.error}
          hasData={!!ticketPrices.data}
          onRetry={() => refetchPrices()}
          catalogError={dayparts.isError || seatTypes.isError}
          canCreate={canCreate}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onEdit={handleEdit}
          onDelete={handleDelete}
          onCreate={handleCreateFromCell}
          toolbarExtra={tableSwitch}
          surchargeConfig={surchargeConfig}
          surchargeUnavailable={showsSurchargedPrices && surchargeSettings.isError}
        />
      )}

      {u22DialogOpen && u22Config.data && (
        <U22PriceEditDialog config={u22Config.data} onClose={() => setU22DialogOpen(false)} />
      )}

      {dialogOpen && (
        <TicketPriceDialog
          open={dialogOpen}
          onOpenChange={handleDialogClose}
          editingTicketPrice={selectedTicketPrice}
          defaults={createDefaults}
          priceTable={dialogTable}
        />
      )}
      {selectedTicketPrice && deleteDialogOpen && (
        <DeleteTicketPriceDialog
          open={deleteDialogOpen}
          onOpenChange={handleDeleteDialogClose}
          id={selectedTicketPrice.id}
          name={describeTicketPrice(selectedTicketPrice)}
          versionId={dialogTable && !dialogTable.isBase ? dialogTable.id : null}
        />
      )}
    </div>
  );
};

export default TicketPricesPage;
