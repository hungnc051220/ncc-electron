import { initApi } from "@renderer/api/client";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { usePermission } from "@renderer/permissions/usePermission";
import { disconnectSocket, initSocket } from "@renderer/socket/socket";
import { useAuthStore } from "@renderer/store/auth.store";
import { AppConfig } from "@shared/types";
import type { FormProps, InputRef } from "antd";
import { Button, Form, Input, Popconfirm, Segmented, Skeleton, Typography } from "antd";
import { useEffect, useRef, useState } from "react";
import { ENDPOINT_PRESETS, getEndpointMode, type EndpointMode } from "../endpointPresets";
import { SettingActions, SettingCard, SettingHeader, SettingRow } from "./SettingLayout";

const { Text } = Typography;

const toSocketUrl = (apiUrl: string) => {
  if (apiUrl.startsWith("https")) {
    return apiUrl.replace("https", "wss");
  }

  return apiUrl.replace("http", "ws");
};

const SettingEndpoint = () => {
  const { message } = useAntdApp();

  const [form] = Form.useForm<AppConfig>();
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [loadingConfig, setLoadingConfig] = useState(true);
  const [mode, setMode] = useState<EndpointMode>("custom");
  const urlInputRef = useRef<InputRef>(null);
  const logout = useAuthStore((s) => s.logout);
  const { can } = usePermission();
  const canUpdate = can("settings_endpoint", "configure");
  const apiBaseUrl = Form.useWatch("apiBaseUrl", form);
  const nextSocketUrl = apiBaseUrl ? toSocketUrl(apiBaseUrl) : config?.socketUrl || "";
  const isDirty = !!config && (apiBaseUrl ?? config.apiBaseUrl) !== config.apiBaseUrl;

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const currentConfig = await window.api.getConfig();
        setConfig(currentConfig);
        setMode(getEndpointMode(currentConfig.apiBaseUrl));
        form.setFieldsValue(currentConfig);
      } finally {
        setLoadingConfig(false);
      }
    };

    fetchConfig();
  }, [form]);

  const onFinish: FormProps<AppConfig>["onFinish"] = async (values) => {
    const nextApiBaseUrl = values.apiBaseUrl.trim();
    const nextConfig: AppConfig = {
      apiBaseUrl: nextApiBaseUrl,
      socketUrl: toSocketUrl(nextApiBaseUrl),
      theme: config?.theme || "light"
    };

    await window.api.setConfig(nextConfig);
    await initApi(nextConfig.apiBaseUrl);
    initSocket(nextConfig.socketUrl);
    setConfig(nextConfig);
    form.setFieldsValue(nextConfig);
    disconnectSocket();
    message.success("Lưu endpoint thành công. Vui lòng đăng nhập lại để áp dụng cấu hình mới");
    logout();
  };

  const onCancel = () => {
    if (!config) return;
    form.setFieldsValue(config);
    setMode(getEndpointMode(config.apiBaseUrl));
  };

  const onModeChange = (nextMode: EndpointMode) => {
    setMode(nextMode);
    const preset = ENDPOINT_PRESETS.find((item) => item.key === nextMode);

    if (preset) {
      form.setFieldsValue({ apiBaseUrl: preset.url });
      void form.validateFields(["apiBaseUrl"]).catch(() => undefined);
      return;
    }

    requestAnimationFrame(() => urlInputRef.current?.focus());
  };

  return (
    <div className="space-y-4 py-1">
      <SettingHeader
        title="Cấu hình Endpoint"
        description="Địa chỉ máy chủ mà ứng dụng kết nối tới."
      />

      <Form<AppConfig>
        form={form}
        name="setting-endpoint"
        onFinish={onFinish}
        autoComplete="off"
        disabled={!canUpdate}
      >
        <SettingCard>
          <SettingRow title="Môi trường" description="Máy chủ ứng dụng đang kết nối.">
            <Segmented<EndpointMode>
              aria-label="Môi trường"
              value={mode}
              onChange={onModeChange}
              disabled={!canUpdate || loadingConfig}
              options={[
                ...ENDPOINT_PRESETS.map((preset) => ({ label: preset.label, value: preset.key })),
                { label: "Tùy chỉnh", value: "custom" as const }
              ]}
            />
          </SettingRow>

          <SettingRow title="API Base URL" description="Địa chỉ API của hệ thống." required>
            {loadingConfig ? (
              <Skeleton.Input active block size="small" />
            ) : (
              <Form.Item<AppConfig>
                name="apiBaseUrl"
                className="mb-0!"
                rules={[{ required: true, whitespace: true, message: "Nhập endpoint" }]}
              >
                <Input
                  ref={urlInputRef}
                  aria-label="API Base URL"
                  readOnly={mode !== "custom"}
                  placeholder="Ví dụ: http://192.168.1.10:8080"
                />
              </Form.Item>
            )}
          </SettingRow>

          <SettingRow title="Socket URL" description="Kết nối realtime.">
            <Text className="break-all">{nextSocketUrl ? `${nextSocketUrl}/socket` : "-"}</Text>
          </SettingRow>
        </SettingCard>

        <SettingActions>
          <Button onClick={onCancel} disabled={!canUpdate || !isDirty}>
            Hủy thay đổi
          </Button>
          <Popconfirm
            title="Lưu endpoint mới?"
            description="Bạn sẽ phải đăng nhập lại sau khi lưu."
            okText="Lưu"
            cancelText="Hủy"
            onConfirm={() => form.submit()}
            disabled={!canUpdate || !isDirty || loadingConfig}
          >
            <Button type="primary" disabled={!canUpdate || !isDirty || loadingConfig}>
              Lưu cấu hình
            </Button>
          </Popconfirm>
        </SettingActions>
      </Form>
    </div>
  );
};

export default SettingEndpoint;
