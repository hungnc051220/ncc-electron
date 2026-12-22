import { getApiBaseUrl, subscribeApiBaseUrl } from "@renderer/api/client";
import { type ApiEnvironment, resolveApiEnvironment } from "@renderer/lib/apiEnvironment";
import { useApiEnvironmentBadgeHidden } from "@renderer/lib/apiEnvironmentBadgeVisibility";
import { useEffect, useState, useSyncExternalStore } from "react";

const ENVIRONMENT_STYLES: Record<
  ApiEnvironment,
  { label: string; badge: string; dot: string; halo: string }
> = {
  develop: {
    label: "Môi trường Develop",
    badge:
      "border-blue-200 bg-blue-50/95 text-blue-700 dark:border-blue-500/40 dark:bg-blue-950/85 dark:text-blue-200",
    dot: "bg-blue-500 dark:bg-blue-400",
    halo: "bg-blue-500/40"
  },
  production: {
    label: "Môi trường Production",
    badge:
      "border-red-300 bg-red-50/95 text-red-700 dark:border-red-500/50 dark:bg-red-950/85 dark:text-red-200",
    dot: "bg-red-500 dark:bg-red-400",
    halo: "bg-red-500/45"
  },
  custom: {
    label: "Môi trường Tùy chỉnh",
    badge:
      "border-slate-200 bg-slate-50/95 text-slate-600 dark:border-slate-600/60 dark:bg-slate-900/85 dark:text-slate-300",
    dot: "bg-slate-400",
    halo: "bg-slate-400/40"
  }
};

/** Khoảng cách (px) quanh nhãn: con trỏ vào vùng này thì nhãn mờ đi để nhìn rõ nội dung bên dưới. */
const FADE_DISTANCE = 24;

/** Mờ nhãn khi con trỏ đến gần. Nhãn không nhận chuột nên luôn bấm xuyên được nút bên dưới. */
const useFadeNearPointer = (element: HTMLElement | null) => {
  const [isNear, setIsNear] = useState(false);

  useEffect(() => {
    if (!element) return;
    let frame = 0;

    const onPointerMove = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => {
        const rect = element.getBoundingClientRect();
        setIsNear(
          event.clientX >= rect.left - FADE_DISTANCE &&
            event.clientX <= rect.right + FADE_DISTANCE &&
            event.clientY >= rect.top - FADE_DISTANCE &&
            event.clientY <= rect.bottom + FADE_DISTANCE
        );
      });
    };
    const onPointerLeave = () => setIsNear(false);

    window.addEventListener("pointermove", onPointerMove, { passive: true });
    document.documentElement.addEventListener("pointerleave", onPointerLeave);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", onPointerMove);
      document.documentElement.removeEventListener("pointerleave", onPointerLeave);
    };
  }, [element]);

  return isNear;
};

/**
 * Nhãn môi trường backend ở góc dưới bên phải, có trên mọi bản cài, theo Endpoint đang kết nối. Ẩn trong lúc mở màn
 * chọn ghế bán vé (`useHideApiEnvironmentBadge`), vì góc đó là thanh thao tác của màn này.
 */
const ApiEnvironmentBadge = () => {
  const apiBaseUrl = useSyncExternalStore(subscribeApiBaseUrl, getApiBaseUrl);
  const isHidden = useApiEnvironmentBadgeHidden();
  const [element, setElement] = useState<HTMLDivElement | null>(null);
  const isNear = useFadeNearPointer(element);
  const environment = resolveApiEnvironment(apiBaseUrl);
  const style = ENVIRONMENT_STYLES[environment];

  if (isHidden) return null;

  return (
    <div
      ref={setElement}
      role="status"
      aria-label={style.label}
      data-testid="api-environment-badge"
      data-environment={environment}
      className={`pointer-events-none fixed right-3 bottom-3 z-900 inline-flex items-center gap-1.5 rounded-full border py-1 pr-3 pl-2.5 text-xs leading-4 font-semibold whitespace-nowrap shadow-[0_6px_20px_-8px_rgba(15,23,42,0.45)] backdrop-blur-md transition-opacity duration-150 select-none ${style.badge} ${isNear ? "opacity-15" : "opacity-100"}`}
    >
      <span className="relative flex size-2 shrink-0" aria-hidden>
        {environment === "production" ? (
          <span className={`absolute inset-0 animate-ping rounded-full ${style.halo}`} />
        ) : null}
        <span className={`relative inline-flex size-2 rounded-full ${style.dot}`} />
      </span>
      {style.label}
    </div>
  );
};

export default ApiEnvironmentBadge;
