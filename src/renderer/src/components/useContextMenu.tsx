import type { MenuProps } from "antd";
import { Dropdown } from "antd";
import { useCallback, useEffect, useState } from "react";
import { createPortal } from "react-dom";

export type ContextMenuItems = NonNullable<MenuProps["items"]>;
type ContextMenuContent = {
  /** Đối tượng đang mở menu, để màn hình tô sáng đúng chỗ. */
  key: string;
  /** Dòng đầu, không bấm được: nói rõ menu đang áp dụng cho cái gì. */
  title?: React.ReactNode;
  items: ContextMenuItems;
};

/** Bỏ vạch ngăn ở đầu, cuối và vạch liền nhau, vì các nhóm có thể trống theo quyền. */
const tidy = (items: ContextMenuItems) => {
  const isDivider = (item: ContextMenuItems[number]) => item?.type === "divider";
  return items
    .filter(Boolean)
    .filter((item, index, list) => !isDivider(item) || (index > 0 && !isDivider(list[index - 1])))
    .filter((item, index, list) => !isDivider(item) || index < list.length - 1);
};

/**
 * Menu chuột phải dùng chung: một menu cho cả màn hình, mở tại con trỏ. Trong ô nhập và khi đang bôi đen chữ thì nhường
 * cho menu Sao chép / Dán của ứng dụng (main process).
 */
export const useContextMenu = () => {
  const [state, setState] = useState<
    (ContextMenuContent & { x: number; y: number; id: number }) | null
  >(null);
  const close = useCallback(() => setState(null), []);

  const show = useCallback((event: React.MouseEvent, content: ContextMenuContent) => {
    const target = event.target as HTMLElement;
    // Popup gắn ở body vẫn nổi sự kiện React lên component cha.
    if (!event.currentTarget.contains(target)) return;
    if (target.closest("input, textarea, [contenteditable=true]")) return;
    if (window.getSelection()?.toString().trim()) return;
    event.preventDefault();
    event.stopPropagation();
    const items = tidy(content.items);
    if (!items.length) {
      setState(null);
      return;
    }
    // Phím Menu / Shift+F10 không có tọa độ con trỏ: mở ngay dưới phần tử đang focus.
    const rect = target.getBoundingClientRect();
    const isKeyboard = event.clientX === 0 && event.clientY === 0;
    setState((current) => ({
      ...content,
      items,
      x: isKeyboard ? rect.left : event.clientX,
      y: isKeyboard ? rect.bottom : event.clientY,
      id: (current?.id ?? 0) + 1
    }));
  }, []);

  const isOpen = state !== null;
  useEffect(() => {
    if (!isOpen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      close();
    };
    window.addEventListener("keydown", onKey, { capture: true });
    window.addEventListener("wheel", close, { passive: true });
    window.addEventListener("resize", close);
    return () => {
      window.removeEventListener("keydown", onKey, { capture: true });
      window.removeEventListener("wheel", close);
      window.removeEventListener("resize", close);
    };
  }, [close, isOpen]);

  const node =
    state &&
    createPortal(
      <Dropdown
        key={state.id}
        open
        trigger={["click"]}
        placement="bottomLeft"
        onOpenChange={(open) => !open && close()}
        styles={{ root: { minWidth: 232, maxWidth: 340 } }}
        menu={{
          items: [
            ...(state.title
              ? [{ key: "context-title", type: "group" as const, label: state.title }]
              : []),
            ...state.items
          ],
          onClick: close
        }}
        popupRender={(menu) => (
          <div
            onContextMenu={(event) => {
              event.preventDefault();
              event.stopPropagation();
            }}
          >
            {menu}
          </div>
        )}
      >
        <span className="fixed size-px" style={{ left: state.x, top: state.y }} />
      </Dropdown>,
      document.body
    );

  return { show, close, node, isOpen, activeKey: state?.key };
};
export type ContextMenu = ReturnType<typeof useContextMenu>;
