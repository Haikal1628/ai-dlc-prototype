/**
 * Which run the sidebar's "View in 3D" opens (PRD 0.93, §12.12.5), in the project picker's scope: the runs waiting on a
 * decision the viewer may take now (parked, then final approval, then plan approval, then a blocking question; the
 * longest wait first), then running high-risk runs, then the other running runs, newest first. A question that blocks
 * nothing comes last. "Next run" walks this list.
 */
export interface FocusCard { runId: string; spaceId: string; projectId: string; gate: "g1" | "g2" | "answer" | "parked"; waitingMs: number; blocker: boolean }
export interface FocusRow { id: string; spaceId: string; projectId: string; updatedAt: string; risk: string | null }
export interface FocusRun { runId: string; spaceId: string }

const GATE = { parked: 0, g2: 1, g1: 2, answer: 3 } as const;

export function officeFocus(i: { cards: readonly FocusCard[]; running: readonly FocusRow[]; project: string | null }): FocusRun[] {
  const scope = <X extends { projectId: string }>(x: X) => !i.project || x.projectId === i.project;
  const cards = i.cards.filter(scope);
  const decide = cards.filter((c) => c.gate !== "answer" || c.blocker).sort((a, b) => GATE[a.gate] - GATE[b.gate] || b.waitingMs - a.waitingMs);
  const soft = cards.filter((c) => c.gate === "answer" && !c.blocker).sort((a, b) => b.waitingMs - a.waitingMs);
  const newest = i.running.filter(scope).sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt));
  const all = [
    ...decide.map((c) => ({ runId: c.runId, spaceId: c.spaceId })),
    ...newest.filter((r) => r.risk === "High").map((r) => ({ runId: r.id, spaceId: r.spaceId })),
    ...newest.filter((r) => r.risk !== "High").map((r) => ({ runId: r.id, spaceId: r.spaceId })),
    ...soft.map((c) => ({ runId: c.runId, spaceId: c.spaceId })),
  ];
  const seen = new Set<string>();
  return all.filter((x) => !seen.has(x.runId) && !!seen.add(x.runId));
}
