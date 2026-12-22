"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useMemo, useRef, useState } from "react";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { isDeployEffect, limits, steps, waitingOn, type Actor, type RunState } from "@starterkit/shared/aidlc/run";
import { shortPlan } from "@starterkit/shared/aidlc/plan-summary";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { recommend } from "@starterkit/shared/aidlc/recommend";
import { AvatarStack, EmptyState, Panel, RouteTabs } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AgentIcon, FolderIcon, NotFoundIcon, PersonIcon, RefreshIcon, TimeIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { isNotFound } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { activityFilter } from "./activity";
import { ActivityFeed } from "./components/activity-feed";
import { FlowStepper } from "./components/flow-stepper";
import { RunKpis } from "./components/run-kpis";
import { activityEntries, builderFields, clashesOf, flowRows, kpis, runEnded, type DocKey } from "./detail-model";
import { DecisionCard, type DecisionVariant } from "./components/decision-card";
import { networkLegend } from "./components/network-legend";
import { RunFlow } from "./components/run-flow";
import { StaleNotice } from "./components/stale-notice";
import { RoomLine } from "./components/room-line";
import { roomLeft } from "./room-left";
import { MetaItem, MetaRow } from "./components/meta";
import { agoText } from "./components/status-line";
import { useT } from "./i18n/lang";
import { useBack } from "./use-back";
import { titleWords, type Gate } from "./localize";
import { recentByDesk } from "./network";
import { networkOfRun } from "./network";
import { placed, placeKnown, stood, withRoster } from "./run-place";
import { EventsNote } from "./components/events-note";
import { workTasks } from "./work-model";
import { stateWord } from "./lists-model";
import { ageWords } from "./components/dur-text";
import { cn } from "@starterkit/ui/lib/cn";
import { g2View } from "./g2-model";
import { decisionBody, deskActor, finalApproval, g3Ready, gateOf, nextDecision, overCap, ownDecisionOff, pendingKey, personName, releasedWith, releaseSha, rolledBack, runMode, usdText, workActor, RUN_TABS, runTab, type RunTab } from "./run-page";
import { InProduction } from "./components/in-production";
import { causeWords, RolledBack } from "./components/rolled-back";
import { NewRequest } from "./top-bar";
import { AIDLC_RUN_SHAPE } from "./shapes";
import { useNow } from "./store";
import { useAidlcActivity, useRunEvents } from "./use-activity";
import { useAidlcActions, useAidlcLive, useAidlcProject, useAidlcRun, useAidlcRunPlace, useAidlcWaitingForMe } from "./use-aidlc";

const HOME = "/aidlc";
const VARIANT: Record<Gate, DecisionVariant> = { g1: "g1", g2: "g2", g3: "g3", answer: "question", parked: "parked" };
/** The final approval card's files, at most this many named; the rest are counted. */
const FILES_SHOWN = 5;
/** The five G2 checks of PRD §12.13 in the card's order, each with its label. */
const CHECKS = [
  ["ci", "g2.check.ci"], ["qaAllMet", "g2.check.qa"], ["safety", "g2.check.safety"], ["lockedUnchanged", "g2.check.locked"], ["configUnchanged", "g2.check.config"],
] as const;

function Failed({ title, text, onRetry }: { title: string; text: string; onRetry: () => void }) {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={title} />
      <Panel>
        <div className="grid justify-items-start gap-3">
          <p role="alert" className="m-0 text-body text-fg">{text}</p>
          <Button variant="secondary" onClick={onRetry}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
        </div>
      </Panel>
    </div>
  );
}

/**
 * The run page (PRD 12.4 "Detail run"): its address carries only the run's id, so where it lives is read first; a run the
 * viewer can't see is the same "doesn't exist" as an unknown one, with the way back to Home.
 */
export function AidlcRunScreen({ id }: { id: string }) {
  const t = useT();
  const place = useAidlcRunPlace(id);
  const skeleton = useDelayedFlag(!place.data && !place.error);
  if (isNotFound(place.error)) {
    return (
      <div className="grid gap-section">
        <PageHeader title={t("run.notFound")} />
        <Panel>
          <EmptyState icon={NotFoundIcon} title={t("run.notFound")} description={t("run.notFoundText")}
            action={<Button asChild variant="secondary"><Link href={HOME}>{t("run.toHome")}</Link></Button>} />
        </Panel>
      </div>
    );
  }
  if (place.error) return <Failed title={t("home.title")} text={t("run.loadFailed")} onRetry={() => void place.refetch()} />;
  if (!place.data || skeleton) return <LoadingShape sections={AIDLC_RUN_SHAPE} shown={skeleton} />;
  return <RunDetail space={place.data.spaceId} id={id} />;
}

// See the work loads on demand: no route's first load carries the view (PRD 0.59, budget headroom about 1 KB).
const WorkDialog = dynamic(() => import("./components/work-dialog"), { ssr: false });
const MoveFullDialog = dynamic(() => import("./components/move-full-dialog"), { ssr: false });
// Q18: the Files tab's body loads when the tab opens, outside the page's first load.
const FilesTab = dynamic(() => import("./components/files-tab"), { ssr: false });

function RunDetail({ space, id }: { space: string; id: string }) {
  const t = useT();
  const { user } = useAuth();
  const back = useBack();
  const now = useNow();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const q = useAidlcRun(space, id);
  const retryAt = useAidlcLive(space);
  const project = useAidlcProject(space);
  const actions = useAidlcActions(space);
  // Q21: the next decision waiting for the viewer, on the card and in the toast after deciding.
  const next = nextDecision(useAidlcWaitingForMe().data?.items, id);
  const [sending, setSending] = useState<string | null>(null);
  const filter = useMemo(() => activityFilter(new URLSearchParams(search.toString())), [search]);
  const tab = runTab(search);
  // Flow is the plain address; the other tabs keep the rest of the query (Activity's agent filter).
  const tabHref = (x: RunTab) => {
    const next = new URLSearchParams(search.toString());
    if (x === "flow") next.delete("tab"); else next.set("tab", x);
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const activity = useAidlcActivity(space, id, filter);
  const eventsQ = useRunEvents(space, id), events = eventsQ.items;
  const logState = events ? (eventsQ.missing ? "partial" as const : eventsQ.cut ? "cut" as const : "ready" as const) : eventsQ.error ? "failed" as const : "loading" as const;
  const skeleton = useDelayedFlag(!q.data && !q.error);
  // Focus goes back to what opened See the work when it closes (the sheet mounts after the URL changes, so Radix alone
  // finds focus already on the page body).
  const workFrom = useRef<HTMLElement | null>(null);
  // Q20: the ⋯ menu's "Move to the full path", offered only to someone the API says may (viewer.moveFull).
  const [moving, setMoving] = useState(false);

  if (isNotFound(q.error)) return <AidlcRunScreenGone />;
  if (q.error && !q.data) return <Failed title={t("home.title")} text={t("run.loadFailed")} onRetry={() => void q.refetch()} />;
  const d = q.data, words = q.words;
  if (!d || !words || skeleton) return <LoadingShape sections={AIDLC_RUN_SHAPE} shown={skeleton} />;

  // Request detail v2 (PRD 0.76): the KPI strip, the Stepper's nine lay steps and the Activity lines, from the log.
  const log = (events ?? []).map((x) => x.event as unknown as RunEvent), recorded = d.source === "recorded";
  const run = withRoster(d.run as unknown as RunState, log);
  // The run's own version of the rules (Q12): limits, the recommendation and the network read as the server decides.
  const policy = ruledBy(d.rules);
  const gate = gateOf(run);
  const blocked = gate ? words.blocked[gate] : null;
  // PRD 4.3 (1.18): the requester without "Can approve own requests" reads their own G1, G2 or G3 card; a PO decides.
  const readOnly = ownDecisionOff(gate, gate ? d.viewer.blocked[gate] : null, run.requester, user.id);
  // The same person's rollback names who decides it in the same words, not "the person who sent it".
  const rollbackBlocked = d.viewer.blocked.rollback?.code === "needsRole" && run.requester === user.id ? t("decision.poDecides") : words.blocked.rollback?.text ?? null;
  // "Your turn" only for a viewer who may take the decision the run waits on (the same rule as the gate's block).
  const mine = gate != null && blocked == null;
  const waits = waitingOn(run);
  const decides = waits === "Owner" || waits === "Approver" ? waits : undefined;
  const spent = run.log.reduce((n, e) => n + (e.cost ?? 0), 0);
  const capUsd = project.data?.caps.runUsd ?? 0;
  const light = placed(run).triage?.path === "light";
  // PRD §12.13 item 2: the final approval card from the facts logged on Verified PR; none logged keeps "not available".
  const g2 = gate === "g2" ? g2View(run) : null;

  const undone = rolledBack(run);
  const approval = gate === "g3" ? finalApproval(run) : null;

  const decide = async (choice: string, reason: string) => {
    if (!gate) return;
    const body = decisionBody(run, gate, choice, reason);
    if (!body) return;
    setSending(pendingKey(run, gate, choice, reason));
    const ok = await actions.decide(id, body);
    setSending(null);
    if (ok) toast(t("run.decided"), next ? { action: { label: t("decision.next"), onClick: () => router.push(next.href) } } : undefined);
  };
  const seeWork = (desk: string) => { const actor = deskActor(desk); if (actor) openWork(actor); };
  const openWork = (actor: Actor) => {
    workFrom.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const next = new URLSearchParams(search.toString());
    // See the work (PRD 12.11): the Software Engineer's desk opens its coding view; the other desks keep their Activity
    // until their slices land. In the URL, so the view is shareable and Back closes it.
    if (workActor(actor)) {
      next.set("work", actor);
      router.push(`${pathname}?${next.toString()}`, { scroll: false });
      return;
    }
    next.set("actor", actor);
    next.set("tab", "activity");
    router.replace(`${pathname}?${next.toString()}#activity`, { scroll: false });
    document.getElementById("activity")?.scrollIntoView({ block: "start" });
  };
  const work = workActor(search.get("work"));
  const closeWork = () => {
    const next = new URLSearchParams(search.toString());
    next.delete("work");
    next.delete("view");
    const qs = next.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  // The handoff's countdown ended: the sheet follows this request to the next agent (Back returns to the one before).
  const followWork = (to: string) => {
    const next = new URLSearchParams(search.toString());
    next.set("work", to);
    router.push(`${pathname}?${next.toString()}`, { scroll: false });
  };
  // Summary only (PRD 12.11) lives in the URL beside the view it trims, so a shared link opens the same way.
  const setSummary = (on: boolean) => {
    const next = new URLSearchParams(search.toString());
    if (on) next.set("view", "summary"); else next.delete("view");
    router.replace(`${pathname}?${next.toString()}`, { scroll: false });
  };
  const seeWorkLink = (
    <button type="button" onClick={() => seeWork("builder")} className="rounded-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("net.panel.seeWork")}</button>
  );
  const openDecision = () => document.getElementById("decision")?.scrollIntoView({ block: "start" });
  // The network's six agents (PRD 12.10.1): read from the run itself, and each desk's latest events in the viewer's words.
  // Without its newest events the latest task list may be an old one: no count is better than a wrong one.
  const tasks = eventsQ.missing === "failed" ? null : workTasks(log);
  const network = networkOfRun(run, { tasks: tasks ? { done: tasks.done, total: tasks.items.length } : null, mine, recorded, policy });
  const recent = Object.fromEntries(Object.entries(recentByDesk(log, (e) => titleWords(t, e.title).text)).map(([k, v]) => [k, { recent: v }]));
  const names = (p: string) => d.people?.[p] ?? (p === d.requester ? d.requesterName ?? undefined : undefined);
  // The two people the network draws, from the log: who sent the request, and who gave the final approval once it is given.
  const g2By = finalApproval(run)?.person;
  const people = { owner: personName(names(run.requester) ?? run.requester) ?? null, approver: (g2By && personName(names(g2By) ?? g2By)) || null };
  const undoneWhy = undone ? causeWords(t, undone.cause, undone.cause.code === "person" && undone.cause.person ? personName(names(undone.cause.person) ?? undone.cause.person) ?? null : null) : "";
  const clockNow = now || run.at;
  const mode = runMode(d.source);
  const age = Math.max(0, clockNow - run.at);
  const ended = runEnded(run.stage);
  const feed = activityEntries(log, names);
  const feedRows = filter.actor ? feed.rows.filter((r) => r.actor === filter.actor) : feed.rows;
  // A document named by an event opens in the System Analyst's document view (See the work, PRD 0.61).
  const openDoc = (_doc: DocKey) => openWork("Planner");

  return (
    <div className="grid gap-section">
      <PageHeader title={run.title} crumb={`#${d.number}`} back={back}
        // Q5: the mode once, beside the title (PRD 12.4), and Copy link in the ⋯ menu (the number stays in the address).
        status={<span data-slot="run-mode" title={t(`bar.modeHelp.${mode}`)} className="inline-flex items-center gap-1.5 text-body-sm text-fg-2">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", mode === "live" ? "bg-healthy-mark" : "bg-fg-3")} />{t(`bar.mode.${mode}`)}</span>}
        more={[{ label: t("run.copyLink"), menuOnly: true, onSelect: () => {
          navigator.clipboard.writeText(`${location.origin}/aidlc/requests/${encodeURIComponent(id)}`)
            .then(() => toast.success(t("run.linkCopied")), () => toast.error(t("run.linkFailed")));
        } }, ...(d.viewer.moveFull ? [{ label: t("path.menu"), menuOnly: true, onSelect: () => setMoving(true) }] : [])]}
        description={(
          // Less text (PRD 0.57): the project, the state in a short word, the age; the full sentence and who it waits on
          // stay as each item's tooltip and screen reader text. The path moved into Flow, the run number is gone.
          <MetaRow>
            {project.data?.name && <MetaItem icon={FolderIcon} label={t("meta.project", { name: project.data.name })}>{project.data.name}</MetaItem>}
            {/* Design, 18 Dec 2026: an ended run's state carries its time ("Merged 5 h ago"), one item instead of the word
                and a bare age that read like a duration beside the KPI's "Took". */}
            <MetaItem icon={gate ? PersonIcon : AgentIcon} className="font-medium text-fg"
              label={decides ? `${words.line.text} ${t("run.waitingOn", { who: t.actor(decides) })}` : words.line.text}>
              {ended ? t("meta.endedAgo", { state: stateWord(t, run), ago: agoText(t, age) }) : stateWord(t, run)}
            </MetaItem>
            {/* Who may decide now, by the Requests row's rule (design: the header's avatar instead of "Waiting on"). */}
            {d.waitingFor && d.waitingFor.names.length > 0 && <AvatarStack names={d.waitingFor.names} seeds={d.waitingFor.names} size={24} max={3} />}
            {!ended && <MetaItem icon={TimeIcon} label={t("statusLine.last", { ago: agoText(t, age) })}>{ageWords(t, age)}</MetaItem>}
            {/* PRD 0.64: past its cost cap the run goes on; the header says so in words with a warning icon, never a badge. */}
            {overCap(spent, capUsd) && <MetaItem icon={WarningIcon} className="text-degraded-ink" iconClassName="text-degraded-ink"
              label={t("cost.overCapText", { spent: usdText(spent), cap: usdText(capUsd) })}>{t("cost.overCap", { cap: usdText(capUsd) })}</MetaItem>}
          </MetaRow>
        )} />
      {events && <RunKpis k={kpis(run, log, clockNow, recorded)} capUsd={capUsd} />}
      {/* Q5: kept data after a failed refresh says from when, with Refresh now (PRD 12.4, catalog of states). */}
      {q.error && <StaleNotice q={q} />}
      {!gate && <RoomLine rooms={roomLeft(limits(run, policy))} />}
      {gate && (
        <div id="decision" className="scroll-mt-24">
          <DecisionCard variant={VARIANT[gate]} next={next} sendBacks={gate === "g2" ? limits(run, policy).rework : undefined} role={waits ? t.actor(waits) : undefined} request={run.text}
            summary={gate === "answer" ? run.question?.text : undefined} options={gate === "answer" ? run.question?.options : undefined}
            suggested={gate === "answer" && run.question?.suggested != null && run.question.options[run.question.suggested] && run.question.suggestedWhy
              ? { option: run.question.options[run.question.suggested]!, why: run.question.suggestedWhy } : undefined}
            clashes={gate === "g1" ? clashesOf(log) : undefined}
            plan={gate === "g1" ? shortPlan(run.planSummary, run.baselineVersion) ?? undefined : undefined}
            bound={gate === "g1" ? run.baselineVersion ?? undefined : gate === "g2" ? run.reviewSha ?? undefined : gate === "g3" ? releaseSha(run) : undefined}
            ready={gate === "g3" ? g3Ready(run) ?? undefined : undefined}
            release={gate === "g3" ? {
              title: run.title, users: shortPlan(run.planSummary, run.baselineVersion)?.build ?? run.text, before: d.production,
              approval: approval && { name: (approval.person && personName(names(approval.person) ?? approval.person)) ?? null, ago: agoText(t, Math.max(0, clockNow - approval.at)), reason: approval.reason },
            } : undefined}
            preview={gate === "g2" ? run.preview ?? undefined : undefined}
            cost={gate === "g2" && capUsd ? { usd: spent, capUsd } : undefined}
            change={gate === "g2" ? {
              // From the logged facts: the files with their line counts; a run without them says so, never a made-up count.
              text: g2?.files ? (
                <span className="grid gap-1">
                  <span className="flex flex-wrap items-center gap-2">{t("g2.files", { n: g2.files.length })}{seeWorkLink}</span>
                  <ul className="m-0 grid list-none gap-0.5 p-0">
                    {g2.files.slice(0, FILES_SHOWN).map((f) => (
                      <li key={f.path} className="flex items-baseline gap-2 text-body-sm"><span className="truncate font-mono text-fg">{f.path}</span><span className="tabular shrink-0 text-fg-3">+{f.added} −{f.removed}</span></li>
                    ))}
                    {g2.files.length > FILES_SHOWN && <li className="text-body-sm text-fg-3">{t("g2.moreFiles", { n: g2.files.length - FILES_SHOWN })}</li>}
                  </ul>
                </span>
              ) : <span className="flex flex-wrap items-center gap-2">{t("g2.changedNotYet")}{seeWorkLink}</span>,
            } : undefined}
            checks={g2?.checks ? CHECKS.filter(([k]) => typeof g2.checks![k] === "boolean").map(([k, label]) => ({ label: t(label), ok: g2.checks![k]! })) : undefined}
            notes={g2?.notes}
            details={g2 && g2.criteria.length > 0 ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {g2.criteria.map((c, i) => (
                  <li key={i} className="grid gap-0.5 text-body-sm">
                    <span className="flex items-start gap-2 text-fg"><span aria-hidden="true" className={cn("mt-2 size-1.5 shrink-0 rounded-full", c.met ? "bg-healthy-mark" : "bg-down-mark")} />{c.criterion}<span className="sr-only">{c.met ? t("g2.met") : t("g2.notMet")}</span></span>
                    {c.evidence && <span className="pl-3.5 text-fg-3">{c.evidence}</span>}
                  </li>
                ))}
              </ul>
            ) : undefined}
            happened={gate === "parked" ? words.failure?.card.what : undefined} full={!light}
            pendingMerge={gate === "parked" && run.applying?.kind === "merge"}
            recommendation={gate === "g2" || gate === "parked" ? recommend({ gate, run, checks: g2?.checks ?? null, policy }) : null}
            readOnly={readOnly} blocked={blocked?.text ?? null} choiceBlocked={gate === "g3" ? { release: words.blocked.release?.text ?? null } : undefined}
            pending={actions.busy === "decide" ? sending : null} error={actions.problem?.text ?? null}
            room={<RoomLine rooms={roomLeft(limits(run, policy))} />}
            onDecide={({ choice, reason }) => void decide(choice, reason)} />
        </div>
      )}
      {(run.stage === "live" || run.applying?.kind === "rollback") && (
        <InProduction run={run} blocked={rollbackBlocked} busy={actions.busy === "decide"} problem={actions.problem?.text ?? null}
          replacedBy={d.viewer.blocked.rollback?.code === "notLatestRelease" ? d.viewer.blocked.rollback.run ?? null : null}
          released={releasedWith(log)}
          onRollback={async (reason) => {
            // A refused rollback keeps the dialog open with its reason typed (AGENTS §7).
            if (!(await actions.decide(id, { gate: "rollback", reason }))) throw new Error(t("rollback.notSent"));
            toast(t("rollback.asked"));
          }} />
      )}
      {undone && (
        <RolledBack why={undoneWhy} sha={undone.sha} stopped={undone.stopped} fix={(
          <NewRequest fix={{ label: t("back.fix"), project: project.data?.id ?? null, text: () => t("back.fixText", {
            title: run.title, n: d.number, why: undoneWhy, url: `${location.origin}/aidlc/requests/${encodeURIComponent(id)}`,
          }) }} />
        )} />
      )}
      {run.stage === "merged" && run.log.some((e) => e.title === "No deploy set up") && <p data-slot="no-deploy" className="m-0 text-body-sm text-fg-2">{t("run.noDeploy")}</p>}
      <RouteTabs aria-label={t("run.tabs")}>
        {RUN_TABS.map((x) => <Link key={x} href={tabHref(x)} scroll={false} aria-current={x === tab ? "page" : undefined}>{t(`run.${x}`)}</Link>)}
      </RouteTabs>
      {tab === "files" && <FilesTab space={space} id={id} run={run} ended={recorded || ended} light={light} name={names} />}
      {tab === "flow" && <Panel title={t("run.flow")} legend={networkLegend(t, { mine, parked: run.stage === "parked" ? 1 : 0 })}>
        {/* A recorded run whose log does not say where it ended: no drawing may claim a step. */}
        {!placeKnown(run, recorded) ? <EmptyState icon={NotFoundIcon} title={t("run.placeUnknown")} description={t("run.placeUnknown.why")} /> : <RunFlow title={run.title} runRef={`#${d.number}`} project={project.data?.name ?? ""} light={light} now={words.line.text}
          steps={steps(stood(run, recorded))} limits={limits(run, policy)} network={network} details={recent} people={people} log={log} logState={logState} wholeFrom={eventsQ.wholeFrom} onRetryLog={eventsQ.refetch} cost={{ spentUsd: spent, capUsd }}
          applying={run.applying && !isDeployEffect(run.applying) ? run.applying.kind : null} heading={false}
          builderLabel={builderFields(run).map((f) => t(`plan.field.${f}`)).join(" · ") || null} onSeeWork={seeWork} onOpenDecision={gate ? openDecision : undefined}
          stepper={events ? <div className="grid gap-3">
            <EventsNote steps cut={eventsQ.cut} missing={eventsQ.missing} onRetry={eventsQ.refetch} />
            <FlowStepper rows={flowRows(run, log, names, clockNow, recorded)} now={now} onSeeWork={openWork} />
          </div> : undefined} />}
      </Panel>}
      {tab === "activity" && <section id="activity" className="scroll-mt-24">
        <Panel title={t("run.activity")} actions={(
          <span className="flex items-center gap-3 text-caption text-fg-3">
            {feed.demo && <span title={t("act.demoTip")} className="rounded-sm bg-tray px-2 py-0.5 text-fg-2">{t("act.demo")}</span>}
            {t("act.newest")}
          </span>
        )}>
          {/* Q5: the stream broke; what is shown stays, and it says when it tries again. */}
          {retryAt && (
            <p data-slot="live-paused" role="status" className="m-0 flex items-center gap-2 text-body-sm text-fg-2">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-fg-3" />
              {t("run.livePaused", { s: Math.max(1, Math.ceil((retryAt - (now || retryAt)) / 1000)) })}
            </p>
          )}
          {filter.actor && (
            <p className="m-0 flex flex-wrap items-center gap-2 text-body-sm text-fg-2">
              {t("run.filtered", { actor: t.actor(filter.actor) })}
              <Link href={`${pathname}?tab=activity`} className="font-medium text-fg underline underline-offset-4">{t("run.showAll")}</Link>
            </p>
          )}
          {activity.error && !activity.view
            ? (
              <div className="grid justify-items-start gap-3">
                <p role="alert" className="m-0 text-body text-fg">{t("run.activityFailed")}</p>
                <Button variant="secondary" onClick={activity.refetch}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
              </div>
            )
            : !activity.view
              ? <p aria-busy="true" className="m-0 text-body-sm text-fg-3">{t("run.activity")}</p>
              : activity.view.rows.length === 0
                ? <p className="m-0 text-body-sm text-fg-2">{t("run.activityEmpty")}</p>
                : <ActivityFeed rows={feedRows} now={now} onOpenDoc={openDoc} onOpenFile={() => openWork("Builder")} />}
          <EventsNote cut={activity.truncated} missing={activity.missing} onRetry={activity.refetch} />
        </Panel>
      </section>}
      {moving && <MoveFullDialog space={space} id={id} onClose={() => setMoving(false)} />}
      {work && <WorkDialog space={space} id={id} run={run} policy={policy} recorded={recorded} actor={work} summary={search.get("view") === "summary"} onSummary={setSummary} onClose={closeWork}
        waitingFor={d.waitingFor?.names ?? []} requester={d.requesterName ?? personName(d.requester) ?? null} onFollow={followWork} onWatch={(x) => router.push(`/aidlc/requests/${encodeURIComponent(x.runId)}?work=${x.actor}`, { scroll: false })} returnFocus={() => workFrom.current?.isConnected ? workFrom.current : null} />}
    </div>
  );
}

function AidlcRunScreenGone() {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("run.notFound")} />
      <Panel>
        <EmptyState icon={NotFoundIcon} title={t("run.notFound")} description={t("run.notFoundText")}
          action={<Button asChild variant="secondary"><Link href={HOME}>{t("run.toHome")}</Link></Button>} />
      </Panel>
    </div>
  );
}
