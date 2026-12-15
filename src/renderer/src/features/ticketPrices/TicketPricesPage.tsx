import Icon, { EditOutlined } from "@ant-design/icons";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useAllSeatTypes } from "@renderer/hooks/seatTypes/useAllSeatTypes";
import { useAllShowTimeSlots } from "@renderer/hooks/showTimeSlots/useAllShowTimeSlots";
import { useAllTicketPrices } from "@renderer/hooks/ticketPrices/useTicketPrices";
import { useTicketSurchargeSettings } from "@renderer/hooks/ticketPrices/useTicketSurchargeSettings";
import { useU22PriceConfig } from "@renderer/hooks/ticketPrices/useU22PriceConfig";
import { formatMoney } from "@renderer/lib/utils";
import { usePermission } from "@renderer/permissions/usePermission";
import { TicketPriceProps } from "@shared/types";
import type { TabsProps } from "antd";
import { Button, Tabs } from "antd";
import { PlusIcon } from "lucide-react";
import { useCallback, useState } from "react";
import DeleteTicketPriceDialog from "./components/DeleteTicketPriceDialog";
import TicketSurchargeTab from "./components/surcharge/TicketSurchargeTab";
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

  const ticketPrices = useAllTicketPrices();
  const dayparts = useAllShowTimeSlots();
  const seatTypes = useAllSeatTypes();
  const u22Config = useU22PriceConfig(activeTab === "u22");
  const surchargeSettings = useTicketSurchargeSettings(activeTab === "surcharge");
  const { can } = usePermission();
  const canCreate = can("ticket_prices", "create");
  const canUpdate = can("ticket_prices", "update");
  const canDelete = can("ticket_prices", "delete");

  const pricesFetching = ticketPrices.isFetching || dayparts.isFetching || seatTypes.isFetching;

  const { refetch: refetchPrices } = ticketPrices;
  const { refetch: refetchDayparts } = dayparts;
  const { refetch: refetchSeatTypes } = seatTypes;
  const refreshPrices = useCallback(() => {
    refetchPrices();
    refetchDayparts();
    refetchSeatTypes();
  }, [refetchPrices, refetchDayparts, refetchSeatTypes]);

  const handleAdd = useCallback(() => {
    setSelectedTicketPrice(null);
    setCreateDefaults(null);
    setDialogOpen(true);
  }, []);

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
          ticketPrices.data?.find((item) => item.daypartId === target.daypartId)?.daypart?.name,
        positionLabel:
          seatTypes.data?.find((item) => item.id === target.positionId)?.name ??
          ticketPrices.data?.find((item) => item.positionId === target.positionId)?.position?.name
      });
      setDialogOpen(true);
    },
    [dayparts.data, seatTypes.data, ticketPrices.data]
  );

  const handleEdit = useCallback((item: TicketPriceProps) => {
    setCreateDefaults(null);
    setSelectedTicketPrice(item);
    setDialogOpen(true);
  }, []);

  const handleDelete = useCallback((item: TicketPriceProps) => {
    setSelectedTicketPrice(item);
    setDeleteDialogOpen(true);
  }, []);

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
                onRefresh={() => surchargeSettings.refetch()}
              />
            )}
            {activeTab === "prices" && canCreate && (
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
        onChange={(key) => setActiveTab(key as TicketPricesTab)}
        items={TAB_ITEMS}
      />

      {activeTab === "surcharge" && <TicketSurchargeTab canUpdate={canUpdate} />}
      {activeTab === "u22" && (
        <U22PriceTab
          config={u22Config.data}
          isLoading={u22Config.isLoading}
          error={u22Config.error}
          onRetry={() => u22Config.refetch()}
        />
      )}
      {activeTab === "prices" && (
        <RegularPriceMatrix
          records={ticketPrices.data ?? []}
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
        />
      )}
      {selectedTicketPrice && deleteDialogOpen && (
        <DeleteTicketPriceDialog
          open={deleteDialogOpen}
          onOpenChange={handleDeleteDialogClose}
          id={selectedTicketPrice.id}
          name={describeTicketPrice(selectedTicketPrice)}
        />
      )}
    </div>
  );
};

export default TicketPricesPage;
