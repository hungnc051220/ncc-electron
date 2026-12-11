import AppBreadcrumb from "@renderer/components/AppBreadcrumb";
import PageHeader from "@renderer/components/PageHeader";
import RefreshButton from "@renderer/components/RefreshButton";
import { useCustomerRoles } from "@renderer/hooks/customerRoles/useCustomerRoles";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import { useRolePermissions } from "@renderer/hooks/permissions/useRolePermissions";
import { useUpdateRolePermissions } from "@renderer/hooks/permissions/useUpdateRolePermissions";
import { PERMISSION_ACTION_LABELS } from "@renderer/permissions/definitions";
import { usePermission } from "@renderer/permissions/usePermission";
import { buildPermissionMatrix } from "@renderer/permissions/utils";
import {
  BulkUpdateRolePermissionsRequest,
  PermissionAction,
  permissionActions,
  PermissionMatrixRow
} from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import type { MenuProps, TableProps } from "antd";
import { Alert, Button, Checkbox, Layout, Menu, Table } from "antd";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useAntdApp } from "@renderer/hooks/useAntdApp";

const { Content } = Layout;
type MenuItem = Required<MenuProps>["items"][number];

/**
 * Backend (G-1, PR #186): POST /api/pos/permissions/roles/update cần user_roles.update. Route /user-roles
 * chỉ cần user_roles.access, nên tài khoản chỉ có quyền xem thấy màn ở chế độ chỉ xem. Lời nhắc hiện sẵn
 * (không dùng Tooltip: nút bị vô hiệu không nhận hover, và màn POS có thể dùng cảm ứng).
 */
const READ_ONLY_HINT = "Chỉ xem: cần quyền Sửa để lưu thay đổi";

/**
 * Nhóm hệ thống Admin toàn quyền (`isFullAdmin` của POST /api/pos/permissions/roles, backend #186): có mọi
 * quyền hiện tại và tương lai, bất kể dữ liệu đã lưu của nhóm. Ma trận hiện đã cấp đủ, chỉ đọc và không lưu.
 */
const FULL_ADMIN_ROLE_NOTICE =
  "Nhóm Admin toàn quyền có mọi quyền hiện tại và tương lai. Ma trận chỉ để tham khảo, không sửa hoặc lưu được.";

const TABLE_SCROLL_Y = "calc(100vh - 265px)";
/** Thông báo Admin toàn quyền (Alert một dòng 40px + mb-3 12px) đẩy bảng xuống. */
const TABLE_SCROLL_Y_WITH_NOTICE = "calc(100vh - 317px)";

type PermissionTreeRow = {
  id: string;
  key: string;
  label: string;
  route?: string;
  module?: string;
  actions: PermissionAction[];
  values: Record<PermissionAction, boolean>;
  children?: PermissionTreeRow[];
  isGroup?: boolean;
};

const SETTINGS_PERMISSION_KEYS = [
  "settings_branch",
  "settings_pos",
  "settings_endpoint",
  "settings_interface"
];

const buildAggregateValues = (rows: PermissionTreeRow[]): Record<PermissionAction, boolean> =>
  permissionActions.reduce(
    (acc, action) => {
      const applicableRows = rows.filter((row) => row.actions.includes(action));
      acc[action] = applicableRows.length > 0 && applicableRows.every((row) => row.values[action]);
      return acc;
    },
    {} as Record<PermissionAction, boolean>
  );

const buildGroupRow = (
  id: string,
  label: string,
  children: PermissionTreeRow[],
  module?: string
): PermissionTreeRow => ({
  id,
  key: id,
  label,
  module,
  actions: permissionActions.filter((action) =>
    children.some((child) => child.actions.includes(action))
  ),
  values: buildAggregateValues(children),
  children,
  isGroup: true
});

const mapFeatureToTreeRow = (feature: PermissionMatrixRow): PermissionTreeRow => ({
  id: feature.id,
  key: feature.key,
  label: feature.label,
  route: feature.route,
  module: feature.module,
  actions: feature.actions,
  values: feature.values
});

const getLeafRows = (row: PermissionTreeRow): PermissionTreeRow[] => {
  if (!row.children?.length) {
    return [row];
  }

  return row.children.flatMap(getLeafRows);
};

const getLeafPermissionKeys = (row: PermissionTreeRow) => getLeafRows(row).map((item) => item.key);

const hasAnyDescendantValue = (row: PermissionTreeRow, action: PermissionAction) =>
  row.children?.some((child) =>
    child.actions.includes(action)
      ? child.values[action] || hasAnyDescendantValue(child, action)
      : hasAnyDescendantValue(child, action)
  ) ?? false;

const buildTreeRows = (rows: PermissionMatrixRow[]): PermissionTreeRow[] => {
  const grouped = rows.reduce(
    (acc, row) => {
      acc[row.module] = [...(acc[row.module] ?? []), row];
      return acc;
    },
    {} as Record<string, PermissionMatrixRow[]>
  );

  return Object.entries(grouped).map(([module, features]) => {
    if (module !== "Hệ thống") {
      return buildGroupRow(`group:${module}`, module, features.map(mapFeatureToTreeRow), module);
    }

    const systemSettingFeatures = features.filter((feature) =>
      SETTINGS_PERMISSION_KEYS.includes(feature.key)
    );
    const otherFeatures = features.filter(
      (feature) => !SETTINGS_PERMISSION_KEYS.includes(feature.key)
    );

    const children: PermissionTreeRow[] = otherFeatures.map(mapFeatureToTreeRow);

    if (systemSettingFeatures.length) {
      children.push(
        buildGroupRow(
          "group:system_settings",
          "Thiết lập hệ thống",
          systemSettingFeatures.map((feature) => ({
            ...mapFeatureToTreeRow(feature),
            label: feature.label.startsWith("Thiết lập hệ thống - ")
              ? feature.label.replace("Thiết lập hệ thống - ", "")
              : feature.label
          })),
          module
        )
      );
    }

    return buildGroupRow(`group:${module}`, module, children, module);
  });
};

/** Admin toàn quyền: mọi action của mọi tính năng đều được cấp. */
const grantAllActions = (rows: PermissionMatrixRow[]): PermissionMatrixRow[] =>
  rows.map((row) => {
    const values = { ...row.values };
    row.actions.forEach((action) => {
      values[action] = true;
    });

    return { ...row, values };
  });

const getRowToggleState = (row: PermissionTreeRow) => {
  const checked = row.actions.length > 0 && row.actions.every((action) => row.values[action]);
  const indeterminate = row.actions.some((action) => row.values[action]) && !checked;

  return { checked, indeterminate };
};

const UserRolesPage = () => {
  const { message } = useAntdApp();
  const { can } = usePermission();
  const canUpdate = can("user_roles", "update");

  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const [bodyData, setBodyData] = useState<PermissionMatrixRow[]>(buildPermissionMatrix());
  const queryClient = useQueryClient();

  const { data, isFetching: isFetchingRoles, refetch: refetchRoles } = useCustomerRoles();
  const {
    data: rolePermissions,
    isFetching: isFetchingRolePermissions,
    refetch: refetchRolePermissions
  } = useRolePermissions(
    selectedKey ? { roleIds: [Number(selectedKey)] } : undefined
  );
  const updateRolePermissions = useUpdateRolePermissions();

  // keepPreviousData: vừa đổi nhóm thì `rolePermissions` vẫn là của nhóm trước cho đến khi tải xong.
  const selectedRolePermissions = rolePermissions?.find(
    (role) => role.roleId === Number(selectedKey)
  );
  // Backend cũ không trả `isFullAdmin`: chỉ `true` mới là nhóm Admin toàn quyền.
  const isFullAdminRole = selectedRolePermissions?.isFullAdmin === true;
  const canEditMatrix = canUpdate && !isFullAdminRole;
  // Chỉ lưu khi đã tải quyền của đúng nhóm đang chọn (không gửi ma trận của nhóm trước sang nhóm mới).
  const canSave = canEditMatrix && !!selectedRolePermissions;

  useEffect(() => {
    if (!selectedKey && data?.length) {
      setSelectedKey(data[0].id.toString());
    }
  }, [data, selectedKey]);

  useEffect(() => {
    if (!selectedRolePermissions) return;

    const matrix = buildPermissionMatrix(selectedRolePermissions.permissions);
    setBodyData(selectedRolePermissions.isFullAdmin === true ? grantAllActions(matrix) : matrix);
  }, [selectedRolePermissions]);

  const items: MenuItem[] = [
    {
      key: "roles",
      label: "Nhóm người dùng",
      type: "group",
      children: data?.map((item) => ({
        key: item.id.toString(),
        label: item.name
      }))
    }
  ];

  const applyActionChange = useCallback(
    (
      rows: PermissionMatrixRow[],
      permissionKeys: string[],
      action: PermissionAction,
      checked: boolean
    ) =>
      rows.map((row) => {
        if (!permissionKeys.includes(row.key) || !row.actions.includes(action)) {
          return row;
        }

        const nextValues = {
          ...row.values,
          [action]: checked
        };

        if (action === "access" && !checked) {
          row.actions.forEach((supportedAction) => {
            nextValues[supportedAction] = false;
          });
        }

        if (action !== "access" && checked) {
          nextValues.access = true;
        }

        return {
          ...row,
          values: nextValues
        };
      }),
    []
  );

  const onTogglePermission = useCallback(
    (permissionKeys: string[], action: PermissionAction, checked: boolean) => {
      setBodyData((current) => applyActionChange(current, permissionKeys, action, checked));
    },
    [applyActionChange]
  );

  const onToggleAllActions = useCallback((permissionKeys: string[], checked: boolean) => {
    setBodyData((current) =>
      current.map((row) => {
        if (!permissionKeys.includes(row.key)) {
          return row;
        }

        const nextValues = { ...row.values };
        row.actions.forEach((action) => {
          nextValues[action] = checked;
        });

        return {
          ...row,
          values: nextValues
        };
      })
    );
  }, []);

  const visibleActions = permissionActions.filter((action) =>
    bodyData.some((row) => row.actions.includes(action))
  );
  // eslint-disable-next-line react-hooks/preserve-manual-memoization
  const treeData = useMemo(() => buildTreeRows(bodyData), [bodyData]);

  const baseColumns: NonNullable<TableProps<PermissionTreeRow>["columns"]> = [
    {
      title: "Chọn tất",
      key: "select-all",
      width: 90,
      align: "center",
      render: (_, record) => {
        const featureKeys = record.isGroup ? getLeafPermissionKeys(record) : [record.key];
        const { checked, indeterminate } = getRowToggleState(record);

        return (
          <Checkbox
            checked={checked}
            indeterminate={indeterminate}
            disabled={!canEditMatrix}
            onChange={(e) => onToggleAllActions(featureKeys, e.target.checked)}
          />
        );
      }
    },
    {
      title: "Tính năng",
      key: "label",
      dataIndex: "label",
      width: 320
    }
  ];

  const actionColumns: NonNullable<TableProps<PermissionTreeRow>["columns"]> = visibleActions.map(
    (action) => ({
      title: PERMISSION_ACTION_LABELS[action],
      key: action,
      align: "center",
      width: 80,
      render: (_, record) => {
        // Nhóm Admin toàn quyền: không để ô trống (action không áp dụng) trông như quyền chưa cấp.
        if (isFullAdminRole && !record.actions.includes(action)) return null;

        return (
          <Checkbox
            checked={record.values[action]}
            disabled={!canEditMatrix || !record.actions.includes(action)}
            indeterminate={
              record.isGroup && hasAnyDescendantValue(record, action) && !record.values[action]
            }
            onChange={(e) =>
              onTogglePermission(
                record.isGroup ? getLeafPermissionKeys(record) : [record.key],
                action,
                e.target.checked
              )
            }
          />
        );
      }
    })
  );

  const columns: TableProps<PermissionTreeRow>["columns"] = [...baseColumns, ...actionColumns];

  const onClick: MenuProps["onClick"] = (e) => {
    setSelectedKey(e.key);
  };

  const onUpdate = () => {
    if (!selectedKey || !canSave) return;

    const payload: BulkUpdateRolePermissionsRequest = [
      {
        roleId: Number(selectedKey),
        permissions: bodyData.map((row) => ({
          permissionKey: row.key,
          actions: row.actions.reduce(
            (acc, action) => {
              acc[action] = row.values[action];
              return acc;
            },
            {} as PermissionMatrixRow["values"]
          )
        }))
      }
    ];

    updateRolePermissions.mutate(payload, {
      onSuccess: () => {
        queryClient.setQueryData(
          ["role-permissions", JSON.stringify({ roleIds: [Number(selectedKey)] })],
          [
            {
              roleId: Number(selectedKey),
              roleName: data?.find((role) => role.id === Number(selectedKey))?.name ?? "",
              permissions: payload[0].permissions
            }
          ]
        );
        message.success("Lưu thông tin quyền người dùng thành công");
      },
      onError: (error: unknown) => {
        message.error(getApiErrorMessage(error, "Lưu thông tin quyền người dùng thất bại"));
      }
    });
  };

  return (
    <>
      <div className="space-y-4 flex-1 h-full p-4 pb-0 flex flex-col">
        <PageHeader
          left={<AppBreadcrumb />}
          right={
            <RefreshButton
              loading={isFetchingRoles || isFetchingRolePermissions}
              onRefresh={() => Promise.all([refetchRoles(), refetchRolePermissions()])}
            />
          }
        />

        <div className="flex-1">
          <Layout hasSider className="flex-1 h-full">
            <Menu
              selectedKeys={selectedKey ? [selectedKey] : []}
              onClick={onClick}
              style={{ width: 256 }}
              mode="inline"
              items={items}
              className="h-full"
            />
            <Layout>
              <Content className="bg-app-bg px-6">
                <div className="flex justify-between items-center mb-3">
                  <h4 className="text-sm text-gray-500">
                    Nhóm người dùng đang chọn:{" "}
                    <span className="font-semibold text-primary">
                      {data?.find((role) => role.id === Number(selectedKey))?.name}
                    </span>
                  </h4>
                  <div className="flex items-center gap-3">
                    {!canUpdate && <span className="text-xs text-gray-500">{READ_ONLY_HINT}</span>}
                    <Button
                      type="primary"
                      onClick={onUpdate}
                      disabled={!canSave}
                      loading={updateRolePermissions.isPending}
                    >
                      Lưu thay đổi
                    </Button>
                  </div>
                </div>
                {isFullAdminRole && (
                  <Alert className="mb-3" type="info" showIcon title={FULL_ADMIN_ROLE_NOTICE} />
                )}
                <Table
                  rowKey="id"
                  dataSource={treeData}
                  columns={columns}
                  bordered
                  size="small"
                  pagination={false}
                  scroll={{
                    x: "max-content",
                    y: isFullAdminRole ? TABLE_SCROLL_Y_WITH_NOTICE : TABLE_SCROLL_Y
                  }}
                  expandable={{
                    defaultExpandAllRows: true
                  }}
                />
              </Content>
            </Layout>
          </Layout>
        </div>
      </div>
    </>
  );
};

export default UserRolesPage;
