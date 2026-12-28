import { parseTime } from "./schedule";

/** "9h30 p3, 14:00 p1-3" → các suất; phần không đọc được trả về ở `errors`. */
export const parseCellEntry = (text: string, rooms: { id: number; name: string }[]) => {
  const errors: string[] = [];
  const slots = text
    .split(/[,;\n]+/)
    .map((part) => part.trim())
    .filter(Boolean)
    .flatMap((part) => {
      const match = part.match(/^(\S+)\s+p?(?:hòng|hong)?\s*(\d+)(?:\s*-\s*p?(\d+))?$/i);
      const start = match ? parseTime(match[1]) : null;
      const from = Number(match?.[2]);
      const to = Number(match?.[3] ?? from);
      const picked = rooms.filter((item) => {
        const number = Number(item.name.match(/\d+/)?.[0]);
        return number >= from && number <= to;
      });
      if (start === null || !picked.length) {
        errors.push(part);
        return [];
      }
      return picked.map((room) => ({ start, roomId: room.id }));
    });
  return { slots, errors };
};
