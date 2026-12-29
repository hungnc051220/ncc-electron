// Bên trong iframe: khung ứng dụng (header 48px, nội dung, footer) và màn Lập kế hoạch chiếu phim thật.
import { UserOutlined } from "@ant-design/icons";
import logo from "@renderer/assets/images/logo-text.png";
import PlanCinemaPage from "@renderer/features/planCinema/PlanCinemaPage";
import { queryClient } from "@renderer/lib/queryClient";
import AntdProvider from "@renderer/providers/AntdProvider";
import { usePermissionStore } from "@renderer/store/permission.store";
import { useThemeStore } from "@renderer/store/theme.store";
import type { PermissionAction, PermissionAssignment } from "@shared/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { Avatar, Layout, Menu } from "antd";
import { useEffect } from "react";
import { MemoryRouter } from "react-router";
import { bump } from "./mock/db";
import { requestLog, scenario } from "./mock/client";
import { FRAME_READY, type FrameMessage, type Role } from "./protocol";

const ROLE_ACTIONS: Record<Exclude<Role, "full">, PermissionAction[]> = {
  planner: ["access", "list", "view", "create", "update", "delete"],
  approver: ["access", "list", "view", "update", "approve"],
  viewer: ["access", "list", "view"]
};
const applyRole = (role: Role) => {
  const assignments: PermissionAssignment[] =
    role === "full"
      ? []
      : [
          {
            permissionKey: "plan_cinema",
            actions: Object.fromEntries(
              ROLE_ACTIONS[role].map((action) => [action, true])
            ) as PermissionAssignment["actions"]
          }
        ];
  usePermissionStore.getState().setAssignments(assignments, role === "full");
};

const MENU = [
  "Hệ thống",
  "Quản lý danh sách",
  "Khách hàng",
  "Kế hoạch chiếu phim",
  "Bán vé",
  "Tra cứu",
  "Thống kê, báo cáo"
];

const FrameApp = () => {
  useEffect(() => {
    const onMessage = (event: MessageEvent<FrameMessage>) => {
      if (event.source !== window.parent || event.data?.source !== "plan-preview") return;
      const { settings } = event.data;
      useThemeStore.getState().setTheme(settings.theme);
      applyRole(settings.role);
      if (scenario.value !== settings.scenario) {
        scenario.value = settings.scenario;
        bump.value = 0;
        void queryClient.invalidateQueries();
      }
    };
    window.addEventListener("message", onMessage);
    window.parent.postMessage(FRAME_READY, "*");
    Object.assign(window, { __previewRequests: requestLog });
    return () => window.removeEventListener("message", onMessage);
  }, []);

  return (
    <AntdProvider>
      <QueryClientProvider client={queryClient}>
        <MemoryRouter initialEntries={["/plan-cinema"]}>
          <Layout className="h-screen">
            <header className="sticky top-0 z-50 flex h-12 w-full shrink-0 items-center gap-4 border-b border-transparent bg-white/80 px-4 shadow-sm backdrop-blur-xl min-[1361px]:gap-10 dark:border-white/10 dark:bg-slate-950/58">
              <img src={logo} alt="NCC" className="h-8 w-auto object-contain" />
              <Menu
                mode="horizontal"
                selectedKeys={["Kế hoạch chiếu phim"]}
                items={MENU.map((label) => ({ key: label, label }))}
                className="max-[1360px]:[&>li]:px-2!"
                style={{
                  background: "transparent",
                  minWidth: 0,
                  flex: "auto",
                  justifyContent: "center",
                  border: "none",
                  height: "100%"
                }}
              />
              <Avatar size={32} icon={<UserOutlined />} />
            </header>
            <Layout.Content className="min-h-0 flex-1 overflow-y-auto bg-app-bg text-app-text">
              <PlanCinemaPage />
            </Layout.Content>
            <footer className="mt-auto border-t border-slate-200/80 bg-white/80 px-4 py-4 lg:px-8 dark:border-white/12 dark:bg-slate-950/60">
              <p className="text-xs text-slate-500 dark:text-slate-300/75">
                Sản phẩm được phát triển bởi AN VUI JSC. Bản chạy thử, dữ liệu giả.
              </p>
            </footer>
          </Layout>
        </MemoryRouter>
      </QueryClientProvider>
    </AntdProvider>
  );
};
export default FrameApp;
