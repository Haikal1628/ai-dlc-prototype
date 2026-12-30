import { steps, type Limit, type Step } from "@starterkit/shared/aidlc/run";
import type { Network } from "./network";
import type { OfficeScene } from "./office-model";
import type { RunNetwork } from "./run-network";

/** What the office is made from: a run's steps and network, as on the run page, or a ready scene (the resting office, PRD 0.93). */
export type OfficeFrom =
  | { steps: readonly Step[]; limits: { ci: Limit; rework: Limit; replan: Limit }; net?: Network | RunNetwork; applying?: "start" | "rebase" | "lock" | "merge" | null; builderLabel?: string | null; drawing?: boolean }
  | { scene: OfficeScene };

const isRun = (n: Network | RunNetwork | undefined): n is RunNetwork => !!n && "run" in n;
/** The same values under the same names, by identity: what React Query gives stays the same object while nothing changed. */
const same = (a: object, b: object): boolean => {
  const x = Object.entries(a), y = new Map(Object.entries(b));
  return x.length === y.size && x.every(([k, v]) => y.has(k) && Object.is(v, y.get(k)));
};
const alike = (a: unknown, b: unknown) => a === b || JSON.stringify(a) === JSON.stringify(b);

/**
 * A new app's plan whose design is still being drawn in Figma: its approval is not asked for yet, so the office shows the
 * UI/UX Designer at work and nobody's turn, as the request page says it.
 */
export function whileDrawn(from: OfficeFrom): OfficeFrom {
  if ("scene" in from || !from.drawing || !isRun(from.net)) return from;
  const run = { ...from.net.run, stage: "planning" as const, turn: "Designer" as const };
  return { ...from, steps: steps(run), net: { ...from.net, run, mine: false } };
}

/**
 * Whether two of them say the same. The run page's clock draws it again every second, each time with new objects around the
 * same run and log; the office reads the run anew, and moves its people, only for another one. The log is compared event by
 * event, by identity: it is the only long part.
 */
export function sameFrom(a: OfficeFrom, b: OfficeFrom): boolean {
  if (a === b) return true;
  if ("scene" in a || "scene" in b) return "scene" in a && "scene" in b && alike(a.scene, b.scene);
  if ((a.applying ?? null) !== (b.applying ?? null) || (a.builderLabel ?? null) !== (b.builderLabel ?? null) || !!a.drawing !== !!b.drawing || !alike(a.steps, b.steps) || !alike(a.limits, b.limits)) return false;
  const m = a.net, n = b.net;
  if (!isRun(m) || !isRun(n)) return !isRun(m) && !isRun(n) && alike(m, n);
  return m.mine === n.mine && m.recorded === n.recorded && m.newest === n.newest && same(m.run, n.run) && alike(m.policy, n.policy) && same(m.log, n.log);
}
