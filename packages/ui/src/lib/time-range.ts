import { APP_UTC_OFFSET_SEC, appDate, appDayStart, formatDateTimePrecise } from "./format";
import { validDate } from "./calendar";

export type TimeRangeValue = { start: string; end: string };
export const TIME_UNITS = ["s", "m", "h", "d", "w", "M", "y"] as const;
export type TimeUnit = (typeof TIME_UNITS)[number];
export const TIME_UNIT_LABELS: Record<TimeUnit, string> = { s: "seconds", m: "minutes", h: "hours", d: "days", w: "weeks", M: "months", y: "years" };
export const MAX_TIME_RANGE_DAYS = 366;
const DAY = 86_400_000, OFFSET = APP_UTC_OFFSET_SEC * 1000;
const FIXED: Partial<Record<TimeUnit, number>> = { s: 1000, m: 60_000, h: 3_600_000, d: DAY, w: 7 * DAY };
const EXPRESSION = /^now((?:[+-]\d{1,6}[smhdwMy]|\/[smhdwMy]){0,3})$/;
export function isTimeExpression(value: string): boolean {
  return value.length <= 100 && (EXPRESSION.test(value) || (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,3})?(?:Z|[+-]\d{2}:\d{2})$/.test(value) && validDate(value.slice(0, 10)) && Number.isFinite(Date.parse(value))));
}
function shift(ms: number, count: number, unit: TimeUnit): number {
  if (FIXED[unit]) return ms + count * FIXED[unit]!;
  const date = new Date(ms + OFFSET), day = date.getUTCDate();
  date.setUTCDate(1);
  date.setUTCMonth(date.getUTCMonth() + count * (unit === "y" ? 12 : 1));
  const last = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + 1, 0)).getUTCDate();
  date.setUTCDate(Math.min(day, last));
  return date.getTime() - OFFSET;
}
function round(ms: number, unit: TimeUnit): number {
  if (unit === "s" || unit === "m" || unit === "h") return Math.floor((ms + OFFSET) / FIXED[unit]!) * FIXED[unit]! - OFFSET;
  const date = new Date(appDayStart(appDate(ms)) + OFFSET);
  if (unit === "w") date.setUTCDate(date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
  if (unit === "M" || unit === "y") date.setUTCDate(1);
  if (unit === "y") date.setUTCMonth(0);
  return date.getTime() - OFFSET;
}
/** Restricted date math. Both endpoints must be resolved against the same clock. */
export function resolveTime(value: string, now: number): number | null {
  if (!isTimeExpression(value)) return null;
  if (!value.startsWith("now")) return Date.parse(value);
  let ms = now;
  for (const part of value.slice(3).matchAll(/([+-])(\d+)([smhdwMy])|\/([smhdwMy])/g)) {
    ms = part[4] ? round(ms, part[4] as TimeUnit) : shift(ms, Number(part[2]) * (part[1] === "-" ? -1 : 1), part[3] as TimeUnit);
  }
  return Number.isFinite(ms) && ms >= 0 && ms <= 253402300799999 ? ms : null;
}
export function resolveTimeRange(value: TimeRangeValue, now: number, maxDays = MAX_TIME_RANGE_DAYS): { start: number; end: number } | null {
  const start = resolveTime(value.start, now), end = resolveTime(value.end, now);
  return start !== null && end !== null && end > start && end - start <= maxDays * DAY ? { start, end } : null;
}
export function timeRangeProblem(q: { start?: string; end?: string; from?: string; to?: string }, now: number): string | null {
  if (!q.start && !q.end) return null;
  if (!q.start || !q.end) return "Choose both start and end times.";
  if (q.from || q.to) return "Use either calendar dates or start and end times.";
  return resolveTimeRange({ start: q.start, end: q.end }, now) ? null : `Choose valid times in order, up to ${MAX_TIME_RANGE_DAYS} days.`;
}
/** A range's words: `last` "Last {n} {unit}", the units as many (`unit`) and as one (`one`); English by default (the kit's words give another language's). */
export type TimeWords = { last: string; lastRounded: string; today: string; thisWeek: string; now: string; unit: Record<TimeUnit, string>; one: Record<TimeUnit, string> };
export const TIME_WORDS_EN: TimeWords = {
  last: "Last {n} {unit}", lastRounded: "Last {n} {unit} (rounded)", today: "Today", thisWeek: "This week", now: "now", unit: TIME_UNIT_LABELS,
  one: { s: "second", m: "minute", h: "hour", d: "day", w: "week", M: "month", y: "year" },
};
/** "Last 15 minutes", "Last 1 hour" in `w`'s language. */
export const lastLabel = (n: number, unit: TimeUnit, w: TimeWords = TIME_WORDS_EN, rounded = false) =>
  (rounded ? w.lastRounded : w.last).replace("{n}", String(n)).replace("{unit}", (n === 1 ? w.one : w.unit)[unit]);
export function timeRangeLabel(value: TimeRangeValue, w: TimeWords = TIME_WORDS_EN): string {
  const match = /^now-(\d+)([smhdwMy])(?:\/([smhdwMy]))?$/.exec(value.start);
  if (match && value.end === "now") return lastLabel(Number(match[1]), match[2] as TimeUnit, w, !!match[3]);
  if (value.start === "now/d" && value.end === "now/d+1d") return w.today;
  if (value.start === "now/w" && value.end === "now/w+1w") return w.thisWeek;
  return `${endpointLabel(value.start, undefined, w)} → ${endpointLabel(value.end, undefined, w)}`;
}
export function endpointLabel(value: string, now?: number, w: TimeWords = TIME_WORDS_EN): string {
  if (value === "now") return w.now;
  if (value.startsWith("now")) { const resolved = now === undefined ? null : resolveTime(value, now); return resolved === null ? value : formatDateTimePrecise(resolved); }
  return formatDateTimePrecise(Date.parse(value));
}
/** Editable local timestamp; the app zone is fixed and shared with the API. */
export function timeInputValue(ms: number): string { return new Date(ms + OFFSET).toISOString().slice(0, 23).replace("T", " "); }
export function parseTimeInput(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(?::\d{2}(?:\.\d{1,3})?)?$/.test(value) || !validDate(value.slice(0, 10))) return null;
  const normalized = value.replace(" ", "T"), ms = Date.parse(`${normalized}Z`);
  if (!Number.isFinite(ms)) return null;
  const canonical = new Date(ms).toISOString();
  if (!canonical.startsWith(normalized)) return null;
  return new Date(ms - OFFSET).toISOString();
}
export function moveTimeRange(value: TimeRangeValue, direction: -1 | 1, now: number): TimeRangeValue | null {
  const resolved = resolveTimeRange(value, now);
  if (!resolved) return null;
  const step = (resolved.end - resolved.start) * direction;
  return { start: new Date(resolved.start + step).toISOString(), end: new Date(resolved.end + step).toISOString() };
}
/** Shown as `timeRangeLabel` gives them, in the page's language. */
export const COMMON_TIME_RANGES = [
  { start: "now/d", end: "now/d+1d" }, { start: "now/w", end: "now/w+1w" },
  { start: "now-15m", end: "now" }, { start: "now-7d", end: "now" },
  { start: "now-30m", end: "now" }, { start: "now-30d", end: "now" },
  { start: "now-1h", end: "now" }, { start: "now-90d", end: "now" },
  { start: "now-24h", end: "now" }, { start: "now-1y", end: "now" },
] as const;
