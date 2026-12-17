"use client";
import { EmptyState, Notice, Panel } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { FolderIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { ProjectCard } from "./components/cards";
import { useT } from "./i18n/lang";
import { AIDLC_PROJECTS_SHAPE } from "./shapes";
import { useAidlcHome } from "./use-aidlc";

/**
 * The caller's AI-DLC projects (PRD 12.4 Project, the sidebar's Projects): every project in a space where they hold
 * aidlc.view, from Home's read (the same data, the same cards). Five states like Home.
 */
export function AidlcProjectsScreen() {
  const t = useT();
  const q = useAidlcHome();
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const header = <PageHeader title={t("projects.title")} description={t("projects.description")} />;
  if (q.error && !q.data) {
    return (
      <div className="grid gap-section">
        {header}
        <Panel>
          <div className="grid justify-items-start gap-3">
            <p role="alert" className="m-0 text-body text-fg">{t("projects.loadFailed")}</p>
            <Button variant="secondary" onClick={() => void q.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
          </div>
        </Panel>
      </div>
    );
  }
  const h = q.data;
  if (!h || skeleton) return <LoadingShape sections={AIDLC_PROJECTS_SHAPE} shown={skeleton} />;
  return (
    <div className="grid gap-section">
      {header}
      {q.error && <Notice tone="warn" live>{t("data.stale")}</Notice>}
      <Panel title={t("home.projects")}>
        {h.projects.length
          ? (
            <div className="grid gap-3 xl:grid-cols-3">
              {h.projects.map((p) => <ProjectCard key={p.id} href={`/aidlc/projects/${encodeURIComponent(p.id)}`} name={p.name} waiting={p.waiting} working={p.running} killed={p.killed} overDayCap={p.overDayCap} />)}
            </div>
          )
          : <EmptyState icon={FolderIcon} title={t("home.projects")} description={t("home.projectsEmpty")} />}
      </Panel>
    </div>
  );
}
