import { useCreatePlanFilm } from "@renderer/hooks/planFilms/useCreatePlanFilm";
import { useDeletePlanFilm } from "@renderer/hooks/planFilms/useDeletePlanFilm";
import { useUpdatePlanFilm } from "@renderer/hooks/planFilms/useUpdatePlanCinema";
import { planFilmsKeys } from "@renderer/hooks/planFilms/keys";
import { useAntdApp } from "@renderer/hooks/useAntdApp";
import { getApiErrorMessage } from "@renderer/lib/apiError";
import type { PlanFilmProps } from "@shared/types";
import { useQueryClient } from "@tanstack/react-query";
import type { PlanWorkspace } from "./usePlanWorkspace";

const FilmList = ({ films, note }: { films: PlanFilmProps[]; note?: string }) => (
  <div className="max-h-60 overflow-y-auto rounded-md border border-(--ant-color-border-secondary)">
    {films.map((film) => (
      <div
        key={film.filmId}
        className="flex justify-between gap-3 border-b border-(--ant-color-border-secondary) px-3 py-1.5 last:border-b-0"
      >
        <span className="truncate">
          {film.film?.filmName} ({film.film?.versionCode})
        </span>
        {note && <span className="shrink-0 text-(--ant-color-text-secondary)">{note}</span>}
      </div>
    ))}
  </div>
);

/** Thêm, sắp xếp và xóa phim của kế hoạch. */
export const useFilmActions = (ws: PlanWorkspace) => {
  const { message, modal } = useAntdApp();
  const queryClient = useQueryClient();
  const createPlanFilm = useCreatePlanFilm();
  const updatePlanFilm = useUpdatePlanFilm();
  const deletePlanFilm = useDeletePlanFilm();
  // Backend xử lý từng phim, không có transaction: lỗi giữa chừng vẫn phải tải lại để thấy phần đã lưu.
  const refresh = () => void queryClient.invalidateQueries({ queryKey: planFilmsKeys.all });

  const add = async (filmIds: number[]): Promise<boolean> => {
    const fresh = filmIds.filter((id) => !ws.films.some((film) => film.filmId === id));
    if (fresh.length === 0) return true;
    try {
      await createPlanFilm.mutateAsync(
        [...ws.films.map((film) => film.filmId), ...fresh].map((filmId, order) => ({
          planCinemaId: ws.planId!,
          filmId,
          order
        }))
      );
      message.success(`Đã thêm ${fresh.length} phim vào kế hoạch`);
      return true;
    } catch (error) {
      message.error(getApiErrorMessage(error, "Thêm phim cho kế hoạch thất bại"));
      refresh();
      return false;
    }
  };

  const reorder = async (films: PlanFilmProps[]): Promise<boolean> => {
    try {
      await updatePlanFilm.mutateAsync({
        dto: films.map((film, order) => ({
          planCinemaId: ws.planId!,
          filmId: film.filmId,
          order
        }))
      });
      // Cùng một key: kéo liên tiếp nhiều phim thì chỉ có một thông báo, không xếp chồng.
      message.success({ key: "plan-film-order", content: "Đã lưu thứ tự phim" });
      return true;
    } catch (error) {
      message.error(getApiErrorMessage(error, "Thay đổi thứ tự phim trong kế hoạch thất bại"));
      refresh();
      return false;
    }
  };

  /** Phim còn suất chiếu bị backend từ chối xóa (và dừng cả lô), nên tách ra trước khi gửi. */
  const confirmRemove = (filmIds: number[], onDone?: () => void) => {
    const scheduled = new Set(ws.screenings.map((item) => item.filmId));
    const chosen = ws.films.filter((film) => filmIds.includes(film.filmId));
    const kept = chosen.filter((film) => scheduled.has(film.filmId));
    const removing = chosen.filter((film) => !scheduled.has(film.filmId));
    const keptBlock = kept.length > 0 && (
      <div className="space-y-1">
        <div className="text-(--ant-color-warning)">
          {kept.length} phim còn suất chiếu nên được giữ lại. Xóa hết suất của phim trước rồi mới
          xóa được phim.
        </div>
        <FilmList films={kept} note="Còn suất chiếu" />
      </div>
    );
    if (removing.length === 0) {
      modal.warning({
        className: "confirm-flush",
        title: "Chưa xóa được phim khỏi kế hoạch",
        okText: "Đã hiểu",
        width: 480,
        content: keptBlock
      });
      return;
    }
    modal.confirm({
      className: "confirm-flush",
      title: `Xóa ${removing.length} phim khỏi kế hoạch?`,
      okText: `Xóa ${removing.length} phim`,
      cancelText: "Hủy",
      okButtonProps: { danger: true },
      width: 480,
      content: (
        <div className="space-y-3">
          <FilmList films={removing} />
          {keptBlock}
          <div>Thao tác không thể thu hồi.</div>
        </div>
      ),
      onOk: async () => {
        try {
          await deletePlanFilm.mutateAsync({
            dto: removing.map((film) => ({
              planCinemaId: ws.planId!,
              filmId: film.filmId,
              order: 0
            }))
          });
          message.success("Xóa phim trong kế hoạch thành công");
          onDone?.();
        } catch (error) {
          message.error(getApiErrorMessage(error, "Xóa phim trong kế hoạch thất bại"));
          refresh();
        }
      }
    });
  };

  return { add, reorder, confirmRemove };
};
