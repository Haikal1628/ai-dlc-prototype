import { APP_TIME_ZONE } from "@starterkit/ui/lib/format";
import { DOT_STATES, type DotState } from "./dot-tone";
import type { T } from "./i18n";

/**
 * Home v4 (PRD 0.83), pure: the dot chart's columns (24 hours from midnight today, else one per day), the delta against
 * the compared window, an hourly bar's state, a project's "Now" and a decision card's words.
 */
type Range = "today" | "7d" | "30d";
export interface Dot { runId: string; spaceId: string; number: number; projectId: string; at: number; state: DotState }

const H = 3_600_000, D = 24 * H;
/** Empty dots fill a column to at least this many rows, so the chart keeps its shape on a quiet day. */
export const MIN_ROWS = 7;

export function chartColumns(i: { range: Range; from: number; now: number; dots: readonly Dot[] }) {
  const step = i.range === "today" ? H : D;
  const n = i.range === "today" ? 24 : i.range === "7d" ? 7 : 30;
  const columns = Array.from({ length: n }, (_, k) => ({
    at: i.from + k * step,
    label: i.range === "today" ? (k % 3 === 0 ? String(k).padStart(2, "0") : "") : "",
    dots: [] as Dot[],
  }));
  for (const d of [...i.dots].sort((a, b) => a.at - b.at || a.number - b.number)) {
    const k = Math.min(n - 1, Math.floor((d.at - i.from) / step));
    if (k >= 0) columns[k]!.dots.push(d);
  }
  const now = Math.min(n - 1, Math.max(0, Math.floor((i.now - i.from) / step)));
  const top = columns.reduce((best, c, k) => (c.dots.length > (best?.count ?? 0) ? { column: k, count: c.dots.length } : best), null as { column: number; count: number } | null);
  // Where the Now line stands: the current time's share of the whole window, 0 to 1.
  const nowAt = Math.min(1, Math.max(0, (i.now - i.from) / (n * step)));
  return { columns, now, nowAt, peak: top, rows: Math.max(MIN_ROWS, ...columns.map((c) => c.dots.length)), step };
}

/** The Runs card's views of the same runs (PRD 0.83): a dot per run, a bar per hour or day, or a bar per project. */
export const VIEWS = ["dots", "bars", "projects"] as const;
export type View = (typeof VIEWS)[number];
export const viewOf = (v: string | null): View => VIEWS.find((x) => x === v) ?? "dots";
/** How many runs per state, in the legend's order, without the states that have none. */
export const countsOf = (dots: readonly Dot[]) => DOT_STATES.map((state) => ({ state, n: dots.filter((d) => d.state === state).length })).filter((x) => x.n > 0);
/** The projects that started a run in the window, most runs first, then by name. */
export function projectRows(dots: readonly Dot[], projects: readonly { id: string; name: string }[]) {
  return projects.map((p) => ({ ...p, dots: dots.filter((d) => d.projectId === p.id) })).filter((p) => p.dots.length > 0)
    .sort((a, b) => b.dots.length - a.dots.length || a.name.localeCompare(b.name));
}

/** "+3 vs last Thursday" today; against the window before for 7 and 30 days. */
export function deltaOf(range: Range, started: number, previous: number, now: number, locale = "en-US") {
  const d = started - previous;
  const n = d > 0 ? `+${d}` : d < 0 ? `−${-d}` : "±0";
  if (range !== "today") return { n, key: range === "7d" ? "home4.vs7" : "home4.vs30", day: "" } as const;
  return { n, key: "home4.vsDay", day: new Intl.DateTimeFormat(locale, { weekday: "long", timeZone: APP_TIME_ZONE }).format(now) } as const;
}

/** What matters most first, for ties. */
const WEIGHT: readonly DotState[] = ["rejected", "paused", "running", "merged", "queued"];
export function barState(b: Record<DotState, number>): DotState | null {
  let best: DotState | null = null;
  for (const s of WEIGHT) if (b[s] > (best ? b[best] : 0)) best = s;
  return best;
}

type NowKey = "home4.now.you" | "home4.now.running" | "home4.now.others" | "home4.now.stopped" | "home4.now.quiet" | "home4.now.none";
/** A project's "Now" column: what waits on the viewer first, then work, then the others' decisions, then quiet. */
export function nowOf(p: { running: number; waiting: number; killed: boolean; lastActivityAt: number | null }, mine: number): { key: NowKey; n: number; tone: "you" | "running" | "stopped" | "quiet"; at?: number } {
  if (p.killed) return { key: "home4.now.stopped", n: 0, tone: "stopped" };
  if (mine) return { key: "home4.now.you", n: mine, tone: "you" };
  if (p.running) return { key: "home4.now.running", n: p.running, tone: "running" };
  if (p.waiting) return { key: "home4.now.others", n: p.waiting, tone: "running" };
  return p.lastActivityAt === null ? { key: "home4.now.none", n: 0, tone: "quiet" } : { key: "home4.now.quiet", n: 0, tone: "quiet", at: p.lastActivityAt };
}

type Gate = "g1" | "g2" | "g3" | "answer" | "parked";
/**
 * A decision card's words: its kind, its tie to the viewer ("your request", else the role they decide it as: Admin
 * before Product Owner, and with neither of their own, the Product Owner's lent to them) and the button that opens it. A
 * question has no tie. Plans and results always open first.
 */
export function cardKind(c: { gate: Gate; yours: boolean; role: string }, roles: readonly string[]) {
  const tie = c.gate === "answer" ? null
    : c.yours ? "home4.tie.yours"
    : roles.includes("Admin") ? "home4.tie.Admin" : roles.includes("Owner") ? "home4.tie.Owner" : roles.includes("Member") ? "home4.tie.lent" : null;
  return { kind: `home4.kind.${c.gate}`, tie, open: `home4.open.${c.gate}`, dot: c.gate === "parked" ? "paused" : "accent" } as const;
}

/** Home's part filter (PRD 0.85): the URL's part, only when it is a part of the picked project; else no filter. */
export function homePart(projects: readonly { id: string; parts: readonly { id: string }[] }[], project: string | null, v: string | null): string | null {
  if (!project || !v) return null;
  return projects.find((p) => p.id === project)?.parts.some((x) => x.id === v) ? v : null;
}

/** A run's risk in the viewer's words ("Medium risk", "Risiko sedang"); a value the catalog doesn't know stays as sent. */
export const riskText = (t: T, r: string) => (r === "High" || r === "Medium" || r === "Low" ? t(`risk.${r}`) : r);
