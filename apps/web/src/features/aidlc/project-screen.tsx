"use client";
import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import { useCallback, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AvatarStack, ChunkBoundary, EmptyState, Notice, Panel, RouteTabs, StatusChip } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { NotFoundIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LoadingShape } from "@/components/route-skeleton";
import { type HeaderAction, PageHeader } from "@/components/shell/page-header";
import { api, errorText, isNotFound } from "@/lib/client/api";
import { statusTone } from "@/lib/shared/categories";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { DataSourceLabel } from "./components/status";
import { useT } from "./i18n/lang";
import { NewRequest } from "./top-bar";
import { useBack } from "./use-back";
import { AgentCounts } from "./components/agent-counts";
import { deleteBlock, managesMembers, projectTab, projectView, type ProjectTab } from "./project-page";
import { ProjectRuns } from "./project-runs";
import { AIDLC_PROJECT_SHAPE } from "./shapes";
import { LazyShape } from "./components/lazy-shape";

// Runs is the default tab and loads with the page; the others arrive when opened (bundle budget, lazy-parts.test.ts).
const ProjectMembers = dynamic(() => import("./project-members").then((m) => m.ProjectMembers), { ssr: false, loading: () => <LazyShape h={420} /> });
const ProjectParts = dynamic(() => import("./project-parts").then((m) => m.ProjectParts), { ssr: false, loading: () => <LazyShape h={420} /> });
const ProjectSettings = dynamic(() => import("./project-settings-tab").then((m) => m.ProjectSettings), { ssr: false, loading: () => <LazyShape h={420} /> });
const ProjectCode = dynamic(() => import("./project-care").then((m) => m.ProjectCode), { ssr: false, loading: () => <LazyShape h={220} /> });
const DeployKeys = dynamic(() => import("./project-deploy-keys").then((m) => m.DeployKeys), { ssr: false, loading: () => <LazyShape h={220} /> });
/** Only a project that plans its product first shows it (PRD 19.2). */
const ProjectProduct = dynamic(() => import("./project-product").then((m) => m.ProjectProduct), { ssr: false });
const LiveAppLine = dynamic(() => import("./components/live-app-line").then((m) => m.LiveAppLine), { ssr: false });
const ReleaseAgainLine = dynamic(() => import("./components/release-again").then((m) => m.ReleaseAgainLine), { ssr: false });
const PortClashNotice = dynamic(() => import("./components/port-clash-notice").then((m) => m.PortClashNotice), { ssr: false });
const ProjectCareDialog = dynamic(() => import("./project-care").then((m) => m.ProjectCareDialog), { ssr: false });
import type { CareAction } from "./project-care";
import { useAidlcHome, useAidlcMemberFaces, useAidlcProject, useAidlcProjectPlace, useLiveSwitch } from "./use-aidlc";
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
export function AidlcProjectScreen({ id, can, roles, admin = false }: { id: string; can: readonly string[]; roles: readonly string[]; admin?: boolean }) {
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
  return <ProjectDetail id={id} space={place.data.spaceId} can={can} roles={roles} admin={admin} />;
}

function ProjectDetail({ id, space, can, roles, admin }: { id: string; space: string; can: readonly string[]; roles: readonly string[]; admin: boolean }) {
  const t = useT();
  const back = useBack();
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const q = useAidlcProject(space);
  const faces = useAidlcMemberFaces(space);
  // What the project's AI is doing now (PRD 0.37 header): Home's counts for this project, the same read the top bar uses.
  const home = useAidlcHome(id).data;
  const now = home?.projects.find((x) => x.id === id);
  const qc = useQueryClient();
  const [care, setCare] = useState<CareAction | null>(null);
  const [restoring, setRestoring] = useState(false);
  const [starting, setStarting] = useState(false);
  const switchLive = useLiveSwitch(space);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const manage = can.includes("aidlc.manage");
  // An archived project is read only (PRD 1.31): its Settings go, its members and parts show without their actions.
  const archived = q.data?.archived ?? false;
  const tab = projectTab(search.get("tab"), manage && !archived);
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
  async function restore() {
    setRestoring(true);
    try {
      await api(`/api/spaces/${encodeURIComponent(space)}/aidlc/project/archive`, { method: "POST", body: JSON.stringify({ archived: false }) });
      toast.success(t("projectManage.restored", { name: p!.name }));
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setRestoring(false);
    }
  }
  async function turnOn() {
    setStarting(true);
    try { await switchLive(true); }
    catch (e) { toast.error(errorText(e)); }
    finally { setStarting(false); }
  }
  const app = p.liveApp, noDelete = deleteBlock(admin, app);
  // PRD 1.31: whoever manages the project archives and restores it; deleting is the Admin's. A setup under way or failed has its own notice.
  const more: HeaderAction[] = !manage || p.setup.state !== "ready" ? [] : [
    ...(app?.off ? [{ label: t("liveSwitch.on"), menuOnly: true, busy: starting, reason: archived ? t("liveSwitch.archived") : null, onSelect: () => void turnOn() }]
      : app?.ours ? [{ label: t("liveSwitch.off"), destructive: true as const, onSelect: () => setCare("liveOff") }] : []),
    archived ? { label: t("projectManage.restore"), menuOnly: true, busy: restoring, onSelect: () => void restore() }
      : { label: t("projectManage.archive"), destructive: true, onSelect: () => setCare("archive") },
    { label: t("projectManage.delete"), destructive: true, reason: noDelete && t(noDelete), onSelect: () => setCare("delete") },
  ];
  const tabs: ProjectTab[] = manage && !archived ? ["runs", "members", "parts", "settings"] : ["runs", "members", "parts"];

  return (
    // U5 (PRD l.759): 24 px between stacked cards.
    <div className="grid gap-6">
      <PageHeader title={p.name} back={back} more={more.length ? more : undefined}
        status={<span className="flex flex-wrap items-center gap-2">
          {archived ? <span className="inline-flex items-center gap-1.5 text-body-sm text-fg-2"><span aria-hidden="true" className="size-2 rounded-full bg-fg-4" />{t("projects.filter.archived")}</span> : <DataSourceLabel source={p.live ? "live" : "sample"} />}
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
          {!archived && <NewRequest />}
        </>} />
      <SetupNotice space={space} name={p.name} setup={p.setup} manage={manage} onChanged={refetchProject} />
      {p.portClash && !archived && <ChunkBoundary><PortClashNotice space={space} clash={p.portClash} manage={manage} /></ChunkBoundary>}
      {archived && <Notice>{t("projectManage.archivedNotice")}</Notice>}
      {app && <ChunkBoundary><LiveAppLine app={app} always={archived} /></ChunkBoundary>}
      {p.releasable && <ChunkBoundary><ReleaseAgainLine space={space} version={p.releasable} archived={archived} /></ChunkBoundary>}
      {care && <ChunkBoundary><ProjectCareDialog space={space} project={p} action={care} onClose={() => setCare(null)} /></ChunkBoundary>}
      {p.notLive && !archived && (
        <NoOwnerNotice href={managesMembers(can) ? `${pathname}?tab=members` : null} />
      )}
      {tabs.length > 1 && (
        <RouteTabs aria-label={t("projectPage.tabs")}>
          {tabs.map((x) => <Link key={x} href={tabHref(x)} aria-current={x === tab ? "page" : undefined}>{t(`tab.${x}`)}</Link>)}
        </RouteTabs>
      )}
      {tab === "runs" && !archived && p.setup.state === "ready" && <ChunkBoundary><ProjectProduct space={space} projectId={id} settingsHref={manage ? tabHref("settings") : null} /></ChunkBoundary>}
      {tab === "runs" && <ProjectRuns space={space} projectId={id} view={view} onView={setView} />}
      {tab !== "runs" && <ChunkBoundary>
        {tab === "members" && <ProjectMembers space={space} name={p.name} can={archived ? [] : can} myRoles={roles} />}
        {tab === "parts" && <ProjectParts space={space} name={p.name} edit={!archived && can.includes("aidlc.parts") && p.setup.state === "ready"} onAgreed={() => router.push(`${pathname}?tab=members`)} />}
        {/* Before the rules: their Save bar stays at the foot of the window and saves the rules only. */}
        {tab === "settings" && p.setup.state === "ready" && <ProjectCode space={space} project={p} githubPush={home?.githubPush ?? false} />}
        {tab === "settings" && p.setup.state === "ready" && <DeployKeys space={space} project={p} />}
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
