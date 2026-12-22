"use client";

import { usePlanScreeningDetail } from "@renderer/hooks/planScreenings/usePlanScreeningDetail";
import { useHideApiEnvironmentBadge } from "@renderer/lib/apiEnvironmentBadgeVisibility";
import { ListSeat } from "@shared/types";
import { Spin } from "antd";
import { useState } from "react";
import { useSearchParams } from "react-router";
import Seats from "./planScreening/components/Seats";

const TicketSalesDiagramPage = () => {
  // Nhãn môi trường ở góc dưới bên phải đè lên thanh thao tác / chú thích ghế của màn này
  useHideApiEnvironmentBadge();
  const [searchParams] = useSearchParams();
  const planScreeningId = searchParams.get("plan-screening");
  const [selectedSeats, setSelectedSeats] = useState<ListSeat[]>([]);

  const { data, isFetching } = usePlanScreeningDetail(Number(planScreeningId));

  return (
    <Spin spinning={isFetching}>
      <div className="relative flex flex-col h-screen overflow-hidden select-none">
        <Seats data={data} selectedSeats={selectedSeats} setSelectedSeats={setSelectedSeats} />
      </div>
    </Spin>
  );
};

export default TicketSalesDiagramPage;
