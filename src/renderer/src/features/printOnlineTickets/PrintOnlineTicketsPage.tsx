import { SearchOutlined } from "@ant-design/icons";
import type { PrintOrderChannel } from "@renderer/api/orders.api";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import FullHeightTabs from "@renderer/components/FullHeightTabs";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import type { TabsProps } from "antd";
import { Input } from "antd";
import { useSearchParams } from "react-router";
import Filter from "./components/Filter";
import PrintTicketsTable from "./components/PrintTicketsTable";
import { usePrintTicketsState } from "./usePrintTicketsState";

const isChannel = (value: string | null): value is PrintOrderChannel =>
  value === "online" || value === "offline";

/** Danh sách in vé: tab Vé online (theo ngày chiếu) và tab Vé offline (chỉ tìm theo từ khóa, vd in lại vé kiosk). */
const PrintOnlineTicketsPage = () => {
  const [searchParams, setSearchParams] = useSearchParams();
  const tabParam = searchParams.get("tab");
  const activeTab: PrintOrderChannel = isChannel(tabParam) ? tabParam : "online";

  // Mỗi tab giữ từ khóa/bộ lọc/trang riêng khi chuyển qua lại.
  const online = usePrintTicketsState("online");
  const offline = usePrintTicketsState("offline");
  const active = activeTab === "offline" ? offline : online;

  const onTabChange = (key: string) => {
    const next = new URLSearchParams(searchParams);
    next.set("tab", key);
    setSearchParams(next, { replace: true });
  };

  const items: TabsProps["items"] = [
    {
      key: "online",
      label: "Vé online",
      forceRender: true,
      children: <PrintTicketsTable state={online} />
    },
    {
      key: "offline",
      label: "Vé offline",
      forceRender: true,
      children: <PrintTicketsTable state={offline} />
    }
  ];

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4 pb-3">
      <PageHeader left={<AppBreadcrumb />} />

      <FullHeightTabs
        activeKey={activeTab}
        onChange={onTabChange}
        type="card"
        items={items}
        tabBarExtraContent={
          <div className="mb-1 flex items-center justify-end gap-2">
            <Input
              key={activeTab}
              allowClear
              aria-label={active.isOffline ? "Tìm kiếm đơn offline" : "Tìm kiếm đơn"}
              className="w-72!"
              prefix={<SearchOutlined className="text-gray-400" />}
              placeholder="Mã đặt vé, mã thanh toán, SĐT, tên khách"
              value={active.searchInput}
              onChange={(event) => active.onSearchChange(event.target.value)}
            />
            {!active.isOffline && (
              <Filter filterValues={active.filterValues} onSearch={active.onFilterChange} />
            )}
            <RefreshButton
              disabled={!active.enabled}
              loading={active.isFetching}
              onRefresh={() => active.refetch()}
            />
          </div>
        }
      />
    </div>
  );
};

export default PrintOnlineTicketsPage;
