// The two days a new draft of Field Notes covers, as the New Draft box on /admin/drafts asks for
// them and as the site checks them again before anything starts. All days are UTC, written
// 2026-11-20. This file is read by the page's script and by the server, so it must stay free of
// anything that belongs to one of them.

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const DAY = 24 * 3600 * 1000;

// A day, if `s` is a real one written 2026-11-20; otherwise null (an empty box is null).
export function realDay(s: unknown): string | null {
  if (typeof s !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return null;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s ? s : null;
}

const shift = (day: string, days: number): string => new Date(Date.parse(`${day}T00:00:00Z`) + days * DAY).toISOString().slice(0, 10);
export const addDays = shift;
// "Dec 4"
export const shortDay = (day: string): string => `${MONTHS[Number(day.slice(5, 7)) - 1]} ${Number(day.slice(8, 10))}`;
// How many days the window holds, both ends included; 0 when either is missing or it runs backwards.
export function countDays(from: string | null, to: string | null): number {
  if (!from || !to) return 0;
  const n = Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY) + 1;
  return n > 0 ? n : 0;
}

// The days the box opens with: the day after the latest published issue's coverage ends, and 13
// days after that, or yesterday if that is earlier. `latestTo`: the last day that issue covers.
export function defaultDays(latestTo: string | null, today: string): { from: string; to: string } | null {
  if (!latestTo) return null;
  const from = shift(latestTo, 1);
  const yesterday = shift(today, -1);
  const fortnight = shift(from, 13);
  return { from, to: fortnight < yesterday ? fortnight : yesterday };
}

export type DaysError = { message: string; fields: ("from" | "to")[] };
// Why these two days cannot be written, or null when they can. `fields`: the boxes to mark, the
// first of them to take the focus.
export function daysError(from: unknown, to: unknown, today: string): DaysError | null {
  const a = realDay(from);
  const b = realDay(to);
  if (!a && !b) return { message: "Choose a first and a last day.", fields: ["from", "to"] };
  if (!a) return { message: "Choose a first day.", fields: ["from"] };
  if (!b) return { message: "Choose a last day.", fields: ["to"] };
  if (b < a) return { message: "The last day is before the first.", fields: ["to"] };
  if (b > today) return { message: `The last day cannot be after today, ${shortDay(today)} (UTC).`, fields: ["to"] };
  return null;
}

// The line under the two boxes: how many days they hold, and that days are counted in UTC.
export const hintFor = (from: string | null, to: string | null, today: string): string => {
  const n = countDays(from, to);
  return `${n > 0 ? `${n} ${n === 1 ? "day" : "days"}. ` : ""}Days are counted in UTC; today is ${shortDay(today)}.`;
};

export const BEING_WRITTEN = "A draft is already being written.";
export const NOT_STARTED = "That could not be started. Try again.";
export const AN_HOUR = "No result after an hour.";
