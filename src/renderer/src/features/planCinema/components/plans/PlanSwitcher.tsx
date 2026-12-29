import { DownOutlined } from "@ant-design/icons";
import type { PlanCinemaProps } from "@shared/types";
import { Popover } from "antd";
import { useEffect, useState } from "react";
import { statusGroupOf } from "../../lib/planStatus";
import PlanBrowser from "./PlanBrowser";

/** Tên kế hoạch đang mở; bấm hoặc Ctrl+K để tìm và chuyển kế hoạch. */
const PlanSwitcher = ({
  planId,
  plan,
  loading,
  onSelect
}: {
  planId?: number;
  plan?: PlanCinemaProps;
  /** Đang tải kế hoạch: chưa có tên thì để khung chờ, không ghi "Chọn kế hoạch". */
  loading?: boolean;
  onSelect: (planId: number) => void;
}) => {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((value) => !value);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  return (
    <Popover
      open={open}
      onOpenChange={setOpen}
      trigger="click"
      placement="bottomLeft"
      arrow={false}
      destroyOnHidden
      content={
        <div className="h-128 w-88">
          <PlanBrowser
            planId={planId}
            initialStatusGroup={statusGroupOf(plan?.status)}
            onSelect={(id) => {
              onSelect(id);
              setOpen(false);
            }}
          />
        </div>
      }
    >
      <button
        type="button"
        className="flex h-8 max-w-100 cursor-pointer items-center gap-2 rounded-md border border-app-border px-2.5 text-sm font-semibold text-app-text hover:border-primary"
      >
        {loading ? (
          <span
            role="status"
            aria-label="Đang tải tên kế hoạch"
            className="h-3 w-52 animate-pulse rounded-sm bg-(--ant-color-fill-secondary) motion-reduce:animate-none"
          />
        ) : (
          <span className="truncate">{plan?.name ?? "Chọn kế hoạch"}</span>
        )}
        <kbd className="hidden rounded-sm border border-app-border px-1 font-sans text-[10px] leading-4 font-normal text-(--ant-color-text-secondary) min-[1500px]:inline">
          Ctrl K
        </kbd>
        <DownOutlined className="text-[10px]" />
      </button>
    </Popover>
  );
};

export default PlanSwitcher;
