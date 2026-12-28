// Khung điều khiển bản chạy thử: sáng/tối, độ phân giải, vai trò, tình huống lỗi.
import {
  FullscreenOutlined,
  MoonOutlined,
  ReloadOutlined,
  SunOutlined,
  ZoomInOutlined,
  ZoomOutOutlined
} from "@ant-design/icons";
import AntdProvider from "@renderer/providers/AntdProvider";
import { useThemeStore } from "@renderer/store/theme.store";
import { Button, Select, Tooltip } from "antd";
import { useCallback, useEffect, useRef, useState } from "react";
import type { Scenario } from "./mock/client";
import { FRAME_READY, type FrameMessage, type FrameSettings, type Role } from "./protocol";

const SIZES = {
  fit: { label: "Vừa cửa sổ", width: 0, height: 0 },
  hd: { label: "1366×768", width: 1366, height: 768 },
  fhd: { label: "1920×1080", width: 1920, height: 1080 }
} as const;
type SizeKey = keyof typeof SIZES;

const Shell = () => {
  const { theme, setTheme } = useThemeStore();
  const [size, setSize] = useState<SizeKey>("fit");
  const [role, setRole] = useState<Role>("full");
  const [scenario, setScenario] = useState<Scenario>("normal");
  const [zoom, setZoom] = useState(1);
  const [frameKey, setFrameKey] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ width: 0, height: 0 });

  const settings: FrameSettings = { theme, role, scenario };
  const latest = useRef(settings);
  const send = useCallback(() => {
    const message: FrameMessage = { source: "plan-preview", settings: latest.current };
    frame.current?.contentWindow?.postMessage(message, "*");
  }, []);
  useEffect(() => {
    latest.current = { theme, role, scenario };
    send();
  }, [theme, role, scenario, send]);
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.data === FRAME_READY && event.source === frame.current?.contentWindow) send();
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [send]);
  useEffect(() => {
    const element = stage.current!;
    const observer = new ResizeObserver(() =>
      setBox({ width: element.clientWidth, height: element.clientHeight })
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  // Điện thoại: giữ khổ 1366×768, thu theo bề ngang, phóng to rồi cuộn để xem chi tiết.
  const compact = box.width > 0 && box.width < 1000;
  const { width, height } = SIZES[compact ? "hd" : size];
  const scale = compact
    ? (box.width / width) * zoom
    : width
      ? Math.min(1, box.width / width, box.height / height)
      : 1;
  const frameUrl =
    document.querySelector<HTMLMetaElement>('meta[name="preview-frame"]')?.content ??
    `${window.location.href.split(/[?#]/)[0]}?frame=1`;
  const themeButton = (
    <Tooltip title={theme === "dark" ? "Giao diện sáng" : "Giao diện tối"}>
      <Button
        icon={theme === "dark" ? <SunOutlined /> : <MoonOutlined />}
        onClick={() => setTheme(theme === "dark" ? "light" : "dark")}
        aria-label="Đổi sáng tối"
      />
    </Tooltip>
  );

  return (
    <div className="flex h-screen flex-col bg-(--ant-color-fill-secondary) text-app-text">
      {compact && (
        <div className="flex h-11 shrink-0 items-center gap-2 border-b border-app-border bg-app-bg-container px-2">
          <span className="min-w-0 flex-1 truncate font-medium">Lập kế hoạch chiếu phim</span>
          <Button
            icon={<ZoomOutOutlined />}
            disabled={zoom <= 1}
            onClick={() => setZoom(zoom - 0.5)}
            aria-label="Thu nhỏ trang"
          />
          <Button
            icon={<ZoomInOutlined />}
            disabled={zoom >= 4}
            onClick={() => setZoom(zoom + 0.5)}
            aria-label="Phóng to trang"
          />
          {themeButton}
        </div>
      )}
      <div
        className={`${compact ? "hidden" : "flex"} min-h-11 shrink-0 flex-wrap items-center gap-x-3 gap-y-1 border-b border-app-border bg-app-bg-container px-3 py-1.5`}
      >
        <span className="font-medium">Lập kế hoạch chiếu phim, dữ liệu giả</span>
        <div className="ml-auto flex items-center gap-2">
          <Select<SizeKey>
            className="w-32"
            value={size}
            onChange={setSize}
            options={(Object.keys(SIZES) as SizeKey[]).map((key) => ({
              value: key,
              label: SIZES[key].label
            }))}
            aria-label="Độ phân giải"
          />
          <Select<Role>
            className="w-32"
            value={role}
            onChange={setRole}
            options={[
              { value: "full", label: "Toàn quyền" },
              { value: "planner", label: "Người lập" },
              { value: "approver", label: "Người duyệt" },
              { value: "viewer", label: "Chỉ xem" }
            ]}
            aria-label="Vai trò"
          />
          <Select<Scenario>
            className="w-32"
            value={scenario}
            onChange={setScenario}
            options={[
              { value: "normal", label: "Bình thường" },
              { value: "stale", label: "Giá vừa đổi (409)" },
              { value: "slow", label: "Mạng chậm" },
              { value: "error", label: "Lỗi tải suất" }
            ]}
            aria-label="Tình huống"
          />
          {themeButton}
          <Tooltip title="Đặt lại dữ liệu mẫu">
            <Button
              icon={<ReloadOutlined />}
              onClick={() => setFrameKey((key) => key + 1)}
              aria-label="Đặt lại dữ liệu mẫu"
            />
          </Tooltip>
          <Tooltip title="Toàn màn hình">
            <Button
              icon={<FullscreenOutlined />}
              onClick={() => void frame.current?.requestFullscreen().catch(() => undefined)}
              aria-label="Toàn màn hình"
            />
          </Tooltip>
        </div>
      </div>
      <div
        ref={stage}
        className={`relative min-h-0 flex-1 ${compact ? "overflow-auto" : "overflow-hidden"}`}
      >
        {/* Khung đã thu nhỏ vẫn chiếm chỗ theo khổ gốc nên cần lớp bọc đúng kích thước để cuộn vừa đủ. */}
        <div
          className={compact ? "relative overflow-hidden" : "contents"}
          style={compact ? { width: width * scale, height: height * scale } : undefined}
        >
          <iframe
            key={frameKey}
            ref={frame}
            title="Màn Lập kế hoạch chiếu phim"
            src={frameUrl}
            allow="fullscreen"
            className="absolute border-0 bg-app-bg"
            style={
              width
                ? {
                    width,
                    height,
                    transformOrigin: "top left",
                    transform: `scale(${scale})`,
                    left: compact ? 0 : Math.max(0, (box.width - width * scale) / 2),
                    top: compact ? 0 : Math.max(0, (box.height - height * scale) / 2)
                  }
                : { width: "100%", height: "100%", left: 0, top: 0 }
            }
          />
        </div>
      </div>
    </div>
  );
};

const ShellApp = () => (
  <AntdProvider>
    <Shell />
  </AntdProvider>
);
export default ShellApp;
