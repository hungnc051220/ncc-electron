import type { Partner, PartnerConnectionInfo } from "@shared/types";
import { Alert, Button, Spin, Typography } from "antd";
import {
  classifyPartnerError,
  formatClockSkew,
  getUnavailableMessage,
  WHITELIST_RULE_TEXT
} from "../partner.utils";
import CopyButton from "./CopyButton";
import { PartnerEnvironmentTag } from "./PartnerTags";

const { Text } = Typography;

interface PartnerGuideTabProps {
  partner: Partner;
  connectionInfo: PartnerConnectionInfo | undefined;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
}

/** Header mỗi request đã ký (backend `partner-api.decorators.ts`). */
const SIGNING_HEADERS = [
  { name: "X-NCC-Api-Key", text: "API Key được cấp (công khai)." },
  {
    name: "X-NCC-Timestamp",
    text: "Thời điểm ký, Unix giây; lệch quá giới hạn so với giờ NCC bị từ chối (đồng bộ NTP)."
  },
  {
    name: "X-NCC-Nonce",
    text: "Giá trị ngẫu nhiên dùng MỘT lần (16–64 ký tự A–Z a–z 0–9 _ -); gửi lại cũng phải tạo nonce mới."
  },
  {
    name: "X-NCC-Signature",
    text: "HMAC-SHA256 (hex chữ thường) của canonical request, khoá bằng Secret Key; cách dựng canonical request theo đặc tả."
  }
];

const GuideValue = ({ value, label }: { value: string | null; label: string }) =>
  value ? (
    <span className="flex min-w-0 items-center gap-1">
      <Text className="min-w-0 break-all">{value}</Text>
      <CopyButton
        value={value}
        label={`Sao chép ${label}`}
        successMessage={`Đã sao chép ${label}`}
      />
    </span>
  ) : (
    <Text type="secondary">Chưa cấu hình</Text>
  );

/**
 * Tab "Hướng dẫn kết nối" (`GET connection-info`): Base URL, thuật toán ký, lệch giờ tối đa, giới hạn request của máy
 * chủ đang kết nối. Không có secret, không có host nội bộ.
 */
const PartnerGuideTab = ({
  partner,
  connectionInfo: info,
  loading,
  error,
  onRetry
}: PartnerGuideTabProps) => {
  if (!info) {
    if (error)
      return (
        <Alert
          type="error"
          showIcon
          title={classifyPartnerError(error, "Không tải được hướng dẫn kết nối").message}
          action={
            <Button size="small" onClick={onRetry}>
              Thử lại
            </Button>
          }
        />
      );
    return loading ? <Spin className="mt-10 block" /> : null;
  }

  return (
    <div className="flex h-full min-h-0 flex-col gap-3 overflow-y-auto pb-4">
      {!info.available && (
        <Alert type="warning" showIcon title={getUnavailableMessage(info.unavailableReason)} />
      )}
      <section className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
        <h3 className="mt-0 mb-2 text-sm font-semibold">Thông số kết nối của máy chủ này</h3>
        <dl className="m-0 grid grid-cols-[max-content_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-sm">
          <dt className="text-slate-500 dark:text-slate-400">Môi trường</dt>
          <dd className="m-0">
            <PartnerEnvironmentTag environment={info.environment} />
          </dd>
          <dt className="text-slate-500 dark:text-slate-400">Base URL</dt>
          <dd className="m-0 min-w-0">
            <GuideValue value={info.baseUrl} label="Base URL" />
          </dd>
          <dt className="text-slate-500 dark:text-slate-400">Đặc tả API</dt>
          <dd className="m-0">Phiên bản {info.specVersion}</dd>
          <dt className="text-slate-500 dark:text-slate-400">Thuật toán ký</dt>
          <dd className="m-0">
            <GuideValue value={info.signatureAlgorithm} label="thuật toán ký" />
          </dd>
          <dt className="text-slate-500 dark:text-slate-400">Lệch giờ tối đa</dt>
          <dd className="m-0">{formatClockSkew(info.maxClockSkewSeconds)}</dd>
          <dt className="text-slate-500 dark:text-slate-400">Giới hạn request</dt>
          <dd className="m-0">
            Mặc định {info.defaultRateLimitPerMinute} request/phút
            {partner.effectiveRateLimitPerMinute !== null &&
              ` · ${partner.name}: ${partner.effectiveRateLimitPerMinute} request/phút${
                partner.rateLimitPerMinute !== null ? " (riêng)" : ""
              }`}
          </dd>
        </dl>
      </section>
      <section className="rounded-lg border border-slate-200 p-3 dark:border-app-border">
        <h3 className="mt-0 mb-2 text-sm font-semibold">Các bước cho đại lý</h3>
        <ol className="m-0 space-y-1 pl-5 text-sm">
          <li>
            Bàn giao API Key và Secret Key qua kênh bảo mật (Secret Key chỉ hiện một lần khi cấp ở
            tab Bảo mật kết nối).
          </li>
          <li>
            Lấy IP máy chủ gọi API của đại lý để nhập vào IP Whitelist ({WHITELIST_RULE_TEXT}).
          </li>
          <li>
            Mỗi request gửi tới Base URL kèm 4 header:
            <ul className="mt-1 mb-0 list-disc space-y-0.5 pl-5">
              {SIGNING_HEADERS.map((header) => (
                <li key={header.name}>
                  <b>{header.name}</b>: {header.text}
                </li>
              ))}
            </ul>
          </li>
          <li>
            Vượt giới hạn request: máy chủ trả 429 RATE_LIMITED kèm header Retry-After; chờ rồi gửi
            lại với nonce mới.
          </li>
        </ol>
      </section>
    </div>
  );
};

export default PartnerGuideTab;
