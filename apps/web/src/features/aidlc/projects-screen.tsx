"use client";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Count } from "./components/count";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import type { AidlcHomeDto } from "@starterkit/shared/contracts/aidlc";
import { AvatarStack, BlockedButton, ChunkBoundary, EmptyState, ErrorState, Panel, Segmented } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, ArrowRightIcon, FolderIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@starterkit/ui/ui/table";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { AgentCounts } from "./components/agent-counts";
import { gapWords, lastFinishedWords } from "./plain-words";
import { projectCounts, projectList, type ProjectFilter, yourRoles } from "./project-page";
import { AIDLC_PROJECTS_SHAPE } from "./shapes";
import { useAidlcHome } from "./use-aidlc";
import { useAidlcReadAgain } from "./use-aidlc-home";
import { StaleNotice } from "./components/stale-notice";
import { ClearFilters } from "./components/clear-filters";
import { stateArt } from "./components/state-art";
import { listError } from "./lists-model";

// Opens on a press, so it loads then, never with the page (the route sits at the first-load budget, design 23 Dec 2026).
const NewProjectDialog = dynamic(() => import("./new-project-dialog").then((m) => m.NewProjectDialog), { ssr: false });

type Row = AidlcHomeDto["projects"][number];
const FILTERS: readonly ProjectFilter[] = ["all", "working", "idle", "archived"];
const filterOf = (v: string | null): ProjectFilter => ((FILTERS as readonly string[]).includes(v ?? "") ? (v as ProjectFilter) : "all");

/**
 * Projects (PRD 0.37, mockup halaman-project): one row per project the caller belongs to, with their roles, what the AI
 * is doing now, the last finished request, the members and Open. Projects with nothing running go last and quieter; a
 * project below the minimum team is labelled. Home's read (at most 200 projects), so the filter and search run here and
 * live in the URL (`show`, `q`); a line under the table says how many more there are. Five states like Home.
 */
export function AidlcProjectsScreen() {
  const t = useT();
  const q = useAidlcHome();
  useAidlcReadAgain(30);
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const [creating, setCreating] = useState(false);
  const may = q.data?.canCreateProject ?? false;
  // F-A5: shown to everyone once Home is read; disabled with who to ask for anyone who may not create (PRD 0.74).
  const header = <PageHeader title={t("projects.title")} description={t("ui.list.projects.lead")} actions={q.data && (may
    ? <Button variant="create-solid" data-help="new-project" onClick={() => setCreating(true)}><Icon icon={AddIcon} />{t("projects.new")}</Button>
    : <BlockedButton variant="create-solid" reason={t("projects.newBlocked")}><Icon icon={AddIcon} />{t("projects.new")}</BlockedButton>)} />;
  const dialog = creating && <ChunkBoundary><NewProjectDialog root={q.data?.projectsRoot ?? null} githubPush={q.data?.githubPush ?? false} onClose={() => setCreating(false)} /></ChunkBoundary>;
  if (q.error && !q.data) {
    return (
      <div className="grid gap-6">
        {header}
        <Panel size="roomy"><ErrorState {...listError(t, q.error, t("projects.loadFailed"), () => void q.refetch())} /></Panel>
      </div>
    );
  }
  const h = q.data;
  if (!h || skeleton) return <LoadingShape sections={AIDLC_PROJECTS_SHAPE} shown={skeleton} />;
  return (
    // U5 (PRD l.759): the page head with its line, 24 px between stacked cards; U14: no project yet says when one appears.
    <div className="grid gap-6">
      {header}
      {q.error && <StaleNotice q={q} />}
      {dialog}
      {h.projects.length ? <ProjectTable t={t} projects={h.projects} leftOut={h.projectsLeftOut} /> : (
        <Panel size="roomy">
          <EmptyState icon={FolderIcon} art={stateArt("projects")} title={t("ui.list.projects.empty")} description={t(may ? "ui.list.projects.emptyCreate" : "ui.list.projects.emptyText")}
            action={<Button asChild variant="secondary" size="sm"><Link href="/aidlc/help">{t("ui.list.howItWorks")}<Icon icon={ArrowRightIcon} /></Link></Button>} />
        </Panel>
      )}
    </div>
  );
}

function ProjectTable({ t, projects, leftOut }: { t: T; projects: readonly Row[]; leftOut: number }) {
  const router = useRouter();
  const pathname = usePathname();
  const search = useSearchParams();
  const filter = filterOf(search.get("show"));
  const text = search.get("q") ?? "";
  const counts = projectCounts(projects);
  const rows = projectList(projects, filter, text);
  const set = (next: { show?: ProjectFilter; q?: string }) => {
    const sp = new URLSearchParams(search.toString());
    for (const [k, v] of Object.entries(next)) {
      if (v && v !== "all") sp.set(k, v);
      else sp.delete(k);
    }
    const qs = sp.toString();
    router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
  };
  return (
    <Panel flush size="roomy" title={t(`projects.filter.${filter}`)} count={<Count value={rows.length} />}
      toolbar={(
        <span className="flex flex-wrap items-center gap-2">
          <Input type="search" aria-label={t("projects.search")} placeholder={t("projects.search")} defaultValue={text} className="w-56"
            onChange={(e) => set({ q: e.currentTarget.value })} />
          <Segmented label={t("projects.show")} value={filter} onChange={(show) => set({ show })}
            options={FILTERS.filter((v) => v !== "archived" || counts.archived > 0 || filter === v).map((v) => ({ value: v, label: t(`projects.filter.${v}`), count: counts[v] }))} />
        </span>
      )}>
      {rows.length ? (
        <div className="scroll-quiet overflow-x-auto">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t("projects.col.project")}</TableHead>
                <TableHead className="w-40">{t("projects.col.roles")}</TableHead>
                <TableHead className="w-48">{t("projects.col.now")}</TableHead>
                <TableHead className="w-72">{t("projects.col.last")}</TableHead>
                <TableHead className="w-40">{t("projects.col.members")}</TableHead>
                <TableHead className="w-28 text-right"><span className="sr-only">{t("projects.col.open")}</span></TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {rows.map((p) => <ProjectRow key={p.id} t={t} p={p} />)}
            </TableBody>
          </Table>
        </div>
      ) : (
        <EmptyState icon={FolderIcon} art={stateArt("search")} title={t("ui.list.projects.noMatch")} description={t("ui.list.noMatchText")} action={<ClearFilters onClear={() => set({ q: "", show: "all" })} />} />
      )}
      {leftOut > 0 && <p className="m-0 border-t border-line px-card py-3 text-body-sm text-fg-2">{t(leftOut === 1 ? "projects.leftOutOne" : "projects.leftOut", { n: leftOut, max: projects.length })}</p>}
    </Panel>
  );
}

function ProjectRow({ t, p }: { t: T; p: Row }) {
  const href = `/aidlc/projects/${encodeURIComponent(p.id)}`;
  // A project with nothing running is quieter: grey ink, never below the body text's contrast.
  const ink = p.idle ? "text-fg-3" : "text-fg";
  return (
    <TableRow>
      <TableCell className="min-w-52">
        <span className="grid justify-items-start gap-1">
          <Link href={href} className={`font-medium ${ink} underline-offset-2 hover:underline`}>{p.name}</Link>
          {/* No badges (Alvien): a small dot and the words. */}
          {p.notLive && <span className="inline-flex items-center gap-1.5 text-caption text-degraded-ink"><span aria-hidden="true" className="size-1.5 shrink-0 rounded-full bg-degraded-mark" />{gapWords(t, p.notLive)}</span>}
        </span>
      </TableCell>
      <TableCell className={`text-body-sm ${ink}`}>{yourRoles(t, p.roles)}</TableCell>
      <TableCell className="text-body-sm text-fg-2">{p.setup !== "ready" ? t(`projects.setup.${p.setup}`) : <AgentCounts running={p.running} waiting={p.waiting} />}</TableCell>
      <TableCell className="min-w-48 text-body-sm text-fg-2">{lastFinishedWords(t, p.lastFinished)}</TableCell>
      <TableCell>
        {p.members.total ? (
          <span className="flex items-center gap-2">
            <AvatarStack names={p.members.names} seeds={p.members.names} size={24} max={5} />
            {p.members.total > p.members.names.length && <span className="text-caption text-fg-3 tabular-nums">+{p.members.total - p.members.names.length}</span>}
          </span>
        ) : <span className="text-body-sm text-fg-3">{t("preq.none")}</span>}
      </TableCell>
      <TableCell className="text-right">
        <Button asChild variant="link" size="sm"><Link href={href} aria-label={t("projects.openLabel", { name: p.name })}>{t("projects.open")}<Icon icon={ArrowRightIcon} /></Link></Button>
      </TableCell>
    </TableRow>
  );
}
