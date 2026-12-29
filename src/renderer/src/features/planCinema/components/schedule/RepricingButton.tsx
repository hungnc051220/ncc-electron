import { Button } from "antd";
import dayjs from "dayjs";
import { useState } from "react";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";
import RepricingDialog from "../repricing/RepricingDialog";

/** "Đối chiếu giá suất chiếu" (chỉ đọc): chỉ hiện khi backend có `GET pricing/rules` và người dùng có quyền xem. */
const RepricingButton = ({ ws, date }: { ws: PlanWorkspace; date?: string }) => {
  const [open, setOpen] = useState(false);
  if (!ws.rules || !ws.can.view) return null;
  return (
    <>
      <Button onClick={() => setOpen(true)}>Đối chiếu giá</Button>
      {open && <RepricingDialog open initialDate={dayjs(date)} onClose={() => setOpen(false)} />}
    </>
  );
};

export default RepricingButton;
