import { useEffect, useState } from "react";
import { FlaskConical } from "lucide-react";

/**
 * Bản cài DEV (build từ `develop` với `APP_RELEASE_CHANNEL=dev`, xem `.github/workflows/release-dev.yml`). Giá trị
 * được thay lúc build (`electron.vite.config.ts`); bản chính thức và `npm run dev` mặc định là `latest`.
 */
export const isDevReleaseBuild = process.env.APP_RELEASE_CHANNEL === "dev";

/** Nhãn "DEV" ở góc trên bên trái để phân biệt bản DEV với bản chính thức. Không hiện ở bản chính thức. */
const DevBuildBadge = ({ className = "" }: { className?: string }) => {
  const [version, setVersion] = useState("");

  useEffect(() => {
    if (!isDevReleaseBuild) return;
    window.api?.getVersion().then(setVersion);
  }, []);

  if (!isDevReleaseBuild) return null;

  return (
    <span
      data-testid="dev-build-badge"
      title={`Bản DEV dành cho kiểm thử${version ? ` · ${version}` : ""}. Không dùng để bán vé thật.`}
      className={`inline-flex shrink-0 items-center gap-1 rounded-md border border-amber-500/60 bg-amber-400 px-2 py-0.5 text-xs font-bold tracking-wider text-amber-950 shadow-[0_2px_8px_-2px_rgba(245,158,11,0.6)] select-none ${className}`}
    >
      <FlaskConical size={13} strokeWidth={2.5} aria-hidden />
      DEV
    </span>
  );
};

export default DevBuildBadge;
