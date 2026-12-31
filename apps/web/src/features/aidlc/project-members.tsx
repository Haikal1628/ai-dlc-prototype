"use client";
import dynamic from "next/dynamic";
import { panelCount } from "./components/count";
import { ClearFilters } from "./components/clear-filters";
import { stateArt } from "./components/state-art";
import { listError } from "./lists-model";
import { useRef, useState } from "react";
import { projectRolesOf } from "@starterkit/shared/aidlc/space-roles";
import type { AidlcAwayDto, AidlcMemberPermissionsDto } from "@starterkit/shared/contracts/aidlc";
import type { SpaceMemberDto } from "@starterkit/shared/contracts/spaces";
import { ActionMenu, activeElement, type Column, ColumnsMenu, DataTable, EmptyState, ErrorState, FilterLayout, FilterSurface, focusBack, Panel, Toolbar, Truncate } from "@starterkit/ui/ds";
import { useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { AddIcon, RefreshIcon, TimeIcon, UsersIcon } from "@starterkit/ui/ui/icons";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { toast } from "@starterkit/ui/ui/toast";
import { SavedViewsMenu } from "@/components/saved-views-menu";
import { errorText } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { useTableQuery } from "@/lib/client/use-table-query";
import { statusTone } from "@/lib/shared/categories";
import { AIDLC_MEMBERS } from "@/lib/shared/queries";
import type { T } from "./i18n";
import { useT } from "./i18n/lang";
import { lendable, managesMembers, permissionCell } from "./project-page";
import { useAidlcAway, useAidlcAwayActions, useAidlcMemberPermissions } from "./use-aidlc";
import { StaleNotice } from "./components/stale-notice";

/** The dialogs load on first use, outside the page's first load. */
const loadDialogs = () => import("./member-dialogs");
const AddMemberDialog = dynamic(() => loadDialogs().then((m) => m.AddMemberDialog), { ssr: false });
const ChangeRolesDialog = dynamic(() => loadDialogs().then((m) => m.ChangeRolesDialog), { ssr: false });
const RemoveMemberDialog = dynamic(() => loadDialogs().then((m) => m.RemoveMemberDialog), { ssr: false });
const AwayDialog = dynamic(() => loadDialogs().then((m) => m.AwayDialog), { ssr: false });
const PermissionsDialog = dynamic(() => loadDialogs().then((m) => m.PermissionsDialog), { ssr: false });

/** A date of an absence, through format.ts in the viewer's language (`t.dateTime`). */
const when = (t: { dateTime(ms: number): string }, iso: string) => t.dateTime(Date.parse(iso));

/** One of a Member's two permissions as plain text (PRD 1.18); a Product Owner always can; still loading: a short shape. */
function PermissionText({ t, m, permsOf, loading, pick }: {
  t: T; m: SpaceMemberDto; permsOf: (userId: string) => AidlcMemberPermissionsDto | undefined; loading: boolean; pick: "canRequest" | "canApproveOwn";
}) {
  const cell = permissionCell(m.roles, permsOf(m.userId));
  if (cell.kind === "always") return <span className="text-body-sm text-fg-3">{t("members.always")}</span>;
  if (cell.kind === "member") return <span className="text-body-sm text-fg">{t(cell[pick] ? "members.yes" : "members.no")}</span>;
  return cell.kind === "unknown" && loading ? <Skeleton className="h-4 w-10 rounded-sm" /> : null;
}

export function memberColumns(t: T, awayOf: (userId: string) => AidlcAwayDto | undefined, permsOf: (userId: string) => AidlcMemberPermissionsDto | undefined, permsLoading: boolean): Column<SpaceMemberDto>[] {
  return [
    { key: "name", header: t("members.col.member"), sortable: true, mobile: "title", hideable: false, className: "min-w-48", cell: (m) => (
      <span className="grid"><Truncate title={m.name}><span className="font-medium text-fg">{m.name}</span></Truncate><span className="font-mono text-caption text-fg-3">{m.username}</span></span>
    ) },
    { key: "roles", header: t("members.col.roles"), mobile: "meta", className: "w-48", cell: (m) => {
      const roles = projectRolesOf(m.roles);
      return roles.length
        ? <span className="text-body-sm text-fg">{roles.map((r) => t(`projectRole.${r}`)).join(", ")}</span>
        : <span className="text-body-sm text-fg-3">{t("members.noRole")}</span>;
    } },
    { key: "canRequest", header: t("members.col.canRequest"), mobile: "meta", className: "w-32", cell: (m) => <PermissionText t={t} m={m} permsOf={permsOf} loading={permsLoading} pick="canRequest" /> },
    { key: "canApproveOwn", header: t("members.col.canApproveOwn"), mobile: "meta", className: "w-40", cell: (m) => <PermissionText t={t} m={m} permsOf={permsOf} loading={permsLoading} pick="canApproveOwn" /> },
    { key: "away", header: t("members.col.away"), mobile: "meta", className: "w-56", cell: (m) => {
      const a = awayOf(m.userId);
      // Less text (PRD 0.57): a member who is here needs no word; only an absence is shown.
      if (!a) return null;
      // Who decides while they're away, by name (the period's lent roles), under the date it ends.
      const who = [...new Set(a.delegations.map((d) => d.toName))];
      return (
        <span className="grid">
          <span className="text-body-sm text-degraded-ink">{t("members.awayUntil", { date: when(t, a.end) })}</span>
          {who.length > 0 && <span className="text-caption text-fg-3">{t(who.length > 1 ? "members.decideFor" : "members.decidesFor", { who: who.join(", "), name: m.name })}</span>}
        </span>
      );
    } },
    // No badges in a row (owner): a small dot and the word.
    { key: "status", header: t("members.col.status"), mobile: "hidden", className: "w-28", cell: (m) => (
      <span className="flex items-center gap-2 text-body-sm text-fg-2">
        <span aria-hidden="true" className={m.active ? "size-2 shrink-0 rounded-full bg-healthy-mark" : "size-2 shrink-0 rounded-full bg-stopped-mark"} />
        {t(m.active ? "members.active" : "members.inactive")}
      </span>
    ) },
  ];
}

/**
 * The Members tab (PRD 4.3, 4.4): the project's people with their AI-DLC roles and who is away. Add, change roles and
 * remove show only to who manages the members (`managesMembers`); anyone in the project marks themselves away and ends their own period.
 */
export function ProjectMembers({ space, name, can, myRoles }: {
  space: string; name: string; can: readonly string[]; myRoles: readonly string[];
}) {
  const t = useT();
  const { user } = useAuth();
  const q = useTableQuery<SpaceMemberDto, { q: string }>(AIDLC_MEMBERS(space));
  const [awayPage, setAwayPage] = useState(1);
  const away = useAidlcAway(space, awayPage);
  const manage = managesMembers(can);
  // PRD 4.3 (1.18): a Product Owner and the app's Admin (aidlc.manage in the space) change a Member's two permissions.
  const setPerms = can.includes("aidlc.manage");
  // One read of the Members' permissions (100 a page, the same search), mapped by person. Honest limit: a project with more
  // than 100 Members shows the permissions of the first 100 found; the others' cells stay empty, never a guessed value.
  const perms = useAidlcMemberPermissions(space, q.state.q);
  const permsLoading = useDelayedFlag(!perms.data && !perms.error);
  const permsOf = (userId: string) => perms.data?.items.find((x) => x.userId === userId);
  type Open = { kind: "add" | "away" } | { kind: "roles" | "remove"; member: SpaceMemberDto } | { kind: "perms"; member: SpaceMemberDto; current: AidlcMemberPermissionsDto };
  const [dialog, setDialog] = useState<Open | null>(null);
  const origin = useRef<HTMLElement | null>(null);
  const open = (d: Open) => {
    origin.current = document.querySelector<HTMLElement>('[data-slot="action-menu-trigger"][aria-expanded="true"]') ?? activeElement();
    setDialog(d);
  };
  const returnFocus = () => focusBack(origin.current, document, { fallbacks: ['[role="region"][aria-label^="' + t("members.title") + '"]'] });
  const project = { space, name };
  const periods = away.data?.items ?? [];
  const awayOf = (userId: string) => periods.find((a) => a.userId === userId && !a.endedEarlyAt && Date.parse(a.start) <= Date.now());
  const columns = memberColumns(t, awayOf, permsOf, permsLoading);
  const legend = [{ health: statusTone("active"), label: t("members.active"), description: t("members.activeHelp") }, { health: statusTone("inactive"), label: t("members.inactive"), description: t("members.inactiveHelp") }];

  return (
    // U5: 24 px between cards. The minimum-team warning is the project page's, above the tabs, once (Q48).
    <div className="grid gap-6" onPointerDown={() => void loadDialogs()}>
      <FilterSurface>
        {q.staleError && <StaleNotice q={q.query} />}
        <FilterLayout search={{ key: "q", label: t("members.search"), placeholder: t("members.searchPlaceholder"), quietLabel: true }} busy={q.paging.busy}
          values={{ q: q.state.q }} defaults={{ q: "" }} fields={[{ key: "q", label: t("members.searchField") }]} onApply={(v, o) => q.set(v, o)} filters={() => null}>
          {({ summary }) => (
            <Panel flush size="roomy" title={t("members.title")} count={panelCount(q.total, q.totalCapped)} legend={legend} legendAt="foot"
              toolbar={<Toolbar end={<>
                {manage && <Button variant="create" data-help="add-member" onClick={() => open({ kind: "add" })}><Icon icon={AddIcon} />{t("members.add")}</Button>}
                <SavedViewsMenu /><ColumnsMenu columns={columns} hidden={q.hidden} onChange={q.setHidden} />
              </>}>{null}</Toolbar>}>
              {summary}
              {perms.error && perms.data && <StaleNotice q={perms} />}
              {perms.error && !perms.data && (
                <div className="flex flex-wrap items-center gap-3 px-4 py-2">
                  <p role="alert" className="m-0 text-body-sm text-fg">{t("members.permsFailed")}</p>
                  <Button size="sm" variant="secondary" onClick={() => void perms.refetch()}><Icon icon={RefreshIcon} />{t("data.retry")}</Button>
                </div>
              )}
              <DataTable label={t("members.title")} rowHeight="identity" columns={columns} hidden={q.hidden} rows={q.rows} rowKey={(m) => m.userId} loading={q.loading}
                sort={q.sort} onSortChange={q.onSortChange} paging={q.paging}
                error={q.loadError ? listError(t, q.loadError, t("members.failed"), () => void q.query.refetch()) : null}
                empty={q.state.q
                  ? { icon: UsersIcon, art: stateArt("search"), title: t("members.noMatch"), description: t("ui.list.noMatchText"), action: <ClearFilters onClear={() => q.set({ q: "" })} /> }
                  : { icon: UsersIcon, art: stateArt("members"), title: t("members.empty"), description: t("members.emptyText") }}
                rowActions={manage || setPerms ? (m) => {
                  const cell = permissionCell(m.roles, permsOf(m.userId));
                  const actions = [
                    ...(setPerms && cell.kind === "member" ? [{ id: "perms", label: t("members.changePerms"), onSelect: () => open({ kind: "perms", member: m, current: { userId: m.userId, name: m.name, canRequest: cell.canRequest, canApproveOwn: cell.canApproveOwn } }) }] : []),
                    ...(managesMembers(can, m.userId === user.id) ? [
                      { id: "roles", label: t("members.changeRoles"), onSelect: () => open({ kind: "roles", member: m }) },
                      { id: "remove", label: t("members.remove"), destructive: true, onSelect: () => open({ kind: "remove", member: m }) },
                    ] : []),
                  ];
                  return actions.length ? <ActionMenu label={t("members.actions", { name: m.name })} actions={actions} /> : null;
                } : undefined} />
            </Panel>
          )}
        </FilterLayout>
      </FilterSurface>
      <AwayPanel periods={periods} me={user.id} query={away} page={awayPage} setPage={setAwayPage} space={space} onMark={() => open({ kind: "away" })} />
      {manage && dialog?.kind === "add" && <AddMemberDialog project={project} hidden={managesMembers(can, true) ? null : user.id} onClose={() => setDialog(null)} returnFocus={returnFocus} />}
      {manage && dialog?.kind === "roles" && <ChangeRolesDialog project={project} member={dialog.member} onClose={() => setDialog(null)} returnFocus={returnFocus} />}
      {manage && dialog?.kind === "remove" && <RemoveMemberDialog project={project} member={dialog.member} onClose={() => setDialog(null)} returnFocus={returnFocus} />}
      {setPerms && dialog?.kind === "perms" && <PermissionsDialog project={project} member={dialog.member} current={dialog.current} onClose={() => setDialog(null)} returnFocus={returnFocus} />}
      {dialog?.kind === "away" && <AwayDialog project={project} me={user.id} roles={lendable(myRoles)} onClose={() => setDialog(null)} returnFocus={returnFocus} />}
    </div>
  );
}

function AwayPanel({ periods, me, query, page, setPage, space, onMark }: {
  periods: AidlcAwayDto[]; me: string; query: ReturnType<typeof useAidlcAway>; page: number; setPage: (p: number) => void; space: string; onMark: () => void;
}) {
  const t = useT();
  const actions = useAidlcAwayActions(space);
  const [ending, setEnding] = useState<string | null>(null);
  const loading = useDelayedFlag(!query.data && !query.error);
  const pages = query.data ? Math.max(1, Math.ceil(query.data.total / query.data.pageSize)) : 1;
  const end = async (id: string) => {
    setEnding(id);
    try { await actions.end(id); toast(t("away.ended")); } catch (e) { toast.error(errorText(e)); } finally { setEnding(null); }
  };
  return (
    <Panel size="roomy" title={t("away.title")} description={t("away.description")}
      toolbar={<Toolbar end={<Button variant="secondary" data-help="mark-away" onClick={onMark}>{t("away.mark")}</Button>}>{null}</Toolbar>}>
      {query.error && !query.data ? (
        <ErrorState {...listError(t, query.error, t("away.failed"), () => void query.refetch())} />
      ) : !query.data ? (
        loading ? <Skeleton className="h-16 rounded-md" /> : <div className="h-16" />
      ) : periods.length === 0 ? (
        <EmptyState icon={TimeIcon} title={t("away.title")} description={t("away.empty")} />
      ) : (
        <ul className="grid gap-2" aria-busy={query.isPlaceholderData || undefined}>
          {periods.map((a) => (
            <li key={a.id} className="flex flex-wrap items-center gap-x-4 gap-y-1 rounded-md border border-line px-3 py-2">
              <span className="font-medium text-fg">{a.name}</span>
              <span className="text-body-sm text-fg-2">{t("away.period", { start: when(t, a.start), end: when(t, a.end) })}</span>
              <span className="text-body-sm text-fg-2">{a.delegations.length
                ? a.delegations.map((d) => t("away.lent", { role: t(`projectRole.${d.role}`), name: d.toName })).join(", ")
                : t("away.noLend")}</span>
              {a.userId === me && (
                <Button size="sm" variant="secondary" className="ml-auto" pending={ending === a.id} onClick={() => void end(a.id)}>{t("away.endNow")}</Button>
              )}
            </li>
          ))}
        </ul>
      )}
      {pages > 1 && (
        <div className="mt-2 flex items-center justify-end gap-2">
          <Button size="sm" variant="ghost" disabled={page <= 1} onClick={() => setPage(page - 1)}>{t("board.prev")}</Button>
          <span className="text-caption text-fg-3 tabular-nums">{t("board.page", { page, pages })}</span>
          <Button size="sm" variant="ghost" disabled={page >= pages} onClick={() => setPage(page + 1)}>{t("board.next")}</Button>
        </div>
      )}
    </Panel>
  );
}
