/**
 * `roleIds` of the staff API is the comma-separated `string_agg` of the user's role ids ("3,5").
 * Blank parts and anything but a positive integer are dropped, so "" gives [] (not [0]).
 */
export const parseRoleIds = (value: string | null | undefined): number[] =>
  String(value ?? "")
    .split(",")
    .map((part) => part.trim())
    .filter((part) => part !== "")
    .map(Number)
    .filter((id) => Number.isInteger(id) && id > 0);

/** Same set of roles, whatever the order or duplicates. */
export const sameRoleIds = (left: readonly number[], right: readonly number[]): boolean => {
  const a = new Set(left);
  const b = new Set(right);
  return a.size === b.size && [...a].every((id) => b.has(id));
};
