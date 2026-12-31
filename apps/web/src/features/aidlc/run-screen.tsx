"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useCallback, useRef, useState } from "react";
import { decisionDue } from "@starterkit/shared/aidlc/due";
import { mayPushAgain, pushOutcome } from "@starterkit/shared/aidlc/source-push";
import type { RunEvent } from "@starterkit/shared/aidlc/events";
import { designsFirst, isDeployEffect, limits, parkedWays, releaseHold, steps, turnOf, type Actor, type RunState } from "@starterkit/shared/aidlc/run";
import { shortPlan } from "@starterkit/shared/aidlc/plan-summary";
import { dotState } from "@starterkit/shared/aidlc/home-runs";
import { ruledBy } from "@starterkit/shared/aidlc/org-policy";
import { planCheckFor } from "@starterkit/shared/aidlc/plan-check";
import { recommend } from "@starterkit/shared/aidlc/recommend";
import { AvatarStack, ChunkBoundary, EmptyState, Panel, Segmented } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AgentIcon, CodeIcon, FolderIcon, NotFoundIcon, PersonIcon, RefreshIcon, TimeIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { isNotFound } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { FlowStepper } from "./components/flow-stepper";
import { RunKpis } from "./components/run-kpis";
import { builderFields, changesOf, clashesOf, flowRows, kpis, runEnded } from "./detail-model";
import { DecisionCard, type DecisionVariant } from "./components/decision-card";
import { networkLegend } from "./components/network-legend";
import { RunFlow } from "./components/run-flow";
import { LazyShape } from "./components/lazy-shape";
import { StaleNotice } from "./components/stale-notice";
import type { RunDialog } from "./components/run-dialogs";
import { PersonNextLine } from "./components/person-next";
import { buildName } from "./build-with-field";
import { MetaItem, MetaRow } from "./components/meta";
import { Evidence } from "./components/proof";
import { agoText } from "./components/status-line";
import { useT } from "./i18n/lang";
import { useBack } from "./use-back";
import type { Gate } from "./localize";
import { placed, placeKnown, stood, withRoster } from "./run-place";
import { stateArt } from "./components/state-art";
import { stateWord } from "./lists-model";
import { ageWords } from "./components/dur-text";
import { cn } from "@starterkit/ui/lib/cn";
import { g2View } from "./g2-model";
import { decisionBody, deskActor, finalApproval, g3Ready, gateOf, nextDecision, ownDecisionOff, pendingKey, personName, personNext, releasedWith, releaseSha, rolledBack, stopImpact, runMode, workActor, RUN_TABS, runTab, type RunTab } from "./run-page";
import { causeWords } from "./components/cause-words";
import { AIDLC_RUN_SHAPE } from "./shapes";
import { stepStartedAt } from "./now-model";
import { useNow } from "./store";
import { useDesignNotes, useRunDesign } from "./use-run-design";
import { useRunEvents } from "./use-run-events";
import { useAidlcActions, useAidlcLive, useAidlcProject, useAidlcRun, useAidlcRunPlace, useAidlcWaitingForMe, useLiveSwitch } from "./use-aidlc";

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
          <EmptyState icon={NotFoundIcon} art={stateArt("missing")} title={t("run.notFound")} description={t("run.notFoundText")}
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
/** Loaded only for a merge that did not reach its source: most runs never show it. */
const SourcePushNotice = dynamic(() => import("./components/source-push-notice").then((m) => m.SourcePushNotice), { ssr: false, loading: () => <LazyShape h={92} /> });
/** Where the final approval is asked for and after it: the code before and after, and what a security request fixes. */
const CodeCompare = dynamic(() => import("./components/code-compare"), { ssr: false, loading: () => <LazyShape h={420} /> });
const FixedFindings = dynamic(() => import("./components/fixed-findings"), { ssr: false });
/** Only a released run has it: its panel keeps its place while it loads. */
const InProduction = dynamic(() => import("./components/in-production").then((m) => m.InProduction), { ssr: false, loading: () => <LazyShape h={200} /> });
/** Only a rolled back run has these two: why it went back, and its fix request. */
const RolledBack = dynamic(() => import("./components/rolled-back").then((m) => m.RolledBack), { ssr: false, loading: () => <LazyShape h={260} /> });
const NewRequest = dynamic(() => import("./top-bar").then((m) => m.NewRequest), { ssr: false });
/** Only a request merged where no deploy is set up offers to set it up. */
const NoDeploy = dynamic(() => import("./components/no-deploy").then((m) => m.NoDeploy), { ssr: false, loading: () => <LazyShape h={180} /> });
/** Only a log that is not whole (pages that failed or are still coming, a very long run) has a note. */
const EventsNote = dynamic(() => import("./components/events-note").then((m) => m.EventsNote), { ssr: false });
/** What the agent does this moment, only while one works: the card keeps its place while it loads. */
const UntriedNotice = dynamic(() => import("./components/untried-notice").then((m) => m.UntriedNotice), { ssr: false, loading: () => <LazyShape h={140} /> });
const NowCard = dynamic(() => import("./components/now-card"), { ssr: false, loading: () => <LazyShape h={260} /> });
/** A product's plan (PRD 19.2): only the request that writes one has it. */
const ProductPlan = dynamic(() => import("./components/product-plan"), { ssr: false, loading: () => <LazyShape h={420} /> });
/** The run's design in Figma, on demand: most projects have none, and the card reads it with the page. */
const DesignCard = dynamic(() => import("./components/design-card"), { ssr: false });
/** Move to the full path, stop the request, check QA's result: the last only when the API offers it (viewer.review). */
const ReleaseHold = dynamic(() => import("./components/release-hold").then((m) => m.ReleaseHold), { ssr: false });
const RunDialogs = dynamic(() => import("./components/run-dialogs"), { ssr: false });
// Q18: the Files tab's body loads when the tab opens, outside the page's first load.
const FilesTab = dynamic(() => import("./components/files-tab"), { ssr: false });
// So does the Activity tab's, with its wording of every event (bundle budget, lazy-parts.test.ts).
const ActivityTab = dynamic(() => import("./components/activity-tab"), { ssr: false, loading: () => <LazyShape h={320} /> });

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
  const switchLive = useLiveSwitch(space);
  const actions = useAidlcActions(space);
  // Q21: the next decision waiting for the viewer, on the card and in the toast after deciding.
  const next = nextDecision(useAidlcWaitingForMe().data?.items, id);
  const designQ = useRunDesign(space, id), design = !!designQ.data?.design || (!!designQ.error && !designQ.data);
  const [planOpen, setPlanOpen] = useState(false);
  const designNotes = useDesignNotes(designQ.data?.plan === "ready" ? designQ.data.design?.id ?? null : null);
  const [planSeen, setPlanSeen] = useState(false);
  const markPlanSeen = useCallback(() => setPlanSeen(true), []);
  const [sending, setSending] = useState<string | null>(null);
  const tab = runTab(search);
  // Flow is the plain address; the other tabs keep the rest of the query (Activity's agent filter).
  const tabHref = (x: RunTab) => {
    const next = new URLSearchParams(search.toString());
    if (x === "flow") next.delete("tab"); else next.set("tab", x);
    const qs = next.toString();
    return qs ? `${pathname}?${qs}` : pathname;
  };
  const eventsQ = useRunEvents(space, id), events = eventsQ.items;
  const logState = events ? (eventsQ.missing ? "partial" as const : eventsQ.cut ? "cut" as const : "ready" as const) : eventsQ.error ? "failed" as const : "loading" as const;
  const skeleton = useDelayedFlag(!q.data && !q.error);
  // Focus goes back to what opened See the work when it closes (the sheet mounts after the URL changes, so Radix alone
  // finds focus already on the page body).
  const workFrom = useRef<HTMLElement | null>(null);
  // The dialog that is open: Q20's "Move to the full path", PRD 1.34's "Stop this request" (also on the Working now card), PRD
  // 1.38's "Reopen this request" or PRD 11.1's check of QA's result, each offered only to someone the API says may (viewer).
  const [asking, setAsking] = useState<RunDialog | null>(null);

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
  // A new app's design is approved with its plan: nothing to decide while it is drawn, then the two in one card.
  const plan = gate !== "g1" ? "none" : designQ.data?.plan ?? (designsFirst(run) ? "unknown" : "none"), drawing = plan === "waiting";
  const seenDesign = designQ.data?.design ?? null, ready = plan === "ready" && !!seenDesign;
  const mayNote = ready && !blocked && !readOnly;
  // The same person's rollback names who decides it in the same words, not "the person who sent it".
  const rollbackBlocked = d.viewer.blocked.rollback?.code === "needsRole" && run.requester === user.id ? t("decision.poDecides") : words.blocked.rollback?.text ?? null;
  // "Your turn" only for a viewer who may take the decision the run waits on (the same rule as the gate's block).
  const mine = gate != null && blocked == null;
  // What this person decides as, in the order the decision is kept (`decidedAs`): Product Owner, the sender, else an Admin.
  const as = d.viewer.roles.includes("Owner") ? t.actor("Owner") : run.requester === user.id ? t("decision.asSender") : t.actor("Admin");
  const spent = run.log.reduce((n, e) => n + (e.cost ?? 0), 0);
  const light = placed(run).triage?.path === "light";
  // PRD §12.13 item 2: the final approval card from the facts logged on Verified PR; none logged keeps "not available".
  const g2 = gate === "g2" ? g2View(run) : null;

  const designCard = {
    space, id, project: project.data?.name ?? "", figmaUrl: project.data?.figma.url ?? null,
    agentOff: Boolean(project.data && (!project.data.agentRoles.includes("Designer") || project.data.orgAgentsOff.includes("Designer"))),
  };

  const proposed = run.product?.result, productPlan = proposed && <ChunkBoundary><ProductPlan space={space} id={id} from={run.product!.from} plan={proposed} deciding={gate === "g1"} onShown={markPlanSeen} /></ChunkBoundary>;
  const undone = rolledBack(run);
  const noDeploy = run.log.find((e) => e.title === "No deploy set up");
  const approval = gate === "g3" ? finalApproval(run) : null, held = releaseHold(run)?.releaseBlock;

  const decide = async (choice: string, reason: string, untriedRead = false) => {
    if (!gate) return;
    const body = decisionBody(run, gate, choice, reason, ready ? seenDesign.id : undefined, untriedRead);
    if (!body) return;
    setSending(pendingKey(run, gate, choice, reason));
    const ok = await actions.decide(id, body);
    setSending(null);
    if (ok) designNotes.clear();
    if (ok) toast(t("run.decided"), next ? { action: { label: t("decision.next"), onClick: () => router.push(next.href) } } : undefined);
  };
  const onTryAgain = d.viewer.tryAgain ? () => setAsking("tryAgain") : undefined;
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
  // The network's six agents (PRD 12.10.1): read from the run itself, once drawn (run-network.ts).
  const network = { run, log, mine, recorded, policy, newest: eventsQ.missing !== "failed" };
  const names = (p: string) => d.people?.[p] ?? (p === d.requester ? d.requesterName ?? undefined : undefined);
  // Who stopped this request, when a person did.
  const stoppedBy = run.parkCause === "stopped" && run.stoppedBy ? personName(names(run.stoppedBy) ?? run.stoppedBy) : null;
  // The two people the network draws, from the log: who sent the request, and who gave the final approval once it is given.
  const g2By = finalApproval(run)?.person;
  const people = { owner: personName(names(run.requester) ?? run.requester) ?? null, approver: (g2By && personName(names(g2By) ?? g2By)) || null };
  const undoneWhy = undone ? causeWords(t, undone.cause, undone.cause.code === "person" && undone.cause.person ? personName(names(undone.cause.person) ?? undone.cause.person) ?? null : null) : "";
  const clockNow = now || run.at;
  const mode = runMode(d.source);
  const age = Math.max(0, clockNow - run.at);
  const ended = runEnded(run.stage);
  // The tab keeps its place in the address (shareable, Back undoes it); Activity keeps its agent filter.
  const tabs = <Segmented look="tabs" label={t("run.tabs")} value={tab} onChange={(x) => router.replace(tabHref(x), { scroll: false })} options={RUN_TABS.map((x) => ({ value: x, label: t(`run.${x}`) }))} />;
  // Waiting for its turn: its Queued line says behind what (the log stays in English), nobody is at work on it.
  const queued = dotState(run) === "queued" ? run.log.at(-1)?.text : undefined;
  // Whether AI works on this request at all: nobody is at work on a recorded or sample one, or on one still queued.
  const working = mode === "live" && queued === undefined;
  const atWork = working && events && !gate && !ended ? turnOf(run) : null;
  // Push or Hold was pressed and is not done yet; the outcome of the last send, once there is one.
  const pushing = d.pushing ?? null, push = pushOutcome(run.log), sent = push && (push.key === "sent" || push.key === "reached") ? t(`push.${push.key}`, push.vars) : null;
  const source = project.data?.setup.sentTo, onward = d.liveCheck?.ok === false || pushing ? null : personNext(run, source, clockNow);
  const keysHref = project.data && `/aidlc/projects/${project.data.id}?tab=settings#deploy-keys`;
  const others = d.waitingFor?.you ? d.waitingFor.names : [];
  const also = others.length ? t("ui.run.alsoDecide", { names: new Intl.ListFormat(t.lang, { type: "conjunction" }).format(others) }) : null;

  // The code before and after (K-3): where the final approval is asked for, and from then on.
  const changed = events && !run.product && (gate === "g2" || g2By) ? changesOf(log) : [], compared = changed.some((c) => c.patch);
  const seeCodeLink = compared && (
    <button type="button" onClick={() => document.getElementById("code")?.scrollIntoView({ block: "start" })} className="rounded-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("code.see")}</button>
  );

  return (
    <div className="grid gap-section">
      <PageHeader title={run.title} crumb={`#${d.number}`} back={back}
        // Q5: the mode once, beside the title (PRD 12.4), and Copy link in the ⋯ menu (the number stays in the address).
        status={<span data-slot="run-mode" title={t(`bar.modeHelp.${mode}`)} className="inline-flex items-center gap-1.5 text-body-sm text-fg-2">
          <span aria-hidden="true" className={cn("size-1.5 rounded-full", mode === "live" ? "bg-healthy-mark" : "bg-fg-3")} />{t(`bar.mode.${mode}`)}</span>}
        more={[{ label: t("run.copyLink"), menuOnly: true, onSelect: () => {
          navigator.clipboard.writeText(`${location.origin}/aidlc/requests/${encodeURIComponent(id)}`)
            .then(() => toast.success(t("run.linkCopied")), () => toast.error(t("run.linkFailed")));
        } }, ...(d.viewer.moveFull ? [{ label: t("path.menu"), menuOnly: true, onSelect: () => setAsking("path") }] : []),
          // A closed request's way back is a button of its own, not one more line in the menu (Alvien, 29 Dec 2026).
          ...(d.viewer.reopen ? [{ label: t("reopen.menu"), onSelect: () => setAsking("reopen") }] : []),
          ...(d.viewer.stop ? [{ label: t("stop.menu"), menuOnly: true, onSelect: () => setAsking("stop") }] : []),
          ...(d.viewer.review ? [{ label: t("review.menu"), menuOnly: true, onSelect: () => setAsking("review") }] : [])]}
        description={(
          // Less text (PRD 0.57): the project, the state in a short word, the age; the full sentence and who it waits on
          // stay as each item's tooltip and screen reader text. The path moved into Flow, the run number is gone.
          <MetaRow>
            {project.data?.name && <MetaItem icon={FolderIcon} label={t("meta.project", { name: project.data.name })}>{project.data.name}</MetaItem>}
            {run.buildWith && <MetaItem icon={CodeIcon} label={t("build.meta", { kind: buildName(t, run.buildWith) })}>{buildName(t, run.buildWith)}</MetaItem>}
            {/* Design, 18 Dec 2026: an ended run's state carries its time ("Merged 5 h ago"), one item instead of the word
                and a bare age that read like a duration beside the KPI's "Took". */}
            <MetaItem icon={gate ? PersonIcon : AgentIcon} className="font-medium text-fg"
              label={drawing ? t("state.drawing") : pushing ? t(`pushing.${pushing.what}`, { source: source ?? "" }) : queued ?? words.line.text}>
              {pushing ? t(`pushing.${pushing.what}Short`) : ended ? t("meta.endedAgo", { state: stateWord(t, run), ago: agoText(t, age) }) : drawing ? t("state.drawing") : ready ? t("state.g1Design") : stateWord(t, run)}
            </MetaItem>
            {/* Who may decide now, by the Requests row's rule (design: the header's avatar instead of "Waiting on"). A viewer who
                can decide reads that first; the others who also can are only its tooltip (Alvien, 23 Dec 2026). */}
            {drawing ? null : d.waitingFor?.you ? (
              <span data-slot="waiting-you" title={also ?? undefined} className="inline-flex items-center gap-1.5 text-body-sm font-medium text-fg">
                <Icon icon={PersonIcon} size={16} aria-hidden="true" className="text-fg-3" />{t("ui.run.waitingYou")}{also && <span className="sr-only">{`. ${also}`}</span>}
              </span>
            ) : d.waitingFor && d.waitingFor.names.length > 0 && <AvatarStack names={d.waitingFor.names} seeds={d.waitingFor.names} size={24} max={3} />}
            {!ended && <MetaItem icon={TimeIcon} label={t("statusLine.last", { ago: agoText(t, age) })}>{ageWords(t, age)}</MetaItem>}
          </MetaRow>
        )} />
      {/* F-A5: a merge that did not reach the project's source, or is on its way there. Its Product Owner or an Admin may send it again. */}
      {(pushing || mayPushAgain(run.log)) && <SourcePushNotice space={space} runId={id} log={run.log} source={source ?? null} pushing={pushing} manage={d.viewer.roles.some((r) => r === "Owner" || r === "Admin")} />}
      {events && <RunKpis k={kpis(run, log, clockNow, recorded)} />}
      {/* Q5: kept data after a failed refresh says from when, with Refresh now (PRD 12.4, catalog of states). */}
      {q.error && <StaleNotice q={q} />}
      {working && onward && <PersonNextLine next={onward} source={source} sent={sent} plan={!!proposed?.requests.length} />}
      {atWork && <ChunkBoundary><NowCard key={atWork} space={space} id={id} actor={atWork} startedAt={stepStartedAt(log)} now={clockNow} onSeeWork={() => openWork(atWork)} onStop={d.viewer.stop ? () => setAsking("stop") : undefined} /></ChunkBoundary>}
      {/* While its design is drawn the plan can be read, sent back or rejected; only the approval waits for the pictures. */}
      {drawing && (
        <div id={planOpen ? undefined : "decision"} className="grid scroll-mt-24 justify-items-start gap-3 [&>:first-child]:w-full">
          <ChunkBoundary><DesignCard {...designCard} plan="waiting" /></ChunkBoundary>
          <Button variant="secondary" aria-expanded={planOpen} onClick={() => setPlanOpen((o) => !o)}>{t(planOpen ? "design.hidePlan" : "design.seePlan")}</Button>
        </div>
      )}
      {gate && (!drawing || planOpen) && (
        <div id="decision" className="scroll-mt-24">
          {/* One card per wait: a run parked again (or a new gate) starts with nothing chosen and no note from the earlier one. */}
          <DecisionCard key={`${gate}-${run.at}`} variant={VARIANT[gate]} next={next} role={blocked ? undefined : as} request={run.text}
            due={!recorded && project.data ? decisionDue(run, gate, project.data.slaHours) : null}
            summary={gate === "answer" ? run.question?.text : undefined} options={gate === "answer" ? run.question?.options : undefined}
            suggested={gate === "answer" && run.question?.suggested != null && run.question.options[run.question.suggested] && run.question.suggestedWhy
              ? { option: run.question.options[run.question.suggested]!, why: run.question.suggestedWhy } : undefined}
            clashes={gate === "g1" ? clashesOf(log) : undefined} alsoChanges={d.alsoChanges} outside={gate === "g1" ? (run.alsoAreas ?? []).map((a) => a.name) : undefined} named={run.namedAreas}
            plan={gate === "g1" ? shortPlan(run.planSummary, run.baselineVersion) ?? undefined : undefined}
            product={gate === "g1" && productPlan ? { view: productPlan, ready: planSeen } : undefined}
            design={plan === "none" ? undefined : { view: !drawing && <ChunkBoundary><DesignCard {...designCard} plan="part" notes={mayNote ? { all: designNotes.notes, set: designNotes.set, remove: designNotes.remove } : undefined} /></ChunkBoundary>, ready, notes: mayNote ? designNotes.notes : {}, screens: seenDesign?.screens ?? [], onRemove: designNotes.remove }}
            bound={gate === "g1" ? run.baselineVersion ?? undefined : gate === "g2" ? run.reviewSha ?? undefined : gate === "g3" ? releaseSha(run) : undefined}
            hold={held && <ChunkBoundary><ReleaseHold block={held} keysHref={project.data?.setup.state === "ready" ? keysHref ?? undefined : undefined} /></ChunkBoundary>}
            ready={gate === "g3" ? g3Ready(run) ?? undefined : undefined}
            release={gate === "g3" ? {
              title: run.title, users: shortPlan(run.planSummary, run.baselineVersion)?.build ?? run.text, before: d.production,
              approval: approval && { name: (approval.person && personName(names(approval.person) ?? approval.person)) ?? null, ago: agoText(t, Math.max(0, clockNow - approval.at)), reason: approval.reason },
            } : undefined}
            preview={gate === "g2" ? run.preview ?? undefined : undefined}
            cost={gate === "g2" ? { usd: spent } : undefined}
            change={gate === "g2" ? {
              // From the logged facts: the files with their line counts; a run without them says so, never a made-up count.
              text: g2?.files ? (
                <span className="grid gap-1">
                  <span className="flex flex-wrap items-center gap-2">{t(g2.files.length === 1 ? "g2.filesOne" : "g2.files", { n: g2.files.length })}{seeCodeLink}{seeWorkLink}</span>
                  <ul className="m-0 grid list-none gap-0.5 p-0">
                    {g2.files.slice(0, FILES_SHOWN).map((f) => (
                      <li key={f.path} className="flex items-baseline gap-2 text-body-sm"><span className="truncate font-mono text-fg">{f.path}</span><span className="tabular shrink-0 text-fg-3">+{f.added} −{f.removed}</span></li>
                    ))}
                    {g2.files.length > FILES_SHOWN && <li className="text-body-sm text-fg-3">{t("g2.moreFiles", { n: g2.files.length - FILES_SHOWN })}</li>}
                  </ul>
                </span>
              ) : <span className="flex flex-wrap items-center gap-2">{!compared && t("g2.changedNotYet")}{seeCodeLink}{seeWorkLink}</span>,
            } : undefined}
            checks={g2?.checks ? CHECKS.map(([k, label]) => ({ label: t(label), ok: typeof g2.checks![k] === "boolean" ? g2.checks![k]! : null })) : undefined}
            notes={g2?.notes} notChecked={g2?.notChecked} said={g2?.said} whatToTry={g2?.whatToTry}
            details={g2 && g2.criteria.length > 0 ? (
              <ul className="m-0 grid list-none gap-2 p-0">
                {g2.criteria.map((c, i) => (
                  <li key={i} className="grid gap-0.5 text-body-sm">
                    <span className="flex items-start gap-2 text-fg"><span aria-hidden="true" className={cn("mt-2 size-1.5 shrink-0 rounded-full", c.met ? "bg-healthy-mark" : "bg-down-mark")} />{c.criterion}<span className="sr-only">{c.met ? t("g2.met") : t("g2.notMet")}</span></span>
                    <Evidence goal={c} className="pl-3.5" />
                  </li>
                ))}
              </ul>
            ) : undefined}
            happened={gate !== "parked" ? undefined : stoppedBy ? t("parked.stoppedBy", { person: stoppedBy }) : words.failure?.card.what} goesOn={run.parkCause === "stopped"} cause={gate === "parked" ? words.failure?.card.cause : undefined} ways={gate === "parked" ? parkedWays(run) : undefined}
            impact={gate === "parked" ? stopImpact(run) : undefined}
            pendingMerge={gate === "parked" && run.applying?.kind === "merge"}
            planCheck={gate === "g1" ? planCheckFor(run) : null}
            recommendation={gate === "g1" || gate === "g2" || gate === "parked" ? recommend({ gate, run, checks: g2?.checks ?? null, files: g2?.files?.length, policy }) : null}
            readOnly={readOnly} blocked={blocked?.text ?? null} choiceBlocked={gate === "g3" ? { release: words.blocked.release?.text ?? null } : undefined}
            pending={actions.busy === "decide" ? sending : null} error={actions.problem?.text ?? null}
            untried={gate === "g2" && run.untried ? { by: run.untried, onTryAgain } : undefined}
            onDecide={({ choice, reason, untriedRead }) => void decide(choice, reason, untriedRead)} />
          {/* The one who decides is the one who fills them in (kontrak G3 section 6). */}
          {run.parkCause === "deployNotReady" && !blocked && !readOnly && keysHref && run.log.findLast((e) => e.readiness)?.readiness?.secrets.some((s) => !s.set) && <Link href={keysHref} className="mt-3 inline-block text-body-sm font-medium text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("deployKeys.open")}</Link>}
        </div>
      )}
      {/* On the final approval the card says it, with its tick. */}
      {run.untried && gate !== "g2" && <ChunkBoundary><UntriedNotice untried={run.untried} onTryAgain={onTryAgain} /></ChunkBoundary>}
      {run.fixes && <ChunkBoundary><FixedFindings fixes={run.fixes} open={d.checkOpen !== false} /></ChunkBoundary>}
      {compared && <div id="code" className="scroll-mt-24"><ChunkBoundary><CodeCompare changes={changed} fixes={run.fixes} /></ChunkBoundary></div>}
      {(run.stage === "live" || run.applying?.kind === "rollback") && (
        <ChunkBoundary><InProduction run={run} check={d.liveCheck} off={d.liveOff} onSwitch={d.liveSwitch ? switchLive : undefined} keysHref={keysHref} blocked={rollbackBlocked} busy={actions.busy === "decide"} problem={actions.problem?.text ?? null}
          replacedBy={d.viewer.blocked.rollback?.code === "notLatestRelease" ? d.viewer.blocked.rollback.run ?? null : null}
          released={releasedWith(log)}
          onRollback={async (reason) => {
            // A refused rollback keeps the dialog open with its reason typed (AGENTS §7).
            if (!(await actions.decide(id, { gate: "rollback", reason }))) throw new Error(t("rollback.notSent"));
            toast(t("rollback.asked"));
          }} /></ChunkBoundary>
      )}
      {undone && (
        <ChunkBoundary><RolledBack why={undoneWhy} sha={undone.sha} stopped={undone.stopped} fix={(
          <NewRequest fix={{ label: t("back.fix"), project: project.data?.id ?? null, text: () => t("back.fixText", {
            title: run.title, n: d.number, why: undoneWhy, url: `${location.origin}/aidlc/requests/${encodeURIComponent(id)}`,
          }) }} />
        )} /></ChunkBoundary>
      )}
      {run.stage === "merged" && noDeploy && (noDeploy.text.startsWith("An app for phones ") ? <p data-slot="no-deploy" className="m-0 text-body-sm text-fg-2">{t("run.deployPhone")}</p> : d.deployReady
        ? <p data-slot="no-deploy" className="m-0 text-body-sm text-fg-2">{t(noDeploy.text.startsWith("This request ") ? "run.deployOwn" : "run.deployReady")}</p>
        : <ChunkBoundary><NoDeploy project={project.data?.id ?? null} /></ChunkBoundary>)}
      {/* Decided (or sent back): the plan stays readable here, and an approved one leads to the list of requests on the project's page. */}
      {productPlan && gate !== "g1" && run.stage !== "planning" && (
        <Panel title={t("product.title")} size="roomy" actions={run.stage === "merged" && !!proposed?.requests.length && project.data && <Button asChild size="sm"><Link href={`/aidlc/projects/${project.data.id}`}>{t("product.toRequests")}</Link></Button>}>{productPlan}</Panel>
      )}
      {design && plan === "none" && !run.product && <ChunkBoundary><DesignCard {...designCard} /></ChunkBoundary>}
      {/* Flow / Activity / Files are the head of one card (run-rapi, PRD l.757); the title stays for screen readers. */}
      {tab === "files" && <Panel title={t("run.files")} tabs={tabs} size="roomy"><FilesTab space={space} id={id} run={run} ended={recorded || ended} light={light} name={names} /></Panel>}
      {tab === "flow" && (!placeKnown(run, recorded)
        // A recorded run whose log does not say where it ended: no drawing may claim a step.
        ? <Panel title={t("run.flow")} tabs={tabs} size="roomy"><EmptyState icon={NotFoundIcon} title={t("run.placeUnknown")} description={t("run.placeUnknown.why")} /></Panel>
        : <RunFlow frame={(tools, body) => <Panel title={t("run.flow")} tabs={tabs} actions={tools} size="roomy" legendAt="foot" legend={networkLegend(t, { mine, parked: run.stage === "parked" ? 1 : 0 })}>{body}</Panel>} title={run.title} runRef={`#${d.number}`} project={project.data?.name ?? ""} light={light} now={words.line.text}
          steps={steps(stood(run, recorded))} limits={limits(run, policy)} network={network} people={people} waiting={d.waitingFor} drawing={drawing} log={log} logState={logState} wholeFrom={eventsQ.wholeFrom} onRetryLog={eventsQ.refetch} cost={{ spentUsd: spent }}
          applying={run.applying && !isDeployEffect(run.applying) ? run.applying.kind : null} heading={false}
          builderLabel={builderFields(run).map((f) => t(`plan.field.${f}`)).join(" · ") || null} onSeeWork={seeWork} onOpenDecision={gate ? openDecision : undefined}
          stepper={events ? <div className="grid gap-3">
            {(eventsQ.cut || eventsQ.missing) && <ChunkBoundary><EventsNote steps cut={eventsQ.cut} missing={eventsQ.missing} onRetry={eventsQ.refetch} /></ChunkBoundary>}
            <FlowStepper documents={!!run.product} rows={flowRows(run, log, names, clockNow, recorded)} now={now} onSeeWork={openWork} />
          </div> : undefined} />)}
      {tab === "activity" && <section id="activity" className="scroll-mt-24">
        <ChunkBoundary><ActivityTab tabs={tabs} space={space} id={id} log={log} names={names} retryAt={retryAt} onOpenWork={openWork} /></ChunkBoundary>
      </section>}
      {asking && <RunDialogs open={asking} space={space} id={id} own={run.requester === user.id} review={d.viewer.review} onClose={() => setAsking(null)} />}
      {work && <WorkDialog space={space} id={id} run={run} policy={policy} recorded={recorded} working={working} actor={work} summary={search.get("view") === "summary"} onSummary={setSummary} onClose={closeWork}
        waitingFor={d.waitingFor?.names ?? []} requester={d.requesterName ?? personName(d.requester) ?? null} onFollow={followWork} returnFocus={() => workFrom.current?.isConnected ? workFrom.current : null} />}
    </div>
  );
}

function AidlcRunScreenGone() {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("run.notFound")} />
      <Panel>
        <EmptyState icon={NotFoundIcon} art={stateArt("missing")} title={t("run.notFound")} description={t("run.notFoundText")}
          action={<Button asChild variant="secondary"><Link href={HOME}>{t("run.toHome")}</Link></Button>} />
      </Panel>
    </div>
  );
}
