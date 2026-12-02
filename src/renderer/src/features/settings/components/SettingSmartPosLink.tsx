import { vnpaySposApi } from "@renderer/api/vnpaySpos.api";
import { getSmartPosUnavailableMessage } from "@renderer/features/vnpaySpos/smartPosUi";
import {
  useSmartPosPosConfig,
  vnpaySposKeys
} from "@renderer/features/vnpaySpos/useSmartPosPosConfig";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorCode, getApiErrorMessage } from "@renderer/lib/apiError";
import { useSettingPosStore } from "@renderer/store/settingPos.store";
import type { VnpaySposPaymentType, VnpaySposTerminal } from "@shared/types";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Alert,
  Button,
  Checkbox,
  Form,
  Input,
  Select,
  Skeleton,
  Switch,
  Tag,
  Typography
} from "antd";
import { Ban, Check, CreditCard, Lock, Pencil, Smartphone, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";

const { Text } = Typography;

/** Mã máy POS mặc định khi chưa cấu hình (settingPos.store). */
const DEFAULT_POS_SHORT_NAME = "M11";
const VNPAY_CODE_PATTERN = /^[A-Za-z0-9_.-]{1,50}$/;

type LinkVariant = "linked" | "unassigned" | "disabled" | "notReady";

type EditValues = {
  terminalCode?: string;
  merchantId?: string;
  terminalId?: string;
  supportedPaymentTypes: VnpaySposPaymentType[];
  isActive: boolean;
};

/** Che một phần mã VNPay (không phải bí mật nhưng không cần hiện đầy đủ). */
export const maskVnpayCode = (value?: string | null) => {
  if (!value) return "—";
  if (value.length <= 4) return `${value[0]}***`;
  return `${value.slice(0, 2)}***${value.slice(-2)}`;
};

const METHOD_ICON: Record<VnpaySposPaymentType, typeof Smartphone> = {
  VNPAY_QRCODE: Smartphone,
  VNPAY_SPOS_CARD: CreditCard
};
const METHOD_LABEL: Record<VnpaySposPaymentType, string> = {
  VNPAY_QRCODE: "Quét mã QR",
  VNPAY_SPOS_CARD: "Thanh toán thẻ"
};
const METHOD_ORDER: VnpaySposPaymentType[] = ["VNPAY_QRCODE", "VNPAY_SPOS_CARD"];

const VARIANT_TAG: Record<LinkVariant, { color?: string; icon?: typeof Check; label: string }> = {
  linked: { color: "success", icon: Check, label: "Đã liên kết" },
  unassigned: { label: "Chưa cấu hình" },
  disabled: { color: "error", icon: Ban, label: "Đã vô hiệu hóa" },
  notReady: { color: "warning", icon: TriangleAlert, label: "Chưa sẵn sàng thanh toán" }
};

const getSaveErrorMessage = (error: unknown) => {
  switch (getApiErrorCode(error)) {
    case "POS_ALREADY_MAPPED":
      return "Quầy này đã được gán một máy SmartPOS khác. Gỡ liên kết cũ trước.";
    case "TERMINAL_BUSY":
      return "Máy SmartPOS đang có yêu cầu thanh toán, chưa thể đổi liên kết. Thử lại sau khi giao dịch kết thúc.";
    default:
      return getApiErrorMessage(error, "Lưu liên kết SmartPOS thất bại");
  }
};

/**
 * Cài đặt › Cấu hình máy POS › "Liên kết SmartPOS": máy VNPay SmartPOS gán cho quầy (theo "Mã máy POS").
 * Thu ngân chỉ xem (`pos-config`); quản trị viên (`GET terminals` trả 200) được sửa liên kết. Electron
 * không lưu bí mật VNPay: mọi thay đổi ghi vào Payment Terminal trên backend.
 */
const SettingSmartPosLink = () => {
  const { message } = useAntdApp();
  const queryClient = useQueryClient();
  const posShortName = useSettingPosStore((state) => state.posShortName)?.trim() || "";
  const config = useSmartPosPosConfig(posShortName);
  const terminals = useQuery({
    queryKey: vnpaySposKeys.terminals(),
    queryFn: vnpaySposApi.listTerminals,
    retry: false,
    staleTime: 30_000
  });
  const canEdit = terminals.isSuccess;
  const [editing, setEditing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form] = Form.useForm<EditValues>();

  const mappedTerminal: VnpaySposTerminal | undefined = terminals.data?.find(
    (terminal) => terminal.posShortName === posShortName
  );
  const reason = config.data?.unavailableReason ?? null;
  const configTerminal = config.data?.terminal ?? null;

  useEffect(() => {
    if (!editing) return;
    form.setFieldsValue({
      terminalCode: mappedTerminal?.terminalCode,
      merchantId: "",
      terminalId: "",
      supportedPaymentTypes:
        mappedTerminal?.supportedPaymentTypes ?? configTerminal?.supportedPaymentTypes ?? [],
      isActive: mappedTerminal?.isActive ?? true
    });
  }, [configTerminal, editing, form, mappedTerminal]);

  // Backend cũ chưa có SmartPOS: màn Cài đặt giữ như hiện tại.
  if (reason === "BACKEND_UNSUPPORTED") return null;

  let variant: LinkVariant;
  if (config.data?.available) variant = "linked";
  else if (reason === "TERMINAL_DISABLED" || (mappedTerminal && !mappedTerminal.isActive)) {
    variant = "disabled";
  } else if (reason === "FEATURE_DISABLED" || reason === "PROVIDER_NOT_CONFIGURED") {
    variant = "notReady";
  } else variant = "unassigned";

  const deviceCode = configTerminal?.terminalCode ?? mappedTerminal?.terminalCode;
  const deviceName = configTerminal?.terminalName ?? mappedTerminal?.terminalName;
  const methods =
    configTerminal?.supportedPaymentTypes ?? mappedTerminal?.supportedPaymentTypes ?? [];
  const tag = VARIANT_TAG[variant];
  const TagIcon = tag.icon;
  const summary =
    variant === "linked"
      ? 'Sẵn sàng thanh toán: "SmartPOS" hiện ở màn bán vé.'
      : variant === "unassigned"
        ? "Máy POS này chưa được gán thiết bị SmartPOS."
        : variant === "disabled"
          ? 'Quản trị viên đã tắt liên kết; "SmartPOS" bị khóa ở màn bán vé.'
          : reason === "FEATURE_DISABLED"
            ? "Thanh toán VNPay SmartPOS đang tắt tại rạp."
            : "Rạp chưa cấu hình kết nối VNPay.";

  const terminalOptions = (terminals.data ?? []).map((terminal) => {
    const mappedElsewhere = !!terminal.posShortName && terminal.posShortName !== posShortName;
    return {
      value: terminal.terminalCode,
      disabled: mappedElsewhere,
      label: `${terminal.terminalCode} · ${terminal.terminalName}${
        mappedElsewhere ? ` (đang gán ${terminal.posShortName})` : ""
      }`
    };
  });

  const onSave = async (values: EditValues) => {
    const selected = terminals.data?.find((item) => item.terminalCode === values.terminalCode);
    if (!selected || !posShortName) return;
    setSaving(true);
    try {
      // Đổi máy: gỡ máy cũ khỏi quầy trước (mỗi quầy tối đa một SmartPOS).
      if (mappedTerminal && mappedTerminal.terminalCode !== selected.terminalCode) {
        await vnpaySposApi.upsertTerminal(mappedTerminal.terminalCode, {
          terminalName: mappedTerminal.terminalName,
          posShortName: null,
          merchantId: mappedTerminal.merchantId,
          terminalId: mappedTerminal.terminalId,
          supportedPaymentTypes: mappedTerminal.supportedPaymentTypes,
          isActive: mappedTerminal.isActive
        });
      }
      await vnpaySposApi.upsertTerminal(selected.terminalCode, {
        terminalName: selected.terminalName,
        posShortName,
        merchantId: values.merchantId?.trim() || selected.merchantId,
        terminalId: values.terminalId?.trim() || selected.terminalId,
        supportedPaymentTypes: values.supportedPaymentTypes,
        isActive: values.isActive
      });
      message.success("Lưu liên kết SmartPOS thành công");
      setEditing(false);
    } catch (error) {
      message.error(getSaveErrorMessage(error));
    } finally {
      setSaving(false);
      void queryClient.invalidateQueries({ queryKey: vnpaySposKeys.all });
    }
  };

  const header = (
    <SettingHeader
      title="Liên kết SmartPOS"
      description={`Thiết bị VNPay SmartPOS gán cho máy POS ${posShortName || "này"}.`}
      extra={
        canEdit && !editing ? (
          <Button icon={<Pencil size={16} />} onClick={() => setEditing(true)}>
            Sửa liên kết
          </Button>
        ) : undefined
      }
    />
  );

  if (config.isLoading) {
    return (
      <div className="space-y-4 pt-4" data-testid="smartpos-link">
        {header}
        <SettingCard>
          <div className="px-5 py-4">
            <Skeleton active paragraph={{ rows: 3 }} />
          </div>
        </SettingCard>
      </div>
    );
  }

  if (editing) {
    return (
      <div className="space-y-4 pt-4" data-testid="smartpos-link">
        {header}
        <Form<EditValues>
          form={form}
          name="setting-smartpos-link"
          onFinish={(values) => void onSave(values)}
          disabled={saving}
        >
          <SettingCard>
            <SettingRow
              title="Thiết bị SmartPOS"
              description="Máy thanh toán đặt tại quầy."
              required
            >
              <Form.Item<EditValues>
                name="terminalCode"
                className="mb-0!"
                rules={[{ required: true, message: "Chọn thiết bị SmartPOS" }]}
              >
                <Select
                  aria-label="Thiết bị SmartPOS"
                  options={terminalOptions}
                  placeholder={
                    terminalOptions.length ? "Chọn thiết bị" : "Chưa có máy SmartPOS nào"
                  }
                />
              </Form.Item>
            </SettingRow>
            <SettingRow title="Mã VNPay" description="Để trống nếu không đổi.">
              <div className="grid grid-cols-2 gap-2">
                <Form.Item<EditValues>
                  name="merchantId"
                  className="mb-0!"
                  rules={[{ pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }]}
                >
                  <Input
                    aria-label="VNPay Merchant Code"
                    className="font-mono"
                    placeholder={`Merchant ${maskVnpayCode(mappedTerminal?.merchantId)}`}
                    autoComplete="off"
                  />
                </Form.Item>
                <Form.Item<EditValues>
                  name="terminalId"
                  className="mb-0!"
                  rules={[{ pattern: VNPAY_CODE_PATTERN, message: "Mã không hợp lệ" }]}
                >
                  <Input
                    aria-label="VNPay Terminal Code"
                    className="font-mono"
                    placeholder={`Terminal ${maskVnpayCode(mappedTerminal?.terminalId)}`}
                    autoComplete="off"
                  />
                </Form.Item>
              </div>
            </SettingRow>
            <SettingRow title="Hình thức hỗ trợ" description="Chọn ít nhất một hình thức." required>
              <Form.Item<EditValues>
                name="supportedPaymentTypes"
                className="mb-0!"
                rules={[
                  { required: true, type: "array", min: 1, message: "Chọn ít nhất một hình thức" }
                ]}
              >
                <Checkbox.Group
                  options={METHOD_ORDER.map((value) => ({ value, label: METHOD_LABEL[value] }))}
                />
              </Form.Item>
            </SettingRow>
            <SettingRow title="Kích hoạt" description="Tắt để khóa SmartPOS.">
              <div className="flex items-center gap-2">
                <Form.Item<EditValues> name="isActive" valuePropName="checked" className="mb-0!">
                  <Switch aria-label="Kích hoạt SmartPOS" />
                </Form.Item>
                <Form.Item noStyle shouldUpdate={(prev, next) => prev.isActive !== next.isActive}>
                  {({ getFieldValue }) => (
                    <Text>{getFieldValue("isActive") ? "Đang bật" : "Đang tắt"}</Text>
                  )}
                </Form.Item>
              </div>
            </SettingRow>
          </SettingCard>
          <SettingActions>
            <Button onClick={() => setEditing(false)} disabled={saving}>
              Hủy thay đổi
            </Button>
            <Button type="primary" htmlType="submit" loading={saving}>
              Lưu liên kết
            </Button>
          </SettingActions>
        </Form>
      </div>
    );
  }

  return (
    <div className="space-y-4 pt-4" data-testid="smartpos-link">
      {header}
      <SettingCard>
        <SettingRow title="Trạng thái" description="Liên kết của máy này.">
          <div className="flex flex-wrap items-center gap-2" data-testid="smartpos-link-status">
            <Tag
              color={tag.color}
              className="m-0! font-semibold!"
              icon={
                TagIcon ? <TagIcon size={12} className="mr-1 inline align-[-2px]" /> : undefined
              }
            >
              {tag.label}
            </Tag>
            <Text type="secondary">{summary}</Text>
          </div>
        </SettingRow>
        <SettingRow title="Thiết bị SmartPOS" description="Máy thanh toán đặt tại quầy.">
          {deviceCode ? (
            <Text>
              <span className="font-mono">{deviceCode}</span>
              {deviceName ? ` · ${deviceName}` : ""}
            </Text>
          ) : (
            <Text type="secondary">—</Text>
          )}
        </SettingRow>
        <SettingRow title="Mã VNPay" description="Merchant Code / Terminal Code.">
          {mappedTerminal ? (
            <Text>
              <span className="font-mono">{maskVnpayCode(mappedTerminal.merchantId)}</span>
              <Text type="secondary"> / </Text>
              <span className="font-mono">{maskVnpayCode(mappedTerminal.terminalId)}</span>
            </Text>
          ) : (
            <Text type="secondary">
              {deviceCode && !canEdit ? "Chỉ quản trị viên xem được" : "—"}
            </Text>
          )}
        </SettingRow>
        <SettingRow title="Hình thức hỗ trợ" description='Khách chọn trên hộp "In vé".'>
          {methods.length ? (
            <div className="flex flex-wrap gap-2">
              {METHOD_ORDER.filter((value) => methods.includes(value)).map((value) => {
                const Icon = METHOD_ICON[value];
                return (
                  <Tag
                    key={value}
                    className="m-0!"
                    icon={<Icon size={12} className="mr-1 inline align-[-2px]" />}
                  >
                    {METHOD_LABEL[value]}
                  </Tag>
                );
              })}
            </div>
          ) : (
            <Text type="secondary">—</Text>
          )}
        </SettingRow>
      </SettingCard>
      {variant === "unassigned" && posShortName === DEFAULT_POS_SHORT_NAME && (
        <Alert
          type="warning"
          showIcon
          title={`Mã máy POS đang là giá trị mặc định ${DEFAULT_POS_SHORT_NAME}`}
          description='Đặt đúng mã quầy (ví dụ M3) ở phần "Cấu hình máy POS" phía trên để hệ thống tìm đúng liên kết SmartPOS. Nếu mã đã đúng, liên hệ quản trị viên để gán thiết bị.'
        />
      )}
      {variant === "notReady" && (
        <Alert
          type="warning"
          showIcon
          title="Chưa thể thanh toán qua SmartPOS"
          description={`${getSmartPosUnavailableMessage(reason)} Liên kết của máy vẫn được giữ; "SmartPOS" sẽ mở ở màn bán vé khi cấu hình hoàn tất.`}
        />
      )}
      {config.isError && (
        <Alert
          type="error"
          showIcon
          title="Không tải được trạng thái liên kết SmartPOS"
          action={
            <Button size="small" onClick={() => void config.refetch()}>
              Thử lại
            </Button>
          }
        />
      )}
      <p className="m-0 flex items-center gap-1.5 text-[13px] text-gray-500 dark:text-white/45">
        <Lock size={14} className="shrink-0" />
        {canEdit
          ? "Thay đổi được lưu vào Payment Terminal trên hệ thống; Electron không lưu mã VNPay."
          : "Liên kết do quản trị viên cấu hình trên hệ thống; thu ngân chỉ xem."}
      </p>
    </div>
  );
};

export default SettingSmartPosLink;
