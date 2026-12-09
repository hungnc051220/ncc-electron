import { useLocation, useParams } from "react-router";

export const useNewsIdParam = () => {
  const { id } = useParams();
  const number = Number(id);
  return Number.isInteger(number) && number > 0 ? number : null;
};

/** Trang danh sách để quay về (giữ tab/bộ lọc nếu đến từ danh sách). */
export const useReturnTo = () => {
  const location = useLocation();
  const returnTo = (location.state as { returnTo?: unknown } | null)?.returnTo;
  return typeof returnTo === "string" && returnTo.startsWith("/news") ? returnTo : "/news";
};
