import Icon, { MoreOutlined } from "@ant-design/icons";
import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import {
  useSmartPosPosConfig,
  vnpaySposKeys
} from "@renderer/features/vnpaySpos/useSmartPosPosConfig";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type {
  VnpaySposPaymentType,
  VnpaySposTerminal,
  VnpaySposTerminalState
} from "@shared/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TableProps } from "antd";
import { Alert, Button, Dropdown, Input, Segmented, Tag, Tooltip } from "antd";
import { PlusIcon, Power, SquarePen } from "lucide-react";
import { useMemo, useState } from "react";
import SmartPosTerminalDrawer from "./components/SmartPosTerminalDrawer";
import {
  filterTerminals,
  getBusyCounterLabel,
  getCounterLabel,
  getSmartPosAdminErrorMessage,
  getTerminalCounters,
  getTerminalState,
  PAYMENT_TYPE_LABEL,
  PAYMENT_TYPE_ORDER,
  TERMINAL_FILTER_LABEL,
  TERMINAL_STATE_LABEL,
  type TerminalFilter
} from "./smartPosTerminals.utils";

type DrawerState = { terminal: VnpaySposTerminal | null } | null;

/** pos-config chỉ cần một mã hợp lệ để đọc trạng thái toàn rạp (kết nối VNPay). */
const SITE_CHECK_POS = "ADMIN";

/** Lý do toàn rạp chưa thanh toán SmartPOS được (mọi quầy), hoặc null. */
const getSiteWarning = (config?: { providerReady: boolean } | null) => {
  if (!config || config.providerReady) return null;
  return {
    title: "Chưa cấu hình kết nối VNPay",
    description:
      "Hệ thống chưa có đủ khóa kết nối VNPay SmartPOS nên chưa thanh toán được. Các phương thức khác vẫn dùng bình thường. Liên hệ DevOps."
  };
};

const NOWRAP = "whitespace-nowrap";

const PAYMENT_TYPE_COLOR: Record<VnpaySposPaymentType, string> = {
  VNPAY_QRCODE: "blue",
  VNPAY_SPOS_CARD: "purple"
};

const STATE_COLOR: Record<VnpaySposTerminalState, string> = {
  READY: "success",
  BUSY: "processing",
  INACTIVE: "default"
};

/**
 * Hệ thống › Quản lý SmartPOS: máy SmartPOS (Merchant Code / Terminal Code VNPay), các quầy dùng chung máy, bật/tắt
 * (backend: nhóm Administrator). Một máy phục vụ nhiều quầy nhưng chỉ một giao dịch tại một thời điểm: bảng hiện trạng
 * thái và quầy đang dùng. Server-to-Server: không có app NCC trên máy, nên không có khóa thiết bị.
 */
const SmartPosTerminalsPage = () => {
  const { message, modal } = useAntdApp();
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canCreate = can("smartpos_terminals", "create");
  const canUpdate = can("smartpos_terminals", "update");
  const [filter, setFilter] = useState<TerminalFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const currentPosShortName = useSettingPosStore((state) => state.posShortName)?.trim() || "";
  const siteConfig = useSmartPosPosConfig(currentPosShortName || SITE_CHECK_POS);
  const siteWarning =
    siteConfig.data?.unavailableReason === "BACKEND_UNSUPPORTED"
      ? null
      : getSiteWarning(siteConfig.data);

  const terminals = useQuery({
    queryKey: vnpaySposKeys.terminals(),
    queryFn: vnpaySposApi.listTerminals,
    retry: false
  });
  // Tên quầy ("Quầy 1"); backend trước bản dùng chung không có API này: hiện mã quầy.
  const counters = useQuery({
    queryKey: vnpaySposKeys.counters(),
    queryFn: vnpaySposApi.listCounters,
    retry: false
  });
  const counterNames = useMemo(
    () => new Map((counters.data ?? []).map((counter) => [counter.posShortName, counter.posName])),
    [counters.data]
  );
  const rows = useMemo(
    () => filterTerminals(terminals.data ?? [], filter, keyword),
    [terminals.data, filter, keyword]
  );
  const reload = () => void queryClient.invalidateQueries({ queryKey: vnpaySposKeys.all });

  const toggleActive = (terminal: VnpaySposTerminal) => {
    const nextActive = !terminal.isActive;
    modal.confirm({
      title: nextActive
        ? `Bật SmartPOS ${terminal.terminalCode}?`
        : `Tắt SmartPOS ${terminal.terminalCode}?`,
      content: nextActive ? undefined : "Máy sẽ không nhận yêu cầu thanh toán mới.",
      okText: nextActive ? "Bật" : "Tắt",
      okButtonProps: { danger: !nextActive },
      cancelText: "Hủy",
      onOk: async () => {
        try {
          const { terminalCode, terminalName, merchantId, terminalId, supportedPaymentTypes } =
            terminal;
          await vnpaySposApi.upsertTerminal(terminalCode, {
            terminalName,
            posShortNames: getTerminalCounters(terminal),
            merchantId,
            terminalId,
            supportedPaymentTypes,
            isActive: nextActive
          });
          message.success(nextActive ? "Đã bật SmartPOS" : "Đã tắt SmartPOS");
        } catch (error) {
          message.error(getSmartPosAdminErrorMessage(error, "Đổi trạng thái SmartPOS thất bại"));
        } finally {
          reload();
        }
      }
    });
  };

  const onSaved = () => {
    setDrawer(null);
    reload();
  };

  const actionsFor = (terminal: VnpaySposTerminal) => [
    ...(canUpdate ? [{ key: "edit", icon: <SquarePen size={16} />, label: "Sửa" }] : []),
    ...(canUpdate
      ? [{ key: "toggle", icon: <Power size={16} />, label: terminal.isActive ? "Tắt" : "Bật" }]
      : [])
  ];

  const onAction = (key: string, terminal: VnpaySposTerminal) => {
    if (key === "edit") setDrawer({ terminal });
    if (key === "toggle") toggleActive(terminal);
  };

  // Mỗi ô một hàng (NOWRAP): màn rộng thì bảng giãn vừa, màn hẹp thì cuộn ngang (scroll.x max-content).
  const columns: TableProps<VnpaySposTerminal>["columns"] = [
    { title: "Mã NCC", dataIndex: "terminalCode", width: 160, className: NOWRAP },
    { title: "Tên máy", dataIndex: "terminalName", className: NOWRAP },
    {
      title: "Quầy sử dụng",
      key: "counters",
      width: 220,
      render: (_, terminal) => {
        const codes = getTerminalCounters(terminal);
        if (!codes.length) return "—";
        const labels = codes.map((code) => getCounterLabel(code, counterNames.get(code)));
        return (
          <Tooltip title={labels.join(", ")}>
            <div
              className="flex flex-col"
              data-testid={`smartpos-counters-${terminal.terminalCode}`}
            >
              <span className="line-clamp-2">{codes.join(", ")}</span>
              {codes.length > 1 && (
                <span className="text-xs text-gray-500">{codes.length} quầy dùng chung</span>
              )}
            </div>
          </Tooltip>
        );
      }
    },
    {
      title: "Trạng thái",
      key: "state",
      width: 170,
      className: NOWRAP,
      render: (_, terminal) => {
        const state = getTerminalState(terminal);
        const busyCounter = getBusyCounterLabel(terminal);
        return (
          <div
            className="flex flex-col items-start gap-0.5"
            data-testid={`smartpos-state-${terminal.terminalCode}`}
          >
            <Tag color={STATE_COLOR[state]} className="m-0!">
              {TERMINAL_STATE_LABEL[state]}
            </Tag>
            {state === "BUSY" && busyCounter && (
              <span className="text-xs text-gray-500">Quầy đang dùng: {busyCounter}</span>
            )}
          </div>
        );
      }
    },
    // Mã VNPay không phải bí mật; hiện đủ để quản trị đối chiếu với bảng credential VNPay.
    { title: "Merchant Code", dataIndex: "merchantId", width: 140, className: NOWRAP },
    { title: "Terminal Code", dataIndex: "terminalId", width: 140, className: NOWRAP },
    {
      title: "Hình thức",
      dataIndex: "supportedPaymentTypes",
      width: 190,
      className: NOWRAP,
      render: (types: VnpaySposTerminal["supportedPaymentTypes"]) => (
        <div className="flex flex-nowrap gap-1.5">
          {PAYMENT_TYPE_ORDER.filter((type) => types.includes(type)).map((type) => (
            <Tag key={type} color={PAYMENT_TYPE_COLOR[type]} variant="outlined" className="m-0!">
              {PAYMENT_TYPE_LABEL[type]}
            </Tag>
          ))}
        </div>
      )
    },
    {
      title: "",
      key: "operation",
      width: 56,
      align: "center",
      fixed: "right",
      render: (_, terminal) => {
        const items = actionsFor(terminal);
        if (!items.length) return null;
        return (
          <Dropdown
            menu={{ items, onClick: (e) => onAction(e.key, terminal) }}
            arrow
            trigger={["click"]}
          >
            <MoreOutlined aria-label={`Thao tác ${terminal.terminalCode}`} />
          </Dropdown>
        );
      }
    }
  ];

  return (
    <div
      className="flex h-full min-h-0 flex-col gap-3 overflow-hidden px-4 pt-4"
      data-testid="smartpos-terminals"
    >
      <PageHeader
        left={<AppBreadcrumb />}
        right={
          <>
            <RefreshButton loading={terminals.isFetching} onRefresh={reload} />
            {canCreate && (
              <Button
                type="primary"
                icon={<Icon component={PlusIcon} />}
                onClick={() => setDrawer({ terminal: null })}
              >
                Thêm SmartPOS
              </Button>
            )}
          </>
        }
      />
      <div className="flex flex-wrap items-center gap-3">
        <Segmented<TerminalFilter>
          value={filter}
          onChange={setFilter}
          options={(Object.keys(TERMINAL_FILTER_LABEL) as TerminalFilter[]).map((value) => ({
            value,
            label: TERMINAL_FILTER_LABEL[value]
          }))}
        />
        <Input.Search
          allowClear
          className="max-w-xs"
          placeholder="Tìm mã, tên máy, mã quầy"
          aria-label="Tìm SmartPOS"
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>
      {siteWarning && (
        <Alert
          type="warning"
          showIcon
          title={siteWarning.title}
          description={siteWarning.description}
          data-testid="smartpos-site-warning"
        />
      )}
      {terminals.isError && (
        <Alert
          type="error"
          showIcon
          title={getSmartPosAdminErrorMessage(terminals.error, "Không tải được danh sách SmartPOS")}
        />
      )}
      <AutoHeightTable<VnpaySposTerminal>
        rowKey="terminalCode"
        dataSource={rows}
        columns={columns}
        bordered
        size="small"
        loading={terminals.isFetching}
        pagination={false}
      />
      {drawer && (
        <SmartPosTerminalDrawer
          terminal={drawer.terminal}
          counters={counters.data ?? []}
          existingCodes={(terminals.data ?? []).map((t) => t.terminalCode)}
          onClose={() => setDrawer(null)}
          onSaved={onSaved}
        />
      )}
    </div>
  );
};

export default SmartPosTerminalsPage;
