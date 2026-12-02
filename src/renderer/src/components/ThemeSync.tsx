import { theme } from "antd";
import { useEffect } from "react";

export function ThemeSync({ appBg }: { appBg: string }) {
  const { token } = theme.useToken();

  useEffect(() => {
    const root = document.documentElement;

    root.style.setProperty("--app-bg", appBg);
    root.style.setProperty("--app-bg-container", token.colorBgContainer);
    root.style.setProperty("--app-text", token.colorText);
    root.style.setProperty("--app-border", token.colorBorder);
    root.style.setProperty("--app-primary", token.colorPrimary);
  }, [appBg, token]);

  return null;
}
