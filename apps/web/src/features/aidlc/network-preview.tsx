"use client";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { Panel } from "@starterkit/ui/ds";
import { networkOf, type Network } from "./network";
import type { RailRole } from "./role-rail";
import { useT } from "./i18n/lang";
import { networkLegend } from "./components/network-legend";
import { NetworkView } from "./components/network-view";
import { RunFlow } from "./components/run-flow";
import { RunStepper } from "./components/run-stepper";

/**
 * The network view's states for /aidlc/parts (PRD §12.10): today's flow building, at a CI retry, waiting on G2, on the
 * light path, sent back by QA and parked. Fictional data; the panel's sentences are the L1 line's words.
 */
const KEYS: StepKey[] = ["request", "triage", "planning", "g1", "building", "ci", "qa", "verified", "g2", "merge"];
const ACTOR: Partial<Record<StepKey, Step["actor"]>> = { request: "Owner", triage: "Orchestrator", planning: "Planner", g1: "Owner", building: "Builder", ci: "CI", qa: "QA", verified: "Orchestrator", g2: "Approver", merge: "Orchestrator" };
const flow = (at: StepKey, o: { stopped?: boolean; light?: boolean } = {}): Step[] => KEYS.map((key, i) => {
  const n = KEYS.indexOf(at);
  let state: StepState = i < n ? "done" : i === n ? (o.stopped ? "stopped" : "current") : "todo";
  if (o.light && (key === "planning" || key === "g1")) state = "skipped";
  return { key, label: key, actor: ACTOR[key]!, state };
});
const L = (ci: number, rework: number, replan: number, light = false): { ci: Limit; rework: Limit; replan: Limit } =>
  ({ ci: { used: ci, max: 2 }, rework: { used: rework, max: 2 }, replan: { used: replan, max: light ? 0 : 1 } });
const none = () => {};
/** When the preview loaded: its fictional events are minutes before it. */
const LOADED = Date.now();

/** The v3 mockup's run: System Analyst and UI/UX Designer done, the Software Engineer on task 3 of 4. */
const RAIL: RailRole[] = [
  { agent: "Planner", state: "done" }, { agent: "Architect", state: "skipped" }, { agent: "Designer", state: "done" },
  { agent: "Builder", state: "now", task: 3, of: 4 },
  { agent: "Security", state: "later" }, { agent: "QA", state: "later" },
];
/** Its log as far as the lines need it: the request, two handoffs, the push and the failed checks. */
const at = (seq: number, min: number, o: Partial<RunEvent>) => ({ v: 4, run: 142, seq, at: LOADED - min * 60_000, kind: "step", actor: "Orchestrator", title: "Work handed over", text: "", policyVersion: "sim-policy-2", ...o }) as RunEvent;
const files = (...paths: string[]) => paths.map((path, i) => ({ path: `.aidlc/runs/142/${path}`, version: String(i + 1).repeat(64) }));
const LOG: RunEvent[] = [
  at(1, 58, { actor: "Owner", kind: "decision", title: "Request sent" }),
  at(2, 31, { handoff: { from: "Planner", to: "Designer", artifacts: files("goal-baseline.md", "spec.md", "plan.md") } }),
  at(3, 22, { handoff: { from: "Designer", to: "Builder", artifacts: files("design.md", "sketch.svg") } }),
  at(4, 6, { actor: "Builder", title: "Code and self-tests pushed (effort medium)" }),
  at(5, 2, { actor: "CI", title: "CI failed (1/2)" }),
];

function Case({ title, network, now, parked = 0, initial }: { title: string; network: Network; now: string; parked?: number; initial?: string }) {
  const t = useT();
  const mine = network.columns.flat().some((d) => d.mine);
  return <Panel title={title} legend={networkLegend(t, { mine, parked })}><NetworkView network={network} now={now} cost={{ spentUsd: 0.18 }} initial={initial} onSeeWork={none} onOpenDecision={none} /></Panel>;
}

/** `parkedWhat`: what stopped the parked run, already in the viewer's words (`failureWords`). */
export function NetworkSections({ parkedWhat }: { parkedWhat: string }) {
  const t = useT();
  const a = t.actor;
  return (
    <>
      <Panel title="Network view: run detail, CI retry (toggle Stepper | Network)" legend={networkLegend(t, { mine: false, parked: 0 })}>
        <RunFlow title="Add a date filter to the shipping report" runRef="RUN-142" project="Contoh Logistik" light={false} stepper={<RunStepper steps={flow("building")} limits={L(1, 0, 0)} />} initial="network" heading={false} people={{ owner: "Rina Saputri" }} log={LOG}
          builderLabel={`${t("plan.field.frontend")} · ${t("plan.field.backend")}`}
          now={`${t("line.ci")} ${t("net.count.ci", { used: 1, max: 2 })}.`} steps={flow("building")} limits={L(1, 0, 0)} network={networkOf(flow("building"), L(1, 0, 0), { rail: RAIL, sentBackBy: "ci" })} cost={{ spentUsd: 0.31 }}
          details={{
            ci: { last: "CI round 1 failed on the date validation test." },
            builder: { doing: "Fixing the date check the automatic checks sent back.", recent: [
              { text: "The automatic checks sent the change back", at: LOADED - 2 * 60_000 },
              { text: "Sent the first change to the checks", at: LOADED - 6 * 60_000 },
              { text: "Finished task 2 of 4: filter on screen", at: LOADED - 9 * 60_000 },
            ] },
          }} onSeeWork={none} onOpenDecision={none} />
      </Panel>
      <Case title="Network: building (full path)" network={networkOf(flow("building"), L(0, 0, 0))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: waiting on G2, seen by someone who does not decide" network={networkOf(flow("g2"), L(1, 0, 0))} now={t("line.verified")} />
      <Case title="Network: light path, building" network={networkOf(flow("building", { light: true }), L(0, 0, 0, true))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: parked at QA, limits used, seen by the Admin who decides" network={networkOf(flow("qa", { stopped: true }), L(2, 2, 1), { decides: "Approver", mine: true })} parked={1} initial="qa"
        now={t("line.parked", { what: parkedWhat, who: t("line.waitThe", { actor: a("Admin") }) })} />
      <Case title="Network: all six agents, sent back by the QA Engineer" initial="ci>qa" now={t("line.building", { actor: a("Builder") })}
        network={networkOf(flow("building"), L(0, 1, 0), { sentBackBy: "qa", ran: new Set(["security"]), rail: RAIL.map((x) => (x.state === "skipped" ? { ...x, state: "done" } : x)) })} />
    </>
  );
}
