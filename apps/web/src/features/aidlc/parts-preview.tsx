"use client";
import { QueryProvider } from "@/components/query-provider";
import dynamic from "next/dynamic";
import { useState, type ReactNode } from "react";
import { Button } from "@starterkit/ui/ui/button";
import { QaColumns } from "./components/qa-view";
import type { FailureCard as Card, FailureCode, Step } from "@starterkit/shared/aidlc/run";
import { ChunkBoundary, LimitCounter, Panel } from "@starterkit/ui/ds";
import { LangProvider, useT } from "./i18n/lang";
import type { Lang, Messages } from "./i18n";
import { BuildWithField } from "./build-with-field";
import type { BuildWith } from "@starterkit/shared/aidlc/build-with";
import { ActorLabel, DataSourceLabel, PathBadge, PersonRoleChip, RiskBadge, RunStatusChip, runStatusLegend, SourceMark } from "./components/status";
import { StatusLine } from "./components/status-line";
import { FailureCard } from "./components/failure-card";
import { RunStepper } from "./components/run-stepper";
import { DecisionCard } from "./components/decision-card";
import { LazyShape } from "./components/lazy-shape";
import { HelpPanel } from "./components/help-panel";
import { EvidenceBundle, type EvidenceItem } from "./components/evidence";
import { ActivityRow, NeedsActionCard, ProjectCard } from "./components/cards";
import { KillSwitchBanner, NarrowBanner } from "./components/banners";
import { HomeTiles } from "./components/home-tiles";
import { NetworkSections } from "./network-preview";
import { WorkBody } from "./components/work-view";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { SKETCH_SVG } from "./sketch-sample";
import { newRun, type Risk, type RunState } from "@starterkit/shared/aidlc/run";
import { recommend, type G2Checks } from "@starterkit/shared/aidlc/recommend";
import { blockWords, errorWords, failureWords } from "./localize";

// Loaded on demand, as the run page does (DEC-067).
const InProduction = dynamic(() => import("./components/in-production").then((m) => m.InProduction), { ssr: false, loading: () => <LazyShape h={200} /> });
const RolledBack = dynamic(() => import("./components/rolled-back").then((m) => m.RolledBack), { ssr: false, loading: () => <LazyShape h={260} /> });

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
  cause: "qaLimit", causedBy: "agent", attempts: { kind: "qa", reworks: 2, rework: 2, replans: 1, replan: 1 }, by: "Approver", escalated: false, full: true, options: "full",
};
const moved = Object.assign(new Error("The run changed while you were deciding. Read it again, then decide."), { code: "invalid_state" });
const evidence: EvidenceItem[] = [
  { key: "baseline", ok: true, text: "Request summary (light path)" }, { key: "ci", ok: true, text: "Lint, build and 41 tests passed in 1 round" },
  { key: "tests", ok: true, text: "2 acceptance tests, locked, unchanged" }, { key: "diff", ok: true, text: "2 files changed, no test changed" },
  { key: "qa", ok: true, text: "PASS on both criteria" }, { key: "safety", ok: true, text: "No write token for agents, config from the base branch, kill switch off" },
  { key: "cost", ok: true, text: "$0.07, 4 min (illustrative)" }, { key: "comment", ok: true, text: "The change only touches the date formatter and its test." },
];
const sha = "a1b2c3d4e5f60718293a4b5c6d7e8f9012345678";
/** A fictional run in a given state, for recommend() (decision 24): the card shows what the rule says on it. */
const runAt = (o: Partial<RunState> & { risk?: Risk }): RunState => {
  const { risk = "Medium", ...rest } = o;
  return { ...newRun({ id: 7, title: "Export", text: "Export the monthly report as CSV.", requester: "Rina", at: NOW }), triage: { path: "full", risk, rule: "preview" }, ...rest };
};
const allChecks: G2Checks = { ci: true, qaAllMet: true, safety: true, lockedUnchanged: true, configUnchanged: true };
/** The fictional structured Goal Baseline G1 shows (the engine does not write one yet). */
const plan = {
  build: "An Export CSV button on the Reports page, one row per task.",
  criteria: ["A CSV file downloads with one row per task", "It has the due date and owner columns", "Deleted tasks are left out"],
  notIncluded: ["Export to Excel or PDF"],
  fields: ["frontend", "backend"] as const,
  photos: [{ from: "Report header.png", to: "public/images/report-header.png" }],
};
const none = () => {};

function Section({ title, children }: { title: string; children: ReactNode }) {
  return <Panel title={title}><div className="grid gap-4">{children}</div></Panel>;
}
/** Preview chrome (English, like the section titles): says which text on the page is the record's own. */
function Recorded({ what }: { what: string }) {
  return <p data-slot="preview-note" className="text-caption text-fg-3">Recorded text stays as written: {what}.</p>;
}

/** The UI/UX Designer's See the work with its sketch (pesanan C4 a): the screen spec and the rough wireframe. */
const SKETCH_AT = Date.UTC(2026, 11, 18, 8, 0, 0);
const sketchEvent = (seq: number, e: Partial<RunEvent>): RunEvent =>
  ({ v: 4, run: 142, seq, at: SKETCH_AT + seq * 60_000, actor: "Designer", kind: "step", source: "agent", basis: "narrative", title: "", text: "", policyVersion: "p", ...e }) as RunEvent;
const SKETCH_EVENTS: RunEvent[] = [
  sketchEvent(1, { title: "Step started" }),
  sketchEvent(2, { title: "Screen spec ready", cost: 0.06, ms: 80_000 }),
  sketchEvent(3, { kind: "edit", basis: "evidence", file: ".aidlc/runs/142/design.md", doc: "# Design\n\n## Date filter\n\nTwo date fields and Apply filter above the table, with the existing field and button.\n" }),
  sketchEvent(4, { kind: "edit", basis: "evidence", file: ".aidlc/runs/142/sketch.svg", doc: SKETCH_SVG }),
];
const SKETCH_STEPS = [{ key: "request", state: "done" }, { key: "plan", state: "done" }, { key: "planApproval", state: "done" }, { key: "build", state: "current" }, { key: "finalApproval", state: "todo" }, { key: "added", state: "todo" }] as const;

/** QA's goals as its verdict lands (pesanan C4 c): the button drops the verdict in while the view is open, as a run would. */
const QA_STARTED: RunEvent[] = [sketchEvent(1, { actor: "QA", title: "Step started" })];
const QA_JUDGED: RunEvent[] = [...QA_STARTED, sketchEvent(2, { actor: "QA", title: "QA verdict: FAIL", text: "Cost $0.03.", criteria: [
  { criterion: "The report filters by the From and To dates", met: true, evidence: "filterByDate(rows, 1 Dec, 18 Dec) keeps 14 of 20 rows." },
  { criterion: "Apply filter keeps the dates in the address", met: true, evidence: "After Apply the URL holds ?from=2026-12-01&to=2026-12-18." },
  { criterion: "An empty range says no shipments match", met: false, evidence: "From after To shows an empty table with no message." },
] })];
function QaLanding() {
  const [landed, setLanded] = useState(false);
  return (
    <div className="grid gap-3">
      <div className="flex gap-2">
        <Button type="button" variant="secondary" data-slot="qa-land" onClick={() => setLanded(true)} disabled={landed}>Land the verdict</Button>
        <Button type="button" variant="secondary" onClick={() => setLanded(false)} disabled={!landed}>Start over</Button>
      </div>
      <QaColumns events={landed ? QA_JUDGED : QA_STARTED} />
    </div>
  );
}

/** A released run as its page reads it (PRD 8.6): merged, then healthy in production. */
const RELEASED = {
  ...newRun({ id: 12, title: "Show the right name in the greeting", text: "The greeting shows the wrong name.", requester: "Rina", at: NOW - 3 * H }), stage: "live",
  log: [
    { actor: "Orchestrator", title: "Merged", text: "", at: NOW - H, version: "e518d39129f8835d768dcff4627a6f3c5f04eb79" },
    { actor: "Orchestrator", title: "Production healthy", text: "", at: NOW - 5 * M, health: { target: "production", url: "http://127.0.0.1:4802/health", status: 200, ms: 3, ok: true, checks: 1 } },
  ],
} as RunState;

function BuiltWith() {
  const [kind, setKind] = useState<BuildWith | null>(null);
  return <><BuildWithField id="sample-build" value={kind} onChange={setKind} /><BuildWithField id="sample-built" value={null} chosen="flutter" onChange={() => undefined} /></>;
}
function Parts() {
  const t = useT();
  const failure = failureWords(t, code, card).card;
  const a = t.actor;
  const checks = evidence.filter((e) => e.key !== "comment").map((e) => ({ label: t(`evidence.${e.key as "ci"}`), ok: e.ok }));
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
        <div className="flex flex-wrap items-center gap-3"><DataSourceLabel source="live" /><DataSourceLabel source="recorded" /><DataSourceLabel source="sample" /><SourceMark kind="system" /><SourceMark kind="agent" /></div>
        <div className="flex flex-wrap items-center gap-4"><ActorLabel actor="Builder" /><ActorLabel actor="Approver" person="Dimas Prakoso" /><ActorLabel actor="CI" /></div>
        <div className="flex flex-wrap items-center gap-4"><PersonRoleChip name="Rina Saputri" seed="rina.saputri" role="Admin" /><PersonRoleChip name="Owen Halim" seed="owen.halim" role="Owner" /><PersonRoleChip name="Dimas Prakoso" seed="dimas.prakoso" role="Approver" /></div>
      </Section>
      <Section title="L1 status line">
        <StatusLine text={t("line.verified")} at={NOW - 25 * M} now={NOW} />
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
        <Recorded what="the request, the plan, the change and what happened (the decision 24 layout; the G1 plan is the short form the System Analyst writes beside the Goal Baseline)" />
        <div />
        {/* Help v2 on a decision card (press ?): Show me points at this card's buttons. */}
        <HelpPanel role="Admin" page="decision" />
        <DecisionCard variant="g1" role={a("Owner")} request="Your request: export the monthly report as CSV" plan={plan} bound={"b".repeat(64)}
          clashes={[{ run: 3, files: ["src/reports/export.ts"] }, { run: 5, files: ["src/reports/csv.ts", "src/lib/format-date.ts"] }]} onDecide={none} />
        <DecisionCard variant="g2" role={a("Approver")} request="Dimas's request: fix the date format on the task list" change={{ before: "2026-12-17", after: "17/12/2026" }}
          checks={checks} details={<EvidenceBundle items={evidence} />} cost={{ usd: 0.07 }} bound={sha} preview={{ url: "http://127.0.0.1:41234/health", healthy: true }}
          recommendation={recommend({ gate: "g2", run: runAt({ stage: "verified", verdict: "PASS" }), checks: allChecks })} onDecide={none} />
        {/* An app whose tools are not on this computer: Approve waits for the tick. */}
        <DecisionCard variant="g2" role={a("Approver")} request="Rina's request: a list of today's jobs" change={{ text: "9 files changed." }} bound={sha} cost={{ usd: 1.4 }}
          checks={checks.map((c, i) => (i === 0 ? { ...c, ok: null } : c))} said={["ciUntried", "qaOnlyRead", "securityNotCalled"]}
          untried={{ by: { kind: "kotlin", missing: ["Gradle", "Android SDK Platform 37", "package com.squareup.retrofit2:retrofit:3.0.0"] }, onTryAgain: none }}
          recommendation={{ choice: null, because: "notTried" }} onDecide={none} />
        <DecisionCard variant="parked" role={a("Approver")} request="Export the monthly report as CSV" happened="The agent tried 3 times, but the CSV column order is still wrong." ways={["replan", "resume", "close"]}
          recommendation={recommend({ gate: "parked", run: runAt({ stage: "parked", parkCause: "qaLimit", reworks: 2 }) })} onDecide={none} />
        <DecisionCard variant="question" request="Export the monthly report as CSV" summary="Which date format should the due date use?" options={["DD/MM/YYYY", "YYYY-MM-DD"]}
          suggested={{ option: "YYYY-MM-DD", why: "The report already sorts dates this way, so the file stays in order." }} onDecide={none} />
        <DecisionCard variant="g2" role={a("Approver")} request="Rina's request: add a login reminder email" change={{ text: "3 files changed: the sign-in email and its test." }}
          checks={[...checks.slice(0, 6), { label: t("evidence.cost"), ok: true }]} details={<EvidenceBundle items={evidence} />} cost={{ usd: 0.92 }} bound={sha} preview={{ url: "http://127.0.0.1:41235/health", healthy: false }}
          recommendation={recommend({ gate: "g2", run: runAt({ stage: "verified", verdict: "PASS", risk: "High" }), checks: allChecks })} onDecide={none} />
        <DecisionCard variant="g2" role={a("Approver")} request="Dimas's request: fix the sort order of done tasks" change={{ text: "1 file changed." }} bound={sha}
          recommendation={recommend({ gate: "g2", run: runAt({ stage: "verified", verdict: "PASS" }), checks: null })} onDecide={none} />
        <DecisionCard variant="g2" role={a("Approver")} request="Fix the sort order of done tasks" bound={sha} blocked={blockWords(t, { code: "needsRole", act: "g2", role: "Approver", escalated: false }).text} onDecide={none} />
        <DecisionCard variant="g1" role={a("Owner")} request="Export the monthly report as CSV" plan={plan} bound={"b".repeat(64)} pending="approve" error={errorWords(t, moved).text} onDecide={none} />
      </div>
      <Section title="Home cards">
        <HomeTiles waitingForYou={2} working={3} spentTodayUsd={12.4} />
        <div className="grid gap-3 xl:grid-cols-3">
          <ProjectCard href="#" name="Tasks app" source="live" waiting={2} working={1} killed={false} />
          <ProjectCard href="#" name="Invoice portal" source="live" waiting={0} working={1} killed />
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
          <ActivityRow actor="CI" title="CI green, app not tried" text="What can run here passes. Nobody has built or tried this Kotlin app. Not on this computer: Gradle." at={NOW - 55 * M} now={NOW} />
          <ActivityRow actor="CI" title="CI failed (1/2)" text="" at={NOW - 2 * H} now={NOW} originalOpen />
        </ul>
      </Section>
      <Section title="Release approval, live and rolled back (PRD 8.6)">
        <div data-slot="g3-preview" className="grid gap-4">
          <DecisionCard variant="g3" role={t.actor("Owner")} request="The greeting shows the wrong name." bound={"e518d39129f8835d768dcff4627a6f3c5f04eb79"}
            ready={{ settings: true, keys: { set: 1, total: 1 }, server: { ok: true, status: 200, ms: 3, checks: 2, url: "http://127.0.0.1:4801/health" } }}
            release={{ title: RELEASED.title, users: "The greeting shows the signed-in person's own name.", approval: { name: "Rina", ago: "1 h ago", reason: "Tried it, the name is right." }, before: { run: 9, sha: "0123456789abcdef" } }}
            onDecide={() => {}} />
          <ChunkBoundary><InProduction run={RELEASED} blocked={null} busy={false} problem={null} released={{ command: "bun run deploy", before: "0123456789abcdef" }} onRollback={async () => {}} /></ChunkBoundary>
          <ChunkBoundary><InProduction run={RELEASED} blocked={null} busy={false} problem={null} onRollback={async () => {}}
            check={{ ok: true, at: NOW, since: NOW - H, why: null, detail: null, restartedAt: null }} /></ChunkBoundary>
          <ChunkBoundary><InProduction run={RELEASED} blocked={null} busy={false} problem={null} onRollback={async () => {}} onSwitch={async () => {}}
            check={{ ok: false, at: NOW, since: NOW, why: "off", detail: null, restartedAt: null }} off={{ at: NOW, byName: "Owen Halim", reason: "The prices on it are wrong." }} /></ChunkBoundary>
          <ChunkBoundary><RolledBack why={t("back.byPerson", { name: "Rina", reason: "The greeting is empty for new people." })} sha="0123456789abcdef" stopped={false}
            fix={<Button type="button" variant="secondary">{t("back.fix")}</Button>} /></ChunkBoundary>
        </div>
      </Section>
      <NetworkSections parkedWhat={failure.what} />
      <Section title="See the work: QA goals turning one by one as the verdict lands (pesanan C4 c)">
        <QaLanding />
      </Section>
      <Section title="See the work: UI/UX Designer with its sketch (pesanan C4 a)">
        <div data-slot="sketch-preview">
          <WorkBody actor="Designer" events={SKETCH_EVENTS} steps={SKETCH_STEPS} limits={{ ci: { used: 0, max: 2 }, rework: { used: 0, max: 2 } }}
            live={false} now={SKETCH_AT + 10 * 60_000} summary={false} onSummary={none}
            reading={{ title: "Add a date filter to the shipping report", requester: "Rina", question: null, waitingFor: [] }} />
        </div>
      </Section>
      <Section title="Built with: a new app, open and chosen before"><BuiltWith /></Section>
      <Section title="Generic parts (design system)">
        <div className="flex flex-wrap items-center gap-6"><LimitCounter label={t("limit.ci")} used={1} max={3} text={t("count.ci", { used: 1, max: 3 })} /><LimitCounter label={t("limit.rework")} used={2} max={2} text={t("count.rework", { used: 2, max: 2 })} /></div>
      </Section>
    </div>
  );
}

export function PartsPreview({ lang, messages }: { lang: Lang; messages: Messages }) {
  return (
    // The 3D office reads the home data: the preview gives it the app's query client so "View in 3D" opens here too.
    <QueryProvider>
    <LangProvider value={lang} messages={messages}>
      <main className="mx-auto grid gap-6 p-6">
        <h1 className="text-title text-fg">AI-DLC parts</h1>
        <Parts />
      </main>
    </LangProvider>
    </QueryProvider>
  );
}
