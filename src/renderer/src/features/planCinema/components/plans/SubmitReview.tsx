import { WarningFilled } from "@ant-design/icons";
import {
  blockLabel,
  findBlocking,
  formatDay,
  formatRange,
  roomShort,
  type Screening
} from "../../lib/schedule";
import type { PlanWorkspace } from "../../hooks/usePlanWorkspace";

/** Suất trùng phòng, trùng giờ: mỗi cặp trong kế hoạch chỉ nêu một lần, kèm suất trùng với kế hoạch khác. */
export const listClashes = (ws: Pick<PlanWorkspace, "screenings" | "others">) => {
  const inOrder = [...ws.screenings].sort(
    (a, b) => a.date.localeCompare(b.date) || a.start - b.start || a.id - b.id
  );
  const position = new Map(inOrder.map((item, index) => [item.id, index]));
  return inOrder.flatMap((item, index) => {
    const inPlan =
      item.conflictWith && position.get(item.conflictWith.id)! < index ? item.conflictWith : null;
    return [inPlan, findBlocking(ws.others, item)]
      .filter((other): other is Screening => other !== null)
      .map((other) => ({ key: `${item.id}-${other.id}`, item, other }));
  });
};

const Section = ({ title, children }: { title: string; children: React.ReactNode }) => (
  <section>
    <div className="mb-1 flex items-center gap-1.5 font-medium">
      <WarningFilled className="text-(--ant-color-warning)" />
      {title}
    </div>
    <ul className="m-0 max-h-44 list-none overflow-y-auto rounded-md border border-(--ant-color-border-secondary) p-0">
      {children}
    </ul>
  </section>
);
const rowClass = "border-b border-(--ant-color-border-secondary) px-3 py-1.5 last:border-b-0";

/** Phần rà soát trong hộp xác nhận Gửi duyệt. Chỉ nhắc, không chặn gửi. */
const SubmitReview = ({ ws }: { ws: PlanWorkspace }) => {
  const clashes = listClashes(ws);
  const scheduled = new Set(ws.screenings.map((item) => item.filmId));
  const emptyFilms = ws.films.filter((film) => !scheduled.has(film.filmId));
  return (
    <>
      {clashes.length > 0 && (
        <Section title={`${clashes.length} chỗ trùng phòng, trùng giờ`}>
          {clashes.map(({ key, item, other }) => (
            <li key={key} className={rowClass}>
              <div className="tabular-nums">
                {formatDay(item.date)} · {roomShort(item.roomName)} ·{" "}
                {formatRange(item.start, item.end)} · {item.filmName}
              </div>
              <div className="text-(--ant-color-error)">Trùng với {blockLabel(other)}</div>
            </li>
          ))}
        </Section>
      )}
      {emptyFilms.length > 0 && (
        <Section title={`${emptyFilms.length} phim chưa có suất chiếu`}>
          {emptyFilms.map((film) => (
            <li key={film.filmId} className={rowClass}>
              {film.film?.filmName} ({film.film?.versionCode})
            </li>
          ))}
        </Section>
      )}
      {ws.isIncomplete && (
        <div className="text-(--ant-color-warning)">
          Dữ liệu chưa tải đủ, danh sách trên có thể thiếu. Bấm Làm mới dữ liệu rồi gửi lại.
        </div>
      )}
    </>
  );
};

export default SubmitReview;
