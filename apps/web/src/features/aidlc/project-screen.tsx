"use client";
import dynamic from "next/dynamic";
import { useCallback } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AvatarStack, ChunkBoundary, EmptyState, Panel, RouteTabs, StatusChip } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { NotFoundIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { isNotFound } from "@/lib/client/api";
import { statusTone } from "@/lib/shared/categories";
import { DataSourceLabel } from "./components/status";
import { useT } from "./i18n/lang";
import { NewRequest } from "./top-bar";
import { useBack } from "./use-back";
import { AgentCounts } from "./components/agent-counts";
import { projectTab, projectView, type ProjectTab } from "./project-page";
import { ProjectRuns } from "./project-runs";
import { AIDLC_PROJECT_SHAPE } from "./shapes";
import { LazyShape } from "./components/lazy-shape";

// Runs is the default tab and loads with the page; the others arrive when opened (bundle budget, lazy-parts.test.ts).
const ProjectMembers = dynamic(() => import("./project-members").then((m) => m.ProjectMembers), { ssr: false, loading: () => <LazyShape h={420} /> });
const ProjectParts = dynamic(() => import("./project-parts").then((m) => m.ProjectParts), { ssr: false, loading: () => <LazyShape h={420} /> });
const ProjectSettings = dynamic(() => import("./project-settings-tab").then((m) => m.ProjectSettings), { ssr: false, loading: () => <LazyShape h={420} /> });
import { useAidlcHome, useAidlcMemberFaces, useAidlcProject, useAidlcProjectPlace } from "./use-aidlc";
import { SetupNotice } from "./setup-notice";
import { stateArt } from "./components/state-art";
import { NoOwnerNotice } from "./components/no-owner-notice";

const PROJECTS = "/aidlc/projects";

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
 * A project (PRD 12.4 Project): its address carries only the project's id, so where it lives is read first; a project
 * the viewer can't see is the same "doesn't exist" as an unknown one, with the way back to Projects. `can` is the
 * viewer's capabilities in the project's space (the page asks the API): Settings shows only with aidlc.manage.
 */
export function AidlcProjectScreen({ id, can, roles }: { id: string; can: readonly string[]; roles: readonly string[] }) {
  const t = useT();
  const place = useAidlcProjectPlace(id);
  const skeleton = useDelayedFlag(!place.data && !place.error);
  if (isNotFound(place.error)) {
    return (
      <div className="grid gap-section">
        <PageHeader title={t("projectPage.notFound")} />
        <Panel>
          <EmptyState icon={NotFoundIcon} art={stateArt("missing")} title={t("projectPage.notFound")} description={t("projectPage.notFoundText")}
            action={<Button asChild variant="secondary"><Link href={PROJECTS}>{t("projectPage.toProjects")}</Link></Button>} />
        </Panel>
      </div>
    );
  }
  if (place.error) return <Failed title={t("projects.title")} text={t("projectPage.loadFailed")} onRetry={() => void place.refetch()} />;
  if (!place.data || skeleton) return <LoadingShape sections={AIDLC_PROJECT_SHAPE} shown={skeleton} />;
  return <ProjectDetail id={id} space={place.data.spaceId} can={can} roles={roles} />;
}

function ProjectDetail({ id, space, can, roles }: { id: string; space: string; can: readonly string[]; roles: readonly string[] }) {
  const t = useT();
  const back = useBack();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const q = useAidlcProject(space);
  const faces = useAidlcMemberFaces(space);
  // What the project's AI is doing now (PRD 0.37 header): Home's counts for this project, the same read the top bar uses.
  const now = useAidlcHome(id).data?.projects.find((x) => x.id === id);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const manage = can.includes("aidlc.manage");
  const tab = projectTab(search.get("tab"), manage);
  const view = projectView(search.get("view"));
  const refetch = q.refetch;
  const refetchProject = useCallback(() => refetch(), [refetch]);

  if (isNotFound(q.error)) return <AidlcProjectGone />;
  if (q.error && !q.data) return <Failed title={t("projects.title")} text={t("projectPage.loadFailed")} onRetry={() => void q.refetch()} />;
  const p = q.data;
  if (!p || skeleton) return <LoadingShape sections={AIDLC_PROJECT_SHAPE} shown={skeleton} />;

  // A tab starts clean: each tab's list keeps its own search, sort and page in the URL.
  const tabHref = (to: ProjectTab) => (to === "runs" ? pathname : `${pathname}?tab=${to}`);
  const setView = (v: "table" | "board") => router.replace(v === "board" ? `${pathname}?view=board` : pathname, { scroll: false });
  const people = faces.data?.items ?? [];
  const tabs: ProjectTab[] = manage ? ["runs", "members", "parts", "settings"] : ["runs", "members", "parts"];

  return (
    // U5 (PRD l.759): 24 px between stacked cards.
    <div className="grid gap-6">
      <PageHeader title={p.name} back={back}
        status={<span className="flex flex-wrap items-center gap-2">
          <DataSourceLabel source="live" />
          {p.killed && <StatusChip health={statusTone("off")} label={t("kill.title")} />}
        </span>}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="font-mono text-body-sm">{p.repoPath}</span>
          {now && <AgentCounts running={now.running} waiting={now.waiting} />}
          <span title={t("projectPage.policyHelp")}>{t("projectPage.policy", { version: p.defaults.policyVersion })}</span>
        </span>}
        actions={<>
          {people.length > 0 && (
            <span className="flex items-center gap-2">
              <AvatarStack names={people.map((m) => m.name)} seeds={people.map((m) => m.userId)} size={28} max={4} />
              <span className="text-body-sm text-fg-2">{faces.data!.total === 1 ? t("projectPage.membersOne") : t("projectPage.members", { n: faces.data!.total })}</span>
            </span>
          )}
          {/* Sidebar v4 (design, 18 Dec): New request on the project page too, with this project picked. */}
          <NewRequest />
        </>} />
      <SetupNotice space={space} name={p.name} setup={p.setup} manage={manage} onChanged={refetchProject} />
      {p.notLive && (
        <NoOwnerNotice href={can.includes("member.manage") ? `${pathname}?tab=members` : null} />
      )}
      {tabs.length > 1 && (
        <RouteTabs aria-label={t("projectPage.tabs")}>
          {tabs.map((x) => <Link key={x} href={tabHref(x)} aria-current={x === tab ? "page" : undefined}>{t(`tab.${x}`)}</Link>)}
        </RouteTabs>
      )}
      {tab === "runs" && <ProjectRuns space={space} projectId={id} view={view} onView={setView} />}
      {tab !== "runs" && <ChunkBoundary>
        {tab === "members" && <ProjectMembers space={space} name={p.name} can={can} myRoles={roles} />}
        {tab === "parts" && <ProjectParts space={space} name={p.name} edit={can.includes("aidlc.parts") && p.setup.state === "ready"} onAgreed={() => router.push(`${pathname}?tab=members`)} />}
        {tab === "settings" && <ProjectSettings space={space} project={p} />}
      </ChunkBoundary>}
    </div>
  );
}

function AidlcProjectGone() {
  const t = useT();
  return (
    <div className="grid gap-section">
      <PageHeader title={t("projectPage.notFound")} />
      <Panel>
        <EmptyState icon={NotFoundIcon} art={stateArt("missing")} title={t("projectPage.notFound")} description={t("projectPage.notFoundText")}
          action={<Button asChild variant="secondary"><Link href={PROJECTS}>{t("projectPage.toProjects")}</Link></Button>} />
      </Panel>
    </div>
  );
}
