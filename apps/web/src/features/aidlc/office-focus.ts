/**
 * Which run the sidebar's "View in 3D" opens (PRD 0.93, §12.12.5), in the project picker's scope: the runs waiting on a
 * decision the viewer may take now (parked, then final approval, then plan approval, then a blocking question; the
 * longest wait first), then running high-risk runs, then the other running runs, newest first. A question that blocks
 * nothing comes last. "Next run" walks this list.
 */
interface Named { number?: number; title?: string }
export interface FocusCard extends Named { runId: string; spaceId: string; projectId: string; gate: "g1" | "g2" | "g3" | "answer" | "parked"; waitingMs: number; blocker: boolean }
export interface FocusRow extends Named { id: string; spaceId: string; projectId: string; updatedAt: string; risk: string | null }
/** `name`: "#12 Add a due date", for the office's notices; `title`: the title alone, for its bar. */
export interface FocusRun { runId: string; spaceId: string; name: string; title: string }
const nameOf = (x: Named) => (x.number != null ? `#${x.number} ${x.title ?? ""}`.trim() : x.title ?? "");

const GATE = { parked: 0, g3: 1, g2: 1, g1: 2, answer: 3 } as const;

export function officeFocus(i: { cards: readonly FocusCard[]; running: readonly FocusRow[]; project: string | null }): FocusRun[] {
  const scope = <X extends { projectId: string }>(x: X) => !i.project || x.projectId === i.project;
  const cards = i.cards.filter(scope);
  const decide = cards.filter((c) => c.gate !== "answer" || c.blocker).sort((a, b) => GATE[a.gate] - GATE[b.gate] || b.waitingMs - a.waitingMs);
  const soft = cards.filter((c) => c.gate === "answer" && !c.blocker).sort((a, b) => b.waitingMs - a.waitingMs);
  const newest = i.running.filter(scope).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const all = [
    ...decide.map((c) => ({ runId: c.runId, spaceId: c.spaceId, name: nameOf(c), title: c.title ?? "" })),
    ...newest.filter((r) => r.risk === "High").map((r) => ({ runId: r.id, spaceId: r.spaceId, name: nameOf(r), title: r.title ?? "" })),
    ...newest.filter((r) => r.risk !== "High").map((r) => ({ runId: r.id, spaceId: r.spaceId, name: nameOf(r), title: r.title ?? "" })),
    ...soft.map((c) => ({ runId: c.runId, spaceId: c.spaceId, name: nameOf(c), title: c.title ?? "" })),
  ];
  const seen = new Set<string>();
  return all.filter((x) => !seen.has(x.runId) && !!seen.add(x.runId));
}

/**
 * Which run the office shows (§12.12.5): automatic starts on the most urgent; "Next run" is a manual pick that holds
 * until "Back to automatic". The office never jumps on its own: when a run becomes more urgent than the one seen on top
 * when the run on screen was picked, `urgentOf` names it for a small notice. If the run on screen ends, back to automatic.
 */
export interface FocusPick { shown: string | null; manual: boolean; seenTop: string | null }
export const PICK_START: FocusPick = { shown: null, manual: false, seenTop: null };

const auto = (ids: readonly string[]): FocusPick => (ids.length ? { shown: ids[0]!, manual: false, seenTop: ids[0]! } : PICK_START);
export const pickOf = (p: FocusPick, ids: readonly string[]): FocusPick => (p.shown && ids.includes(p.shown) ? p : auto(ids));
export const pickAuto = (_p: FocusPick, ids: readonly string[]): FocusPick => auto(ids);
export const pickTop = pickAuto;
export function pickNext(p: FocusPick, ids: readonly string[]): FocusPick {
  const at = pickOf(p, ids);
  if (!at.shown) return at;
  return { shown: ids[(ids.indexOf(at.shown) + 1) % ids.length]!, manual: true, seenTop: ids[0]! };
}
/** A run chosen by name in the menu: it holds until "Back to automatic", as "Next run" does. */
export const pickRun = (p: FocusPick, ids: readonly string[], id: string): FocusPick =>
  ids.includes(id) ? { shown: id, manual: true, seenTop: ids[0]! } : pickOf(p, ids);
export function urgentOf(p: FocusPick, ids: readonly string[]): string | null {
  const top = ids[0] ?? null;
  return top && top !== p.shown && top !== p.seenTop ? top : null;
}
