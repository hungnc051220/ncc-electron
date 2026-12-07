import { useAntdApp } from "@renderer/hooks/useAntdApp";
import type { FestivalImpactWarning } from "@shared/types";
import { Alert } from "antd";
import { useCallback } from "react";
import { describeImpactWarning, filmDisplayName } from "./festival.utils";

export const ImpactWarningList = ({
  warnings,
  message
}: {
  warnings: FestivalImpactWarning[];
  message: string;
}) => (
  <div className="flex flex-col gap-3" data-testid="festival-impact-warnings">
    <p className="m-0">{message}</p>
    {warnings.length > 0 && (
      <ul className="m-0 max-h-64 list-disc overflow-y-auto pl-5">
        {warnings.map((warning) => (
          <li key={`${warning.kind}-${warning.filmId}`} className="mb-1">
            <span className="font-medium">{filmDisplayName(warning)}</span>:{" "}
            {describeImpactWarning(warning)}
          </li>
        ))}
      </ul>
    )}
    <Alert
      type="info"
      showIcon
      title="Không có suất chiếu, đơn hàng, ghế hay thanh toán nào bị hủy."
      description="Thay đổi này chỉ ảnh hưởng việc phim có hiện trên trang Liên hoan phim của website hay không. Khách vẫn mua/xem vé của các suất chiếu như bình thường."
    />
  </div>
);

/** Hỏi xác nhận khi thay đổi làm phim rời trang Liên hoan phim trong khi còn suất chiếu. */
export const useFestivalImpactConfirm = () => {
  const { modal } = useAntdApp();

  return useCallback(
    (warnings: FestivalImpactWarning[], message: string) =>
      new Promise<boolean>((resolve) => {
        modal.confirm({
          title: "Xác nhận ảnh hưởng hiển thị trên website",
          width: 620,
          content: <ImpactWarningList warnings={warnings} message={message} />,
          okText: "Vẫn tiếp tục",
          cancelText: "Quay lại",
          onOk: () => resolve(true),
          onCancel: () => resolve(false)
        });
      }),
    [modal]
  );
};
