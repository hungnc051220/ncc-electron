/** Ctrl trên Windows, ⌘ trên macOS (POS chạy Windows; giữ đúng khi dev trên Mac). */
const MOD = typeof navigator !== "undefined" && /Mac/.test(navigator.platform) ? "⌘" : "Ctrl";

/** Nhãn tooltip kèm phím tắt, ví dụ tip("Đậm", "Mod+B") → "Đậm (Ctrl+B)". */
export const tip = (label: string, shortcut?: string) =>
  shortcut ? `${label} (${shortcut.replace("Mod", MOD)})` : label;
