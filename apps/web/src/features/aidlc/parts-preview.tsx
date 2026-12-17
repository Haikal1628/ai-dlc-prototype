"use client";
import type { ReactNode } from "react";
import type { FailureCard as Card, FailureCode, Step } from "@starterkit/shared/aidlc/run";
import { ApprovalProgress, LimitCounter, Panel } from "@starterkit/ui/ds";
import { formatTime } from "@starterkit/ui/lib/format";
import { LangProvider, useT } from "./i18n/lang";
import type { Lang } from "./i18n";
import { ActorLabel, DataSourceLabel, PathBadge, PersonRoleChip, RiskBadge, RunStatusChip, runStatusLegend, SourceMark } from "./components/status";
import { StatusLine } from "./components/status-line";
import { FailureCard } from "./components/failure-card";
import { RunStepper } from "./components/run-stepper";
import { DecisionCard } from "./components/decision-card";
import { EvidenceBundle, type EvidenceItem } from "./components/evidence";
import { ActivityRow, NeedsActionCard, ProjectCard } from "./components/cards";
import { KillSwitchBanner, NarrowBanner } from "./components/banners";
import { HomeTiles } from "./components/home-tiles";
import { blockWords, errorWords, failureWords } from "./localize";

/**
 * /aidlc/parts: every AI-DLC part in its states, on fictional data (Contoh Logistik), for the design review before W1
 * swaps the pages (design ruling C3). Hidden in production with the design system pages (DESIGN_SYSTEM_PAGES).
 * Record content (titles, summaries, the cause, evidence, reasons) stays as recorded; what the run page words from codes
 * (the L1 line, the failure card, why a gate is blocked, an API refusal) goes through the same catalog and `localize` here,
 * so the Indonesian review shows what an Indonesian user sees.
 */
const NOW = Date.UTC(2026, 11, 17, 9, 0);
const H = 3_600_000, M = 60_000;
const lightSteps: Step[] = [
  { key: "request", label: "Request", actor: "Owner", state: "done" }, { key: "triage", label: "Triage", actor: "Orchestrator", state: "done" },
  { key: "planning", label: "", actor: "Planner", state: "skipped" }, { key: "g1", label: "G1", actor: "Owner", state: "skipped" },
  { key: "building", label: "", actor: "Builder", state: "done" }, { key: "ci", label: "CI", actor: "CI", state: "current" },
  { key: "qa", label: "", actor: "QA", state: "todo" }, { key: "verified", label: "Verified PR", actor: "Orchestrator", state: "todo" },
  { key: "g2", label: "G2", actor: "Approver", state: "todo" }, { key: "merge", label: "Merge", actor: "Orchestrator", state: "todo" },
];
const fullStopped: Step[] = lightSteps.map((s, i) => ({ ...s, state: i < 6 ? "done" : i === 6 ? "stopped" : "todo" }));
/** The English the run log records for this park (what `failureCard` writes); `failureWords` words it from the code. */
const card: Card = {
  what: "QA did not pass the change within the limits.", cause: "Two rework rounds and one replan did not meet criterion 3 (CSV header order).",
  causedBy: "agent", impact: "Nothing is merged. The run branch keeps the work so far, and no agent works until a person decides.",
  attempts: "Reworks 2 of 2, replans 1 of 1; none left.", next: "An Approver decides: resume with the limits reset, replan, or close the run.",
};
const code: FailureCode = {
  cause: "qaLimit", causedBy: "agent", attempts: { kind: "qa", reworks: 2, rework: 2, replans: 1, replan: 1 }, by: "Approver", escalated: false, full: true,
};
const moved = Object.assign(new Error("The run changed while you were deciding. Read it again, then decide."), { code: "invalid_state" });
const evidence: EvidenceItem[] = [
  { key: "baseline", ok: true, text: "Request summary (light path)" }, { key: "ci", ok: true, text: "Lint, build and 41 tests passed in 1 round" },
  { key: "tests", ok: true, text: "2 acceptance tests, locked, unchanged" }, { key: "diff", ok: true, text: "2 files changed, no test changed" },
  { key: "qa", ok: true, text: "PASS on both criteria" }, { key: "safety", ok: true, text: "No write token for agents, config from the base branch, kill switch off" },
  { key: "cost", ok: true, text: "$0.07, 4 min (illustrative)" }, { key: "comment", ok: true, text: "The change only touches the date formatter and its test." },
];
const sha = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
const none = () => {};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Panel title={title}><div className="grid gap-4">{children}</div></Panel>;
}
/** Preview chrome (English, like the section titles): says which text on the page is the record's own. */
function Recorded({ what }: { what: string }) {
  return <p data-slot="preview-note" className="text-caption text-fg-3">Recorded text stays as written: {what}.</p>;
}

function Parts() {
  const t = useT();
  const failure = failureWords(t, code, card).card;
  const approver = t.actor("Approver");
  return (
    <div className="grid gap-6">
      <NarrowBanner />
      <KillSwitchBanner by="Ana Kusuma" reason="Bulk deletes need a recovery plan first." />
      <Recorded what="the kill switch reason, request summaries, the agent's question, the failure cause, evidence lines and activity notes" />
      <Panel title="Run status" legend={runStatusLegend(t)}>
        <div className="flex flex-wrap items-center gap-3">
          {(["working", "waiting", "parked", "done", "rejected"] as const).map((k) => <RunStatusChip key={k} kind={k} />)}
        </div>
      </Panel>
      <Section title="Badges and labels">
        <div className="flex flex-wrap items-center gap-3"><PathBadge path="light" /><PathBadge path="full" /><RiskBadge risk="High" /><RiskBadge risk="Medium" /><RiskBadge risk="Low" /></div>
        <div className="flex flex-wrap items-center gap-3"><DataSourceLabel source="simulation" /><DataSourceLabel source="live" /><DataSourceLabel source="recorded" /><SourceMark kind="system" /><SourceMark kind="agent" /></div>
        <div className="flex flex-wrap items-center gap-4"><ActorLabel actor="Builder" /><ActorLabel actor="Approver" person="Dimas Prakoso" /><ActorLabel actor="CI" /></div>
        <div className="flex flex-wrap items-center gap-4"><PersonRoleChip name="Rina Saputri" seed="rina.saputri" role="Admin" /><PersonRoleChip name="Owen Halim" seed="owen.halim" role="Owner" /><PersonRoleChip name="Dimas Prakoso" seed="dimas.prakoso" role="Approver" /></div>
      </Section>
      <Section title="L1 status line">
        <StatusLine text={`${t("line.verified", { actor: approver })} ${t("line.approvalOne")}`} at={NOW - 25 * M} now={NOW} />
        <StatusLine text={t("line.building", { actor: t.actor("Builder") })} at={NOW - 20_000} now={NOW} />
      </Section>
      <div className="grid gap-6 xl:grid-cols-2">
        <Section title="Stepper: light path, at CI"><RunStepper steps={lightSteps} limits={{ ci: { used: 1, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } }} /></Section>
        <Section title="Stepper: stopped at QA, limits used">
          <RunStepper steps={fullStopped} limits={{ ci: { used: 2, max: 2 }, rework: { used: 2, max: 2 }, replan: { used: 1, max: 1 } }} />
        </Section>
      </div>
      <Section title="Stepper: mini, light path at CI">
        <RunStepper steps={lightSteps} mini limits={{ ci: { used: 1, max: 2 }, rework: { used: 0, max: 2 }, replan: { used: 0, max: 1 } }} />
      </Section>
      <Section title="Six-line failure card"><FailureCard card={failure} /></Section>
      <div className="grid gap-6 xl:grid-cols-2">
        <DecisionCard variant="g1" summary="Export the monthly report as CSV, one row per task, with the due date and the owner." bound={"b".repeat(64)} onDecide={none} />
        <DecisionCard variant="g2" summary="Fix the date format on the task list." bound={sha}
          approvals={{ needed: 2, role: "Approver", decided: [{ name: "Dimas Prakoso", seed: "dimas.prakoso", at: NOW - 25 * M }] }} onDecide={none}>
          <EvidenceBundle items={evidence} />
        </DecisionCard>
        <DecisionCard variant="question" summary="Which date format should the due date use?" options={["DD/MM/YYYY", "YYYY-MM-DD"]} onDecide={none} />
        <DecisionCard variant="parked" summary={failure.what} full onDecide={none}><FailureCard card={failure} /></DecisionCard>
        <DecisionCard variant="g2" summary="Fix the sort order of done tasks." bound={sha} blocked={blockWords(t, { code: "requestedRun" }).text} onDecide={none} />
        <DecisionCard variant="g1" summary="Export the monthly report as CSV." bound={"b".repeat(64)} pending="approve" error={errorWords(t, moved).text} onDecide={none} />
      </div>
      <Section title="Home cards">
        <HomeTiles waitingForYou={2} working={3} spentTodayUsd={1.84} />
        <div className="grid gap-3 xl:grid-cols-3">
          <ProjectCard href="#" name="Tasks app" source="simulation" waiting={2} working={1} killed={false} />
          <ProjectCard href="#" name="Invoice portal" source="simulation" waiting={0} working={1} killed />
          <ProjectCard href="#" name="Recorded E3 run" source="recorded" waiting={0} working={0} killed={false} />
        </div>
        <div className="grid gap-3 xl:grid-cols-2">
          <NeedsActionCard href="#" number={3} title="Add a due date to every task" project="Tasks app" gate="question" waitedMs={3 * H} />
          <NeedsActionCard href="#" number={5} title="Fix the date format on the task list" project="Tasks app" gate="g2" waitedMs={25 * M} />
        </div>
      </Section>
      <Section title="Activity">
        <ul>
          <ActivityRow actor="Approver" person="Dimas Prakoso" title="G2 approved" text="Diff and evidence read." at={NOW - 25 * M} now={NOW} isNew />
          <ActivityRow actor="QA" title="QA verdict: PASS" text="Both criteria met." at={NOW - 40 * M} now={NOW} isNew />
          <ActivityRow actor="CI" title="CI green" text="" at={NOW - 50 * M} now={NOW} />
          <ActivityRow actor="CI" title="CI failed (1/2)" text="" at={NOW - 2 * H} now={NOW} originalOpen />
        </ul>
      </Section>
      <Section title="Generic parts (design system)">
        <div className="flex flex-wrap items-center gap-6"><LimitCounter label={t("limit.ci")} used={1} max={3} text={t("count.ci", { used: 1, max: 3 })} /><LimitCounter label={t("limit.rework")} used={2} max={2} text={t("count.rework", { used: 2, max: 2 })} /></div>
        <ApprovalProgress needed={2} text={t("approvals.progress", { done: 1, needed: 2 })} openLabel={t("approvals.open", { role: t.actor("Approver") })}
          decided={[{ name: "Dimas Prakoso", seed: "dimas.prakoso", note: t("approvals.approvedAt", { time: formatTime(NOW - 25 * M) }) }]} />
      </Section>
    </div>
  );
}

export function PartsPreview({ lang }: { lang: Lang }) {
  return (
    <LangProvider value={lang}>
      <main className="mx-auto grid gap-6 p-6">
        <h1 className="text-title text-fg">AI-DLC parts</h1>
        <Parts />
      </main>
    </LangProvider>
  );
}
