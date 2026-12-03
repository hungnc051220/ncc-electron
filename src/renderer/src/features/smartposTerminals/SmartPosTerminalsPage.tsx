import Icon, { MoreOutlined } from "@ant-design/icons";
import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import AutoHeightTable from "@renderer/components/AutoHeightTable";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { vnpaySposKeys } from "@renderer/features/vnpaySpos/useSmartPosPosConfig";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import type { VnpaySposPaymentType, VnpaySposTerminal } from "@shared/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import type { TableProps } from "antd";
import { Alert, Button, Dropdown, Input, Segmented, Tag, Tooltip } from "antd";
import dayjs from "dayjs";
import {
  Check,
  CreditCard,
  KeyRound,
  PlusIcon,
  Power,
  QrCode,
  SquarePen,
  TriangleAlert
} from "lucide-react";
import { useMemo, useState } from "react";
import DeviceKeyModal from "./components/DeviceKeyModal";
import SmartPosTerminalDrawer from "./components/SmartPosTerminalDrawer";
import {
  filterTerminals,
  getSmartPosAdminErrorMessage,
  PAYMENT_TYPE_LABEL,
  PAYMENT_TYPE_ORDER,
  TERMINAL_FILTER_LABEL,
  type TerminalFilter
} from "./smartPosTerminals.utils";

type DrawerState = { terminal: VnpaySposTerminal | null } | null;

const NOWRAP = "whitespace-nowrap";

const PAYMENT_TYPE_TAG: Record<VnpaySposPaymentType, { color: string; Icon: typeof QrCode }> = {
  VNPAY_QRCODE: { color: "blue", Icon: QrCode },
  VNPAY_SPOS_CARD: { color: "purple", Icon: CreditCard }
};

/** "hôm nay 12:22" / "hôm qua 08:05" / "03/12/2026" để đọc nhanh; giờ chính xác ở tooltip. */
const formatIssuedAt = (value: string) => {
  const issued = dayjs(value);
  if (issued.isSame(dayjs(), "day")) return `hôm nay ${issued.format("HH:mm")}`;
  if (issued.isSame(dayjs().subtract(1, "day"), "day")) return `hôm qua ${issued.format("HH:mm")}`;
  return issued.format("DD/MM/YYYY");
};

/** Hệ thống › Quản lý SmartPOS: máy SmartPOS, gắn quầy, bật/tắt, cấp khóa thiết bị (backend: nhóm Administrator). */
const SmartPosTerminalsPage = () => {
  const { message, modal } = useAntdApp();
  const queryClient = useQueryClient();
  const { can } = usePermission();
  const canCreate = can("smartpos_terminals", "create");
  const canUpdate = can("smartpos_terminals", "update");
  const canIssueKey = can("smartpos_terminals", "configure");
  const [filter, setFilter] = useState<TerminalFilter>("all");
  const [keyword, setKeyword] = useState("");
  const [drawer, setDrawer] = useState<DrawerState>(null);
  const [keyTerminal, setKeyTerminal] = useState<VnpaySposTerminal | null>(null);

  const terminals = useQuery({
    queryKey: vnpaySposKeys.terminals(),
    queryFn: vnpaySposApi.listTerminals,
    retry: false
  });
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
          const {
            terminalCode,
            terminalName,
            posShortName,
            merchantId,
            terminalId,
            supportedPaymentTypes
          } = terminal;
          await vnpaySposApi.upsertTerminal(terminalCode, {
            terminalName,
            posShortName,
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

  const onSaved = (saved: VnpaySposTerminal, isNew: boolean) => {
    setDrawer(null);
    reload();
    if (!isNew || !canIssueKey) return;
    modal.confirm({
      title: "Cấp khóa thiết bị ngay?",
      content: `Máy ${saved.terminalCode} cần khóa thiết bị để gọi được API.`,
      okText: "Cấp khóa",
      cancelText: "Để sau",
      onOk: () => setKeyTerminal(saved)
    });
  };

  const actionsFor = (terminal: VnpaySposTerminal) => [
    ...(canUpdate ? [{ key: "edit", icon: <SquarePen size={16} />, label: "Sửa" }] : []),
    ...(canIssueKey
      ? [
          {
            key: "key",
            icon: <KeyRound size={16} />,
            label: terminal.deviceKeyIssuedAt ? "Cấp lại khóa" : "Cấp khóa thiết bị",
            danger: !!terminal.deviceKeyIssuedAt
          }
        ]
      : []),
    ...(canUpdate
      ? [{ key: "toggle", icon: <Power size={16} />, label: terminal.isActive ? "Tắt" : "Bật" }]
      : [])
  ];

  const onAction = (key: string, terminal: VnpaySposTerminal) => {
    if (key === "edit") setDrawer({ terminal });
    if (key === "key") setKeyTerminal(terminal);
    if (key === "toggle") toggleActive(terminal);
  };

  // Mỗi ô một hàng (NOWRAP): màn rộng thì bảng giãn vừa, màn hẹp thì cuộn ngang (scroll.x max-content).
  const columns: TableProps<VnpaySposTerminal>["columns"] = [
    { title: "Mã NCC", dataIndex: "terminalCode", width: 160, className: NOWRAP },
    { title: "Tên máy", dataIndex: "terminalName", className: NOWRAP },
    {
      title: "Quầy",
      dataIndex: "posShortName",
      width: 100,
      className: NOWRAP,
      render: (v: string | null) => v ?? "—"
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
          {PAYMENT_TYPE_ORDER.filter((type) => types.includes(type)).map((type) => {
            const { color, Icon: TypeIcon } = PAYMENT_TYPE_TAG[type];
            return (
              <Tag
                key={type}
                color={color}
                variant="solid"
                className="m-0! font-medium!"
                icon={<TypeIcon size={12} className="mr-1 inline align-[-2px]" />}
              >
                {PAYMENT_TYPE_LABEL[type]}
              </Tag>
            );
          })}
        </div>
      )
    },
    {
      title: "Khóa thiết bị",
      dataIndex: "deviceKeyIssuedAt",
      width: 200,
      className: NOWRAP,
      render: (v: string | null) =>
        v ? (
          <Tooltip
            title={`Cấp lúc ${dayjs(v).format("HH:mm, DD/MM/YYYY")}. Khóa không xem lại được; cần thì cấp lại.`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Tag
                color="success"
                className="m-0!"
                icon={<Check size={12} className="mr-1 inline align-[-2px]" />}
              >
                Đã cấp
              </Tag>
              <span className="text-gray-500 dark:text-white/45">{formatIssuedAt(v)}</span>
            </span>
          </Tooltip>
        ) : (
          <Tag
            color="warning"
            className="m-0!"
            icon={<TriangleAlert size={12} className="mr-1 inline align-[-2px]" />}
          >
            Chưa cấp
          </Tag>
        )
    },
    {
      title: "Trạng thái",
      dataIndex: "isActive",
      width: 110,
      className: NOWRAP,
      render: (v: boolean) => (
        <Tag color={v ? "success" : "default"} className="m-0!">
          {v ? "Bật" : "Tắt"}
        </Tag>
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
            <RefreshButton loading={terminals.isFetching} onRefresh={() => terminals.refetch()} />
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
          placeholder="Tìm mã, tên máy, quầy"
          aria-label="Tìm SmartPOS"
          onChange={(event) => setKeyword(event.target.value)}
        />
      </div>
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
          existingCodes={(terminals.data ?? []).map((t) => t.terminalCode)}
          onClose={() => setDrawer(null)}
          onSaved={onSaved}
        />
      )}
      {keyTerminal && (
        <DeviceKeyModal
          terminal={keyTerminal}
          onClose={() => setKeyTerminal(null)}
          onIssued={reload}
        />
      )}
    </div>
  );
};

export default SmartPosTerminalsPage;
