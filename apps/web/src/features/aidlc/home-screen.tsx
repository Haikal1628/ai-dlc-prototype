"use client";
import { EmptyState, Notice, Panel } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { FolderIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { NeedsActionCard, ProjectCard } from "./components/cards";
import { HomeTiles } from "./components/home-tiles";
import { enterIn } from "./components/count";
import { emptyNeedsAction } from "./help";
import { useT } from "./i18n/lang";
import { AIDLC_HOME_SHAPE } from "./shapes";
import { usePrefs } from "@/lib/client/prefs-context";
import { decisionHref, picked } from "./top-bar-model";
import { withFrom } from "@/lib/shared/back-list";
import { useAidlcHome } from "./use-aidlc";

/** The run page of a decision, opened at its Decision card (PRD 12.4: one press opens the card). */
export { decisionHref };

/**
 * Home (PRD 12.4, FR-UI-24): what needs the viewer first, then the tiles and their projects, across every space where they
 * hold aidlc.view. Five states: the loading shape (after 150 ms), a failure with a retry, the last data under a stale
 * notice, an empty Needs your action that says what would appear there for each role the viewer holds, and the data.
 */
export function AidlcHomeScreen() {
  const t = useT();
  // The top bar's project picker narrows Home (PRD 12.4 Bar atas, item 1); a project the viewer lost is All projects.
  const all = useAidlcHome();
  const project = picked(all.data?.projects ?? [], usePrefs().prefs.project);
  const one = useAidlcHome(project ?? undefined);
  const q = project ? one : all;
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const header = <PageHeader title={t("home.title")}/>;
  if (q.error && !q.data) {
    return (
      <div className="grid gap-section">
        {header}
        <Panel>
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="m-0 text-body text-fg">{t("home.loadFailed")}</p>
            <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
          </div>
        </Panel>
      </div>
    );
  }
  const h = q.data;
  if (!h || skeleton) return <LoadingShape sections={AIDLC_HOME_SHAPE} shown={skeleton} />;
  const budget = h.tiles.budget;
  const working = Object.values(h.tiles.runningByStage).reduce((n, x) => n + x, 0);
  const roles = [...new Set(h.projects.flatMap((p) => p.roles))] as ProjectRole[];
  return (
    <div className="grid gap-section">
      {header}
      {q.error && <Notice tone="warn" live>{t("data.stale")}</Notice>}
      <HomeTiles waitingForYou={h.needsAction.total} working={working} spentTodayUsd={budget.shown ? budget.spentTodayUsd : null}
        spentNote={q.words?.budget.text} overDayCap={budget.shown && budget.over} />
      <Panel title={t("home.needs")}>
        {h.needsAction.items.length
          ? (
            <div className={`grid gap-3 xl:grid-cols-2 ${enterIn(h.needsAction.items.length)}`}>
              {h.needsAction.items.map((c) => (
                <NeedsActionCard key={`${c.runId}-${c.gate}`} href={withFrom(decisionHref(c.runId), "home")} number={c.number} title={c.title} project={c.projectName}
                  gate={c.gate === "answer" ? "question" : c.gate} waitedMs={c.waitingMs} />
              ))}
            </div>
          )
          : (
            <ul data-slot="needs-empty" className="m-0 grid list-none gap-1 p-0 text-body-sm text-fg-2">
              {emptyNeedsAction(t, roles).map((line) => <li key={line}>{line}</li>)}
            </ul>
          )}
      </Panel>
      <Panel title={t("home.projects")}>
        {h.projects.length
          ? (
            <div className={`grid gap-3 xl:grid-cols-3 ${enterIn(h.projects.length)}`}>
              {h.projects.map((p) => <ProjectCard key={p.id} href={`/aidlc/projects/${encodeURIComponent(p.id)}`} name={p.name} waiting={p.waiting} working={p.running} killed={p.killed} overDayCap={p.overDayCap} />)}
            </div>
          )
          : <EmptyState icon={FolderIcon} title={t("home.projects")} description={t("home.projectsEmpty")} />}
      </Panel>
    </div>
  );
}
