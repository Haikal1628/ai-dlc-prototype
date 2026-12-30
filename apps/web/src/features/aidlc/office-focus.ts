/**
 * Which run the sidebar's "View in 3D" opens (PRD 0.93, §12.12.5), in the project picker's scope: the runs waiting on a
 * decision the viewer may take now (parked, then final approval, then plan approval, then a blocking question; the
 * longest wait first), then running high-risk runs, then every other active run, one that waits for somebody else included,
 * newest first. A question that blocks nothing comes last. "Next run" walks this list.
 */
interface Named { number?: number; title?: string }
export interface FocusCard extends Named { runId: string; spaceId: string; projectId: string; gate: "g1" | "g2" | "g3" | "answer" | "parked"; waitingMs: number; blocker: boolean }
export interface FocusRow extends Named { id: string; spaceId: string; projectId: string; updatedAt: string; risk: string | null; /** The role a decision of it waits on; null while the agents have it. */ waitingOn?: string | null }
/** `name`: "#12 Add a due date", for the office's notices; `title`: the title alone, for its bar. `tier`: how urgent, 0 first. */
export interface FocusRun { runId: string; spaceId: string; name: string; title: string; tier: number }
const nameOf = (x: Named) => (x.number != null ? `#${x.number} ${x.title ?? ""}`.trim() : x.title ?? "");

const GATE = { parked: 0, g3: 1, g2: 1, g1: 2, answer: 3 } as const;
const HIGH_RISK = 4, ACTIVE = 5, SOFT = 6;

export function officeFocus(i: { cards: readonly FocusCard[]; active: readonly FocusRow[]; project: string | null }): FocusRun[] {
  const scope = <X extends { projectId: string }>(x: X) => !i.project || x.projectId === i.project;
  const cards = i.cards.filter(scope).sort((a, b) => b.waitingMs - a.waitingMs);
  const newest = i.active.filter(scope).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const all = [
    ...cards.map((c) => ({ runId: c.runId, spaceId: c.spaceId, name: nameOf(c), title: c.title ?? "", tier: c.gate === "answer" && !c.blocker ? SOFT : GATE[c.gate] })),
    ...newest.map((r) => ({ runId: r.id, spaceId: r.spaceId, name: nameOf(r), title: r.title ?? "", tier: r.risk === "High" && !r.waitingOn ? HIGH_RISK : ACTIVE })),
  ];
  const seen = new Set<string>();
  return all.filter((x) => !seen.has(x.runId) && !!seen.add(x.runId)).sort((a, b) => a.tier - b.tier);
}

/**
 * Which run the office shows (§12.12.5): automatic starts on the most urgent; "Next run" is a manual pick that holds
 * until "Back to automatic". The office never jumps on its own: a run that has just ended stays, live in its last scene,
 * until the viewer moves on, and when a run becomes more urgent than the one on screen, `urgentOf` names it for a small
 * notice, but for one that was as urgent already when the run on screen was picked. The caller keeps what `pickOf` gives.
 */
export interface FocusPick { shown: FocusRun | null; manual: boolean; seenTop: FocusRun | null }
export const PICK_START: FocusPick = { shown: null, manual: false, seenTop: null };

type Runs = readonly FocusRun[];
/** The runs "Next run" goes round: the active ones, with the one on screen first once it has ended. */
export const walkOf = (p: FocusPick, runs: Runs): Runs => (p.shown && !runs.some((x) => x.runId === p.shown!.runId) ? [p.shown, ...runs] : runs);
export const pickAuto = (runs: Runs): FocusPick => (runs.length ? { shown: runs[0]!, manual: false, seenTop: runs[0]! } : PICK_START);
export const pickOf = (p: FocusPick, runs: Runs): FocusPick => (p.shown ? p : pickAuto(runs));
export function pickNext(p: FocusPick, runs: Runs): FocusPick {
  const walk = walkOf(p, runs), at = walk.findIndex((x) => x.runId === p.shown?.runId);
  return walk.length ? { shown: walk[(at + 1) % walk.length]!, manual: true, seenTop: runs[0] ?? null } : p;
}
/** A run chosen by name in the menu: it holds until "Back to automatic", as "Next run" does. */
export function pickRun(p: FocusPick, runs: Runs, id: string): FocusPick {
  const to = runs.find((x) => x.runId === id);
  return to ? { shown: to, manual: true, seenTop: runs[0]! } : p;
}
export function urgentOf(p: FocusPick, runs: Runs): FocusRun | null {
  const top = runs[0], at = runs.find((x) => x.runId === p.shown?.runId)?.tier ?? ACTIVE;
  if (!top || !p.shown || top.tier >= at) return null;
  return p.seenTop?.runId === top.runId && p.seenTop.tier <= top.tier ? null : top;
}
