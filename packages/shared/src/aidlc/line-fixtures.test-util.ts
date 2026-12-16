import { failureCard, newRun, PARK_CAUSES, POLICY, STAGES, type BlockedBy, type RunState } from "./run";

/** Runs in every stage and every park cause, with the variations the L1 line and the failure card read (golden tests). */
const T = 1_800_000_000_000;
const base = newRun({ id: 1, title: "Export monthly report to CSV", text: "Admins download it.", requester: "Rina", at: T });
const at = (r: Partial<RunState>): RunState => ({ ...base, ...r, log: r.log ?? base.log });
export function lineCases(): [string, RunState][] {
  const out: [string, RunState][] = [];
  for (const s of STAGES) out.push([s, at({ stage: s })]);
  out.push(["planning replanning", at({ stage: "planning", replanning: true })]);
  out.push(["g1 escalated", at({ stage: "g1", escalated: true })]);
  out.push(["needsInput escalated", at({ stage: "needsInput", escalated: true })]);
  out.push(["building rework", at({ stage: "building", reworks: 2 })]);
  out.push(["verified 1 approval", at({ stage: "verified", g2Approvals: [{ person: "Dimas", at: T }] as RunState["g2Approvals"] })]);
  out.push(["verified 2 approvals escalated", at({ stage: "verified", escalated: true, g2Approvals: [{ person: "Dimas", at: T }, { person: "Eko", at: T }] as RunState["g2Approvals"] })]);
  out.push(["rejected closed", at({ stage: "rejected", closed: true })]);
  for (const c of PARK_CAUSES) out.push(...parked(c));
  return out;
}
function parked(cause: RunState["parkCause"] & string): [string, RunState][] {
  const p = (extra: Partial<RunState>, name = ""): [string, RunState] => {
    const r = at({ stage: "parked", parkCause: cause, ci: 2, reworks: 1, replans: 0, totals: { ...base.totals, ci: 5 }, ...extra });
    const card = failureCard(r, "The reason the engine gave.", POLICY);
    return [`parked ${cause}${name}`, { ...r, log: card ? [...r.log, { actor: "Orchestrator", title: "Run parked", text: "-", at: T, card }] : r.log }];
  };
  const rows = [p({}), p({ escalated: true, triage: { ...(base.triage ?? {}), path: "full" } as RunState["triage"] }, " escalated full")];
  if (cause === "blocked") for (const b of ["spec", "access", "technical"] as BlockedBy[]) rows.push(p({ blockedBy: b }, ` by ${b}`));
  if (cause === "changed") rows.push(p({ from: "verified" }, " from verified"));
  if (cause === "ciLimit") rows.push(p({ ci: 1 }, " one left"));
  if (cause === "gate") rows.push(p({ log: [{ actor: "Orchestrator", title: "Gate failed", text: "A file outside the plan changed.", at: T }] }, " with gate text"));
  return rows;
}
