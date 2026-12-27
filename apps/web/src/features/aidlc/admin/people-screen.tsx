"use client";

import { useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useRef, useState } from "react";
import type { AdminPeoplePage, AdminPersonDto } from "@starterkit/shared/contracts/aidlc-admin";
import type { UserRowDto } from "@starterkit/shared/contracts/users";
import { ActionMenu, Avatar, type Column, ColumnsMenu, DataTable, FilterChecks, FilterLayout, FilterSurface, Panel, Toolbar, Truncate } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, UsersIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { PageHeader } from "@/components/shell/page-header";
import { api, errorText } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { useTableQuery } from "@/lib/client/use-table-query";
import type { AdminPeopleFilters, UserFilters } from "@/lib/shared/queries";
import { ClearFilters } from "../components/clear-filters";
import { panelCount } from "../components/count";
import { listError } from "../list-error";
import { StaleNotice } from "../components/stale-notice";
import { dialogWords } from "../dialog-words";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { CreatorCell } from "./creator-cell";
import { fromUserRow, narrowed, peopleTable, type PersonRow, PROJECTS_SHOWN, projectLines } from "./people-model";
import { PeopleTabs } from "./people-tabs";

/** The parts of a table query the people panel reads, whichever list it is. */
type ListParts = Pick<ReturnType<typeof useTableQuery<unknown, Record<string, string>>>,
  "total" | "totalCapped" | "loading" | "loadError" | "staleError" | "query" | "paging" | "sort" | "onSortChange" | "hidden" | "setHidden">;

/**
 * The projects a person is in, one per line with their role; three, then "N more" that shows the rest in place and moves
 * focus to the first project it showed (the button goes, so focus never falls to the page).
 */
function ProjectsCell({ t, p, open, onMore }: { t: T; p: PersonRow; open: boolean; onMore: () => void }) {
  const focusNext = useRef(false);
  if (!p.projects?.length) return <span className="text-body-sm italic text-fg-3">{t("admin.people.noProject")}</span>;
  const { shown, more } = projectLines(p.projects, open);
  return (
    <span className="grid justify-items-start gap-0.5">
      {shown.map((x, i) => (
        <span key={x.id} className="text-body-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-primary"
          {...(i === PROJECTS_SHOWN ? { tabIndex: -1, ref: (el: HTMLSpanElement | null) => { if (el && focusNext.current) { focusNext.current = false; el.focus(); } } } : {})}>
          {x.name} <span className="text-fg-3">· {t(x.role === "owner" ? "projectRole.Owner" : "projectRole.Member")}</span>
        </span>
      ))}
      {more > 0 && (
        <button type="button" onClick={() => { focusNext.current = true; onMore(); }} aria-label={t("admin.people.moreLabel", { n: String(more), name: p.name })}
          className="cursor-pointer text-body-sm font-medium text-fg hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-solid focus-visible:outline-primary">
          {t("admin.people.more", { n: String(more) })}
        </button>
      )}
    </span>
  );
}

/**
 * Person, Admin, Projects and role (an app Admin's list only), Status as coloured words, Last sign-in, and last Can create
 * projects (an app Admin's list only, mockup new-project frame 3).
 */
export function peopleColumns(t: T, withProjects: boolean, isOpen: (id: string) => boolean, open: (id: string) => void, def: { key: string; path: string }): Column<PersonRow>[] {
  return [
    { key: "name", header: t("admin.people.col.person"), sortable: true, mobile: "title", cell: (p) => (
      <span className="flex min-w-0 items-center gap-2.5">
        <Avatar name={p.name} seed={p.id} />
        <span className="grid min-w-0">
          <Truncate title={p.name}><span className="text-body text-fg">{p.name}</span></Truncate>
          <span className="truncate text-caption text-fg-3">{p.email}</span>
        </span>
      </span>
    ) },
    { key: "admin", header: t("admin.people.col.admin"), mobile: "meta", className: "w-32", cell: (p) => (p.adminRole
      ? <span className="text-body-sm text-fg">{p.adminRole === "Superadmin" ? t("admin.people.superadmin") : t("projectRole.Admin")}</span>
      : <span className="text-body-sm text-fg-3"><span aria-hidden="true">-</span><span className="sr-only">{t("admin.people.notAdmin")}</span></span>) },
    ...(withProjects ? [{ key: "projects", header: t("admin.people.col.projects"), mobile: "meta", className: "w-72",
      cell: (p: PersonRow) => <ProjectsCell t={t} p={p} open={isOpen(p.id)} onMore={() => open(p.id)} /> } satisfies Column<PersonRow>] : []),
    { key: "status", header: t("members.col.status"), mobile: "meta", className: "w-32", cell: (p) => (
      <span className={`inline-flex items-center gap-1.5 whitespace-nowrap text-body-sm font-medium ${p.isActive ? "text-healthy-ink" : "text-fg-3"}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${p.isActive ? "bg-healthy-mark" : "bg-stopped-mark"}`} />
        {p.isActive ? t("members.active") : t("admin.people.off")}
      </span>
    ) },
    { key: "lastLoginAt", header: t("admin.people.col.lastSignIn"), sortable: true, mobile: "meta", className: "w-40", cell: (p) => (
      <span className="whitespace-nowrap text-body-sm text-fg-2">{p.lastLoginAt ? t.dateTime(Date.parse(p.lastLoginAt)) : t("admin.people.never")}</span>
    ) },
    ...(withProjects ? [{ key: "creator", header: t("admin.creator.title"), mobile: "meta", className: "w-40", cell: (p: PersonRow) => <CreatorCell p={p} def={def} /> } satisfies Column<PersonRow>] : []),
  ];
}

/**
 * Turning an account off (confirmed, with Undo) or on (at once), through the users API, which refuses self, rank and
 * the last Superadmin with its own words. The list reloads after either.
 */
function useAccountStatus(def: { key: string; path: string }) {
  const t = useT();
  const qc = useQueryClient();
  const [changing, setChanging] = useState<string | null>(null);
  const refresh = () => qc.invalidateQueries({ predicate: (q) => q.queryKey[0] === def.key && String(q.queryKey[1]).startsWith(def.path) });
  async function setStatus(p: PersonRow, active: boolean, inDialog = false) {
    setChanging(p.id);
    try {
      await api(`/api/users/${encodeURIComponent(p.id)}/status`, { method: "POST", body: JSON.stringify({ active }) });
      if (active) toast(t("admin.people.onDone", { name: p.name }));
      else toast.undo(t("admin.people.offDone", { name: p.name }), () => void setStatus(p, true), { description: t("admin.people.offUndo") });
    } catch (e) {
      if (inDialog) throw new Error(errorText(e));
      toast.error(errorText(e));
    } finally { setChanging(null); void refresh(); }
  }
  return { changing, setStatus };
}

/** "All people": the panel, its toolbar, the table in its five states and each row's actions. */
function PeoplePanel({ list, rows, withProjects, filtered, summary, def, onClear }: {
  list: ListParts; rows: PersonRow[]; withProjects: boolean; filtered: boolean; summary: ReactNode; def: { key: string; path: string }; onClear: () => void;
}) {
  const t = useT();
  const router = useRouter();
  const { user: me, can } = useAuth();
  const [opened, setOpened] = useState<ReadonlySet<string>>(new Set());
  const [confirm, setConfirm] = useState<PersonRow | null>(null);
  const { changing, setStatus } = useAccountStatus(def);
  const columns = useMemo(() => peopleColumns(t, withProjects, (id) => opened.has(id), (id) => setOpened((s) => new Set(s).add(id)), def), [t, withProjects, opened, def]);
  const rowActions = (p: PersonRow) => {
    const busy = changing === p.id, self = p.id === me.id;
    return <ActionMenu label={t("admin.people.actions", { name: p.name })} actions={[
      { id: "edit", label: t("admin.people.edit"), onSelect: () => router.push(`/users/${encodeURIComponent(p.id)}/edit`) },
      p.isActive
        ? { id: "status", label: t(busy ? "admin.people.turningOff" : "admin.people.turnOff"), destructive: true, disabled: busy || self, hint: self ? t("admin.people.self") : undefined, onSelect: () => setConfirm(p) }
        : { id: "status", label: t(busy ? "admin.people.turningOn" : "admin.people.turnOn"), disabled: busy, onSelect: () => void setStatus(p, true) },
    ]} />;
  };
  return (
    <>
      <Panel flush size="roomy" title={t("admin.people.all")} count={panelCount(list.total, list.totalCapped)}
        toolbar={<Toolbar end={<><SavedViewsMenu /><ColumnsMenu columns={columns} hidden={list.hidden} onChange={list.setHidden} /></>}>{null}</Toolbar>}>
        {summary}
        <DataTable label={t("admin.people.all")} rowHeight="identity" columns={columns} hidden={list.hidden} rows={rows} rowKey={(p) => p.id} loading={list.loading}
          sort={list.sort} onSortChange={list.onSortChange} paging={list.paging} rowActions={can("user.edit") ? rowActions : undefined}
          error={list.loadError ? listError(t, list.loadError, t("admin.people.loadFailed"), () => void list.query.refetch()) : null}
          empty={filtered
            ? { icon: UsersIcon, title: t("admin.people.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={onClear} /> }
            : { icon: UsersIcon, title: t("admin.people.none"), description: t("admin.people.noneText") }} />
        {withProjects && <p className="m-0 border-t border-line px-4 py-3 text-caption text-fg-3 md:px-6">{t("admin.creator.note")}</p>}
      </Panel>
      {confirm && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setConfirm(null); }} auditFields={false} reasons={[]} destructive
          title={t("admin.people.offTitle", { name: confirm.name })} description={t("admin.people.offText", { name: confirm.name })}
          impact={[t("admin.people.offImpact")]} actionLabel={t("admin.people.turnOff")} onConfirm={() => setStatus(confirm, false, true)} />
      )}
    </>
  );
}

/** The status filter's choices and chip words: both lists say "active" and "inactive", as /users always has. */
function statusFilter(t: T) {
  const name = (x: string) => (x === "inactive" ? t("admin.people.off") : t("members.active"));
  return { options: [{ value: "active", label: name("active") }, { value: "inactive", label: name("inactive") }], format: name };
}

/** An app Admin's list (GET /api/aidlc/admin/people): every project and role; filters by status, Admin and project. */
function AdminPeople() {
  const t = useT();
  const def = peopleTable(true);
  const list = useTableQuery<AdminPersonDto, AdminPeopleFilters>(def);
  // The Project filter's choices come with the list (every AI-DLC project of a space that is not archived).
  const projects = (list.query.data as AdminPeoplePage | undefined)?.projects ?? [];
  const status = statusFilter(t);
  const admins = [{ value: "admin", label: t("projectRole.Admin") }, { value: "none", label: t("admin.people.notAdmin") }];
  const f = list.state;
  const values = { q: f.q, admin: f.admin, status: f.status, projectId: f.projectId };
  return (
    <FilterSurface>
      {list.staleError && <StaleNotice q={list.query} />}
      <FilterLayout<AdminPeopleFilters> search={{ key: "q", label: t("admin.people.search"), placeholder: t("admin.people.searchPlaceholder"), quietLabel: true }} busy={list.paging.busy}
        values={values} defaults={ADMIN_DEFAULTS} description={t("admin.people.filtersText")}
        fields={[
          { key: "q", label: t("admin.audit.searchField") },
          { key: "status", label: t("members.col.status"), multiple: true, format: status.format },
          { key: "admin", label: t("admin.people.col.admin"), multiple: true, format: (v) => admins.find((a) => a.value === v)?.label ?? v },
          { key: "projectId", label: t("admin.project.label"), multiple: true, format: (v) => projects.find((p) => p.id === v)?.name ?? t("admin.people.unknownProject") },
        ]}
        onApply={(v, o) => list.set(v, o)}
        filters={(draft, patch) => (
          <>
            <FilterChecks label={t("members.col.status")} value={draft.status} options={status.options} onChange={(s) => patch({ status: s })} />
            <FilterChecks label={t("admin.people.col.admin")} value={draft.admin} options={admins} onChange={(a) => patch({ admin: a })} />
            <FilterChecks label={t("admin.project.label")} value={draft.projectId} options={projects.map((p) => ({ value: p.id, label: p.name }))} onChange={(projectId) => patch({ projectId })} />
          </>
        )}>
        {({ summary }) => <PeoplePanel list={list} rows={list.rows} withProjects filtered={narrowed(values)} summary={summary} def={def} onClear={() => list.set(ADMIN_DEFAULTS)} />}
      </FilterLayout>
    </FilterSurface>
  );
}

/**
 * Anyone else with user.view (GET /api/users): no projects, so no Projects column and no Admin or project filter. A role
 * in the URL (a remembered /users view) still filters, so it shows as a chip that removes it.
 */
function ViewerPeople() {
  const t = useT();
  const def = peopleTable(false);
  const list = useTableQuery<UserRowDto, UserFilters>(def);
  const rows = useMemo(() => list.rows.map(fromUserRow), [list.rows]);
  const status = statusFilter(t);
  const values = { q: list.state.q, role: list.state.role, status: list.state.status };
  return (
    <FilterSurface>
      {list.staleError && <StaleNotice q={list.query} />}
      <FilterLayout<UserFilters> search={{ key: "q", label: t("admin.people.search"), placeholder: t("admin.people.searchPlaceholder"), quietLabel: true }} busy={list.paging.busy}
        values={values} defaults={VIEWER_DEFAULTS} description={t("admin.people.filtersText")}
        fields={[{ key: "q", label: t("admin.audit.searchField") }, { key: "status", label: t("members.col.status"), multiple: true, format: status.format }, { key: "role", label: t("admin.people.role"), multiple: true }]}
        onApply={(v, o) => list.set(v, o)}
        filters={(draft, patch) => <FilterChecks label={t("members.col.status")} value={draft.status} options={status.options} onChange={(s) => patch({ status: s })} />}>
        {({ summary }) => <PeoplePanel list={list} rows={rows} withProjects={false} filtered={narrowed(values)} summary={summary} def={def} onClear={() => list.set(VIEWER_DEFAULTS)} />}
      </FilterLayout>
    </FilterSurface>
  );
}

const ADMIN_DEFAULTS: AdminPeopleFilters = { q: "", admin: "", status: "", projectId: "" };
const VIEWER_DEFAULTS: UserFilters = { q: "", role: "", status: "" };

/**
 * People and access / Users (F-B3, mockup people-and-access): everyone who can sign in, who is an Admin, and for an app
 * Admin their role in each project. `admin` is the server's choice (the same rule as the Roles page's guard), so the
 * page prefetches the list this screen reads and a viewer who is no app Admin never asks for the people list.
 */
export function PeopleScreen({ admin }: { admin: boolean }) {
  const t = useT();
  const { can } = useAuth();
  return (
    <div className="grid gap-6">
      <PageHeader title={t("nav.people")} description={t("admin.people.lead")} actions={can("user.create")
        ? <Button variant="secondary" asChild><Link href="/users/new"><Icon icon={AddIcon} />{t("admin.people.invite")}</Link></Button> : undefined} />
      <PeopleTabs current="users" />
      {admin ? <AdminPeople /> : <ViewerPeople />}
    </div>
  );
}
