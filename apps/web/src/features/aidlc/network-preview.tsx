"use client";
import type { Limit, Step, StepKey, StepState } from "@starterkit/shared/aidlc/run";
import { Panel } from "@starterkit/ui/ds";
import { networkOf, type Network } from "./network";
import type { RailRole } from "./role-rail";
import { useT } from "./i18n/lang";
import { NetworkView } from "./components/network-view";
import { RunFlow } from "./components/run-flow";

/**
 * The network view's states for /aidlc/parts (PRD §12.10): today's flow building, at a CI retry, waiting on G2, on the
 * light path and parked, plus the decision 13 example with field desks, drawn by hand (the engine reports one Software
 * Engineer today, so no live run shows them). Fictional data; the Now sentences are the L1 line's words.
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

/** The v2 mockup's run (17 Dec 2026): Business Analyst, System Analyst and UI/UX Designer done, the Software Engineer on task 3 of 4. */
const RAIL: RailRole[] = [
  { agent: "BusinessAnalyst", state: "done" }, { agent: "Planner", state: "done" }, { agent: "Architect", state: "skipped" },
  { agent: "Designer", state: "done" }, { agent: "TestAutomation", state: "skipped" }, { agent: "Builder", state: "now", task: 3, of: 4 },
  { agent: "Security", state: "later" }, { agent: "QA", state: "later" },
];
/** Decision 13's example: an extra agent slot beside the Software Engineer, not assigned on this run. */
const FIELDS: Network = (() => {
  const n = networkOf(flow("ci"), L(1, 0, 0), { rail: RAIL.map((r) => (r.agent === "Builder" ? { agent: "Builder", state: "done" } : r)) });
  const columns = n.columns.map((c) => [...c]);
  columns[3]!.push({ id: "fe", role: "Frontend", kind: "agent", state: "unassigned" });
  return { columns };
})();

function Case({ title, network, now, parked = 0, initial }: { title: string; network: Network; now: string; parked?: number; initial?: string }) {
  return <Panel title={title}><NetworkView network={network} now={now} cost={{ spentUsd: 0.18, capUsd: 1 }} parked={parked} initial={initial} onSeeWork={none} onOpenDecision={none} /></Panel>;
}

/** `parkedWhat`: what stopped the parked run, already in the viewer's words (`failureWords`). */
export function NetworkSections({ parkedWhat }: { parkedWhat: string }) {
  const t = useT();
  const a = t.actor;
  return (
    <>
      <Panel title="Network view: run detail, CI retry (toggle Stepper | Network)">
        <RunFlow title="Add a date filter to the shipping report" runRef="RUN-142" project="Contoh Logistik" light={false} initial="network"
          builderLabel={`${t("plan.field.frontend")} · ${t("plan.field.backend")}`}
          now={`${t("line.ci")} ${t("net.count.ci", { used: 1, max: 2 })}.`} steps={flow("building")} limits={L(1, 0, 0)} rail={RAIL} cost={{ spentUsd: 0.31, capUsd: 1 }} parked={0}
          details={{
            ci: { last: "CI round 1 failed on the date validation test." },
            builder: { doing: "Fixing the date check that made 1 automatic check fail. Task 3 of 4.", recent: [
              { text: "1 of 12 checks failed: date filter", at: LOADED - 2 * 60_000 },
              { text: "Sent the first change to the checks", at: LOADED - 6 * 60_000 },
              { text: "Finished task 2 of 4: filter on screen", at: LOADED - 9 * 60_000 },
            ] },
          }} onSeeWork={none} onOpenDecision={none} />
      </Panel>
      <Case title="Network: building (full path)" network={networkOf(flow("building"), L(0, 0, 0))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: waiting on G2, seen by someone who does not decide" network={networkOf(flow("g2"), L(1, 0, 0))} now={t("line.verified", { actor: a("Approver") })} />
      <Case title="Network: light path, building" network={networkOf(flow("building", { light: true }), L(0, 0, 0, true))} now={t("line.building", { actor: a("Builder") })} />
      <Case title="Network: parked at QA, limits used, seen by the Admin who decides" network={networkOf(flow("qa", { stopped: true }), L(2, 2, 1), { decides: "Approver", mine: true })} parked={1} initial="qa"
        now={t("line.parked", { what: parkedWhat, who: t("line.waitA", { actor: a("Approver") }) })} />
      <Case title="Network: example of decision 13, an extra agent slot (not assigned on this run)" network={FIELDS}
        now={`${t("line.ci")} ${t("net.count.ci", { used: 1, max: 2 })}.`} />
    </>
  );
}
