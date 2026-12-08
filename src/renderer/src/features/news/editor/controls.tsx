import { ColorPicker, Tooltip } from "antd";
import type { ReactNode } from "react";

/** Ctrl trên Windows, ⌘ trên macOS (POS chạy Windows; giữ đúng khi dev trên Mac). */
export const MOD =
  typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";

export const tip = (label: string, shortcut?: string) =>
  shortcut ? `${label} (${shortcut.replace("Mod", MOD)})` : label;

interface ToolButtonProps {
  label: string;
  shortcut?: string;
  icon: ReactNode;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children?: ReactNode;
}

/** Nút công cụ: `mousedown` không lấy focus khỏi trình soạn (giữ vùng chọn). */
export const ToolButton = ({
  label,
  shortcut,
  icon,
  active,
  disabled,
  onClick,
  children
}: ToolButtonProps) => (
  <Tooltip title={tip(label, shortcut)} mouseEnterDelay={0.35}>
    <button
      type="button"
      aria-label={label}
      aria-pressed={active}
      disabled={disabled}
      className={`news-tool-btn${active ? " is-active" : ""}`}
      onMouseDown={(event) => event.preventDefault()}
      onClick={onClick}
    >
      {icon}
      {children}
    </button>
  </Tooltip>
);

export const ToolGroup = ({ children }: { children: ReactNode }) => (
  <div className="news-toolbar-group">{children}</div>
);

export const COLOR_PRESETS = [
  "#000000",
  "#434343",
  "#666666",
  "#999999",
  "#cccccc",
  "#ffffff",
  "#d32f2f",
  "#ff6600",
  "#f9a825",
  "#2e7d32",
  "#00c853",
  "#1565c0",
  "#00b0ff",
  "#6a1b9a",
  "#c2185b",
  "#795548"
];

interface ColorButtonProps {
  label: string;
  icon: ReactNode;
  value: string | null;
  disabled?: boolean;
  onChange: (color: string) => void;
  onClear: () => void;
}

/** Màu chữ/màu nền: bảng màu nhanh + chọn màu tùy ý + "Bỏ màu". */
export const ColorButton = ({
  label,
  icon,
  value,
  disabled,
  onChange,
  onClear
}: ColorButtonProps) => (
  <ColorPicker
    value={value ?? undefined}
    disabled={disabled}
    allowClear
    disabledAlpha
    destroyOnHidden
    presets={[{ label: "Màu thường dùng", colors: COLOR_PRESETS, defaultOpen: true }]}
    onChangeComplete={(color) => onChange(color.toHexString())}
    onClear={onClear}
  >
    <span>
      <Tooltip title={label} mouseEnterDelay={0.35}>
        <button
          type="button"
          aria-label={label}
          disabled={disabled}
          className="news-tool-btn flex-col gap-0!"
          onMouseDown={(event) => event.preventDefault()}
        >
          {icon}
          <span className="news-color-swatch" style={{ background: value ?? "transparent" }} />
        </button>
      </Tooltip>
    </span>
  </ColorPicker>
);
