import { theme } from "antd";
import {
  Ban,
  CircleCheck,
  CircleHelp,
  CircleX,
  Clock,
  Hourglass,
  LoaderCircle,
  Nfc,
  Scale,
  Smartphone
} from "lucide-react";
import type { CSSProperties, ReactNode } from "react";
import type { SmartPosStatusIcon, SmartPosTone } from "../smartPosUi";

type ToneColors = { bg: string; border: string; icon: string; title: string };

/**
 * Màu semantic của design system (token antd, tự đổi theo light/dark): nền pastel `color*Bg`, viền
 * `color*Border`, icon màu chuẩn, tiêu đề bậc đậm (`color*TextActive`) để đủ tương phản.
 */
export const useSmartPosToneColors = (tone: SmartPosTone): ToneColors => {
  const { token } = theme.useToken();
  switch (tone) {
    case "success":
      return {
        bg: token.colorSuccessBg,
        border: token.colorSuccessBorder,
        icon: token.colorSuccess,
        title: token.colorSuccessTextActive
      };
    case "info":
      return {
        bg: token.colorInfoBg,
        border: token.colorInfoBorder,
        icon: token.colorInfo,
        title: token.colorInfoTextActive
      };
    case "warning":
      return {
        bg: token.colorWarningBg,
        border: token.colorWarningBorder,
        icon: token.colorWarning,
        title: token.colorWarningTextActive
      };
    case "error":
      return {
        bg: token.colorErrorBg,
        border: token.colorErrorBorder,
        icon: token.colorError,
        title: token.colorErrorTextActive
      };
    default:
      return {
        bg: token.colorFillAlter,
        border: token.colorBorder,
        icon: token.colorTextTertiary,
        title: token.colorText
      };
  }
};

/** Tag trạng thái (antd preset) cùng tông với hộp trạng thái. */
export const SMART_POS_TAG_COLOR: Record<SmartPosTone, string | undefined> = {
  success: "success",
  info: "processing",
  warning: "warning",
  error: "error",
  neutral: undefined
};

const ICONS: Record<SmartPosStatusIcon, typeof Nfc> = {
  loader: LoaderCircle,
  card: Nfc,
  qr: Smartphone,
  hourglass: Hourglass,
  help: CircleHelp,
  check: CircleCheck,
  x: CircleX,
  ban: Ban,
  clock: Clock,
  scale: Scale
};

interface SmartPosStatusCardProps {
  tone: SmartPosTone;
  icon: SmartPosStatusIcon;
  spin?: boolean;
  title: ReactNode;
  description: ReactNode;
  /** Đồng hồ bên phải ("Đã chờ 0:42"). */
  timer?: { label: string; value: string } | null;
  /** Dữ liệu cũ khi mất kết nối: giữ màu nhưng mờ đi. */
  stale?: boolean;
  children?: ReactNode;
  testId?: string;
}

const SmartPosStatusCard = ({
  tone,
  icon,
  spin,
  title,
  description,
  timer,
  stale,
  children,
  testId = "spos-status"
}: SmartPosStatusCardProps) => {
  const colors = useSmartPosToneColors(tone);
  const Icon = ICONS[icon];
  const style: CSSProperties = { background: colors.bg, borderColor: colors.border };

  return (
    <section
      data-testid={testId}
      data-tone={tone}
      className={`flex items-start gap-3 rounded-xl border px-4 py-3 ${stale ? "opacity-55" : ""}`}
      style={style}
    >
      <Icon
        size={28}
        aria-hidden="true"
        className={`mt-px shrink-0 ${spin ? "animate-spin" : ""}`}
        style={{ color: colors.icon }}
      />
      <div className="min-w-0 flex-1">
        <p className="text-[15px] font-semibold" style={{ color: colors.title }}>
          {title}
        </p>
        <p className="mt-px text-[13px] text-trunks dark:text-white/65">{description}</p>
        {children}
      </div>
      {timer && (
        <div className="ml-auto shrink-0 text-right">
          <p className="text-[11px] tracking-[0.06em] text-gray-500 uppercase dark:text-white/45">
            {timer.label}
          </p>
          <span
            data-testid="spos-timer"
            className="inline-block rounded-lg border bg-white px-2.5 py-px font-mono text-lg font-bold tabular-nums dark:bg-[#141414]"
            style={{ borderColor: colors.border, color: colors.title }}
          >
            {timer.value}
          </span>
        </div>
      )}
    </section>
  );
};

export default SmartPosStatusCard;
