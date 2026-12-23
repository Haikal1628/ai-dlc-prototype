"use client";

import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type ReactNode, useEffect, useState } from "react";
import { ActionMenu, BlockedButton, type Column, DataTable, Failure, Notice, Panel, RelativeTime } from "@starterkit/ui/ds";
import { Stagger, StaggerItem, useDelayedFlag } from "@starterkit/ui/motion";
import { Button } from "@starterkit/ui/ui/button";
import { ActivityIcon, ArrowRightIcon, EditIcon, KeyIcon, LogIcon, SecureIcon, UsersIcon } from "@starterkit/ui/ui/icons";
import { toast } from "@starterkit/ui/ui/toast";
import { DetailNotFound } from "@/components/detail-not-found";
import { RoleChips } from "@/components/role-chips";
import { LoadingShape } from "@/components/route-skeleton";
import { SessionsTable } from "@/components/sessions-table";
import { TrustedDevicesPanel } from "@/components/trusted-devices-panel";
import { PageHeader } from "@/components/shell/page-header";
import { api, errorText, isNotFound } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import { focusHeadingIfLost } from "@/lib/client/focus-fallback";
import type { SessionDto } from "@starterkit/shared/contracts/me";
import type { ActivityBrief } from "@starterkit/shared/contracts/users";
import { MODULES, permissionLabel } from "@starterkit/shared/permissions";
import { activityHistoryHref } from "@/lib/shared/activity-links";
import { userDetail, userDevices, userSessions } from "@/lib/shared/queries";
import { BRAND } from "@starterkit/shared/brand";
import { UserStatusChip } from "./user-columns";
import { patchUserCache, USERS_KEY, protection, rankBlock, useLastSuperadminId, userGone, useUserDetail } from "./use-users";
import { USER_DETAIL_PRODUCT_SHAPE, USER_DETAIL_SHAPE } from "./shapes";
import { UserSpaces } from "./user-spaces";
import { Icon } from "@starterkit/ui/ui/icon";
import { useScreenT, type ScreenT } from "@/components/screen-words";
import { USER_WORDS } from "@/lib/shared/words/user-words";
import { actionText } from "@/lib/shared/activity-words";

type T = ScreenT<keyof typeof USER_WORDS>;
import { signInMethod, signInText } from "@/lib/shared/user-status";
import { useKitT } from "@starterkit/ui/ds/kit-words";

const PROVIDER = { google: "Google", apple: "Apple" } as const;

/** Opened on click only: the dialogs load then, outside the page's first load (route budget, AGENTS.md §9). */
const ConfirmActionDialog = dynamic(() => import("@starterkit/ui/ds").then((m) => m.ConfirmActionDialog), { ssr: false });
const SecretOnceDialog = dynamic(() => import("@starterkit/ui/ds").then((m) => m.SecretOnceDialog), { ssr: false });

const activityColumns = (t: T): Column<ActivityBrief>[] => [
  { key: "at", header: t("user.when"), cell: (a) => <RelativeTime at={Date.parse(a.at)} /> },
  { key: "actor", header: t("user.by"), cell: (a) => a.actor.name },
  { key: "action", header: t("user.action"), mobile: "title", cell: (a) => actionText(t, a.action) },
];

/** The product's app role in words (PRD decision 31): Superadmin over Admin (role names, as stored), else none. */
const appRoleText = (roles: readonly string[], t: T) => (roles.includes("Superadmin") ? "Superadmin" : roles.includes("Admin") ? "Admin" : t("user.none"));

/** Label / value rows of the detail cards (Details, Effective permissions): one look for both. */
function Rows({ items }: { items: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="grid gap-2">
      {items.map((i) => (
        <div key={i.label} className="flex items-baseline gap-3 border-b border-line pb-2 last:border-b-0 last:pb-0">
          <dt className="w-28 shrink-0 text-label text-fg">{i.label}</dt>
          <dd className="min-w-0 text-body-sm text-fg-2">{i.value}</dd>
        </div>
      ))}
    </dl>
  );
}

type Dialog = { end: SessionDto } | null;


/**
 * `projects`: in the product, the person's projects for an app Admin (the page decides). The product shows the app role
 * in words instead of the role chips, and no spaces or permissions by module (PRD decision 31).
 */
export function UserDetail({ id, projects }: { id: string; projects?: ReactNode }) {
  const { user: me, grantablePermissions, can, starter } = useAuth();
  const qc = useQueryClient();
  const router = useRouter();
  /** Set once this page deleted the user: stop fetching them (no 404 flash), drop them from the cache when the page goes away. */
  const [deleted, setDeleted] = useState(false);
  const q = useUserDetail(id, !deleted);
  // No flash: the loading shape appears after 150 ms and then stays at least 300 ms (it holds its place hidden before).
  const skeleton = useDelayedFlag(!q.data && !q.error);
  const lastSuperId = useLastSuperadminId();
  const [dialog, setDialog] = useState<Dialog>(null);
  const [temp, setTemp] = useState<string | null>(null);
  const [activating, setActivating] = useState(false);
  const t = useScreenT(USER_WORDS), kit = useKitT();
  useEffect(() => () => { if (deleted) qc.removeQueries({ queryKey: userDetail(id).key }); }, [deleted, id, qc]);

  if (isNotFound(q.error)) return <DetailNotFound title={t("user.title")} noun={t("user.noun")} list={{ href: "/users", label: t("user.list") }} />;
  if (q.error && !q.data) return <div className="grid gap-section"><PageHeader title={t("user.title")} /><Panel><Failure title={t("user.loadFailed")} error={q.error} source={BRAND.name} onRetry={() => void q.refetch()} /></Panel></div>;
  const u = q.data;
  if (!u || skeleton) return <LoadingShape sections={starter ? USER_DETAIL_SHAPE : USER_DETAIL_PRODUCT_SHAPE} shown={skeleton} />;

  /** Every users query but this user's own detail once it's deleted (it would answer 404). */
  const refresh = () => qc.invalidateQueries({ queryKey: USERS_KEY, predicate: (x) => !(deleted && x.queryKey[2] === id) });
  const rank = rankBlock(u, grantablePermissions, t);
  const block = protection(u, me.id, grantablePermissions, lastSuperId, t);
  const resetBlock = u.id === me.id ? t("user.resetSelf") : rank ?? (u.isLdap ? t("user.resetLdap") : null);
  const granted = new Set<string>(u.permissions);

  // Deactivating confirms in the header's ⋯ menu (ui-standard §5b); the result toast still offers Undo.
  // Optimistic: the status changes at once and goes back if the server refuses.
  async function setActive(active: boolean) {
    setActivating(true);
    const restore = await patchUserCache(qc, id, { isActive: active });
    try {
      await api(`/api/users/${id}/status`, { method: "POST", body: JSON.stringify({ active }) });
      if (active) toast(t("user.activated", { name: u!.name }));
      else toast.undo(t("user.deactivated", { name: u!.name }), () => void setActive(true), { description: t("user.deactivatedText"), undoLabel: kit("kit.undo") });
    } catch (e) { restore(); toast.error(errorText(e)); }
    finally { setActivating(false); void refresh(); }
  }
  async function remove(name: string) {
    await api(`/api/users/${id}`, { method: "DELETE" });
    // Leave first and stop the detail query, so the page never refetches itself into a "doesn't exist" flash.
    setDeleted(true);
    router.push("/users");
    toast(t("user.deleted", { name }));
    await qc.invalidateQueries({ queryKey: USERS_KEY, predicate: (x) => x.queryKey[2] !== id });
  }

  return (
    <div className="grid gap-section">
      <PageHeader title={u.name} status={<UserStatusChip user={u} />} description={`${u.username} · ${u.email}`}
        actions={can("user.edit") && (rank
          ? <BlockedButton variant="edit" reason={rank}><Icon icon={EditIcon} />{t("user.edit")}</BlockedButton>
          : <Button asChild variant="edit"><Link href={`/users/${id}/edit`}><Icon icon={EditIcon} />{t("user.edit")}</Link></Button>)}
        more={[
          ...(can("user.edit") && !(activating ? !u.isActive : u.isActive) ? [{ label: t("user.activate"), reason: rank, busy: activating, onSelect: () => void setActive(true) }] : []),
          ...(can("user.edit") ? [
            { label: t("user.reset"), reason: resetBlock, destructive: true as const, confirm: {
              title: t("user.resetTitle", { name: u.name }), description: u.email, impact: [t("user.resetImpact1"), t("user.resetImpact2")],
              onConfirm: async () => { const r = await api<{ temporaryPassword: string }>(`/api/users/${id}/reset-password`, { method: "POST" }); setTemp(r.temporaryPassword); await refresh(); },
            } },
            // While the change runs the status is already the new one (optimistic): the action keeps naming what runs.
            ...((activating ? !u.isActive : u.isActive) ? [{ label: t("user.deactivate"), reason: block, busy: activating, destructive: true as const, confirm: {
              title: t("user.deactivateTitle", { name: u.name }), description: u.email, impact: [t("user.deactivateImpact")],
              onConfirm: () => setActive(false),
            } }] : []),
          ] : []),
          ...(can("user.delete") ? [{ label: t("user.delete"), reason: block, destructive: true as const, confirm: {
            title: t("user.deleteTitle", { name: u.name }), description: u.email, impact: [t("user.deleteImpact1"), t("user.deleteImpact2")], onConfirm: () => remove(u.name),
          } }] : []),
        ]} />
      {q.error && <Notice tone="warn" live>{t("user.refreshFailed")}</Notice>}
      {/* First data reveal: the cards rise in one after another (a refetch keeps them, so nothing replays). */}
      <Stagger className="grid gap-gutter md:grid-cols-2">
        <StaggerItem index={0} className="grid"><Panel icon={UsersIcon} title={t("user.details")} description={t("user.detailsText")}>
          <Rows items={[
            { label: signInMethod(t), value: signInText(u.isLdap, t) },
            { label: t("user.twoFactor"), value: t(u.twoFactorEnabled ? "user.on" : "user.off") },
            { label: t("user.lastSignIn"), value: <RelativeTime at={u.lastLoginAt ? Date.parse(u.lastLoginAt) : null} /> },
            { label: t("user.created"), value: <RelativeTime at={Date.parse(u.createdAt)} /> },
          ]} />
        </Panel></StaggerItem>
        <StaggerItem index={1} className="grid">{starter ? <Panel icon={SecureIcon} title="Roles and connected accounts" description="Roles decide the permissions below">
          <div className="grid gap-3">
            <RoleChips roles={u.roles} />
            <p className="text-body-sm text-fg-2">Connected accounts: {u.connected.length ? u.connected.map((c) => PROVIDER[c]).join(", ") : "none"}</p>
          </div>
        </Panel> : <Panel icon={SecureIcon} title={t("user.access")} description={t("user.accessText")}>
          <Rows items={[
            { label: t("user.appRole"), value: appRoleText(u.roles, t) },
            ...(projects ? [{ label: t("user.projects"), value: projects }] : []),
            { label: t("user.connected"), value: u.connected.length ? u.connected.map((c) => PROVIDER[c]).join(", ") : t("user.none") },
          ]} />
        </Panel>}</StaggerItem>
      </Stagger>
      {starter && can("space.view") && <UserSpaces user={u} canManage={can("space.manage")} />}
      {/* End session revokes: an item of the row's ⋯ menu (ui-standard §5b), with the `rank` reason when blocked. */}
      <SessionsTable table={userSessions(id)} enabled={!userGone(q.error, deleted)} title={t("user.sessions")} description={t("user.sessionsText")}
        current={t("user.yourSession")} emptyHint={t("user.sessionsHint")}
        action={can("user.edit") ? (s) => (s.current ? <span className="text-caption text-fg-3">{t("user.yourSession")}</span>
          : <ActionMenu label={t("user.sessionActions", { device: s.device })} actions={[{ id: "end", label: t("user.endSession"), destructive: true, disabled: !!rank, hint: rank ?? undefined, onSelect: () => setDialog({ end: s }) }]} />) : undefined} />
      <TrustedDevicesPanel read={userDevices(id)} enabled={!userGone(q.error, deleted)} blocked={rank}
        revoke={can("user.edit") ? (did) => `/api/users/${encodeURIComponent(id)}/devices/${encodeURIComponent(did)}` : null}
        description={t("user.devicesText")}
        emptyHint={t("user.devicesHint")} />
      {/* Reference: what the roles above add up to, after the sections an admin acts on (the starter kit's modules). */}
      {starter && <Panel icon={KeyIcon} title="Effective permissions" description="Combined from all roles, by module">
        <Rows items={MODULES.map((m) => {
          // The app's actions in order, then any added to the catalog that this user holds (user.export).
          const added = u.permissions.filter((p) => p.startsWith(`${m.key}.`)).map((p) => p.slice(m.key.length + 1)).filter((a) => !(m.actions as string[]).includes(a));
          const have = [...m.actions.filter((a) => granted.has(`${m.key}.${a}`)), ...added];
          return { label: m.key === "space" ? "Space (app-wide)" : permissionLabel(m.key), value: have.length ? have.map(permissionLabel).join(", ") : "No access" };
        })} />
        {/* Only when the Spaces section above is there for this viewer (space.view). */}
        {can("space.view") && <p className="mt-3 text-caption text-fg-3">Roles inside a space are under Spaces above.</p>}
      </Panel>}
      {/* History last; with no entries it is its one header line (ui-standard §1b), View history still there. */}
      {can("audit.view") && u.recentActivity && (
      <Panel flush={u.recentActivity.length > 0} icon={LogIcon} title={t("user.recent")} count={u.recentActivity.length || undefined}
        description={u.recentActivity.length ? t("user.recentText") : t("user.recentNone")}
        actions={<div className="flex flex-wrap items-center gap-2"><span className="text-caption text-fg-3">{t("user.recentScope")}</span><Button asChild variant="link" size="sm"><Link href={activityHistoryHref("user", u.id)}>{t("user.viewHistory")}<Icon icon={ArrowRightIcon} /></Link></Button></div>}>
        {u.recentActivity.length ? <DataTable label={t("user.recent")} columns={activityColumns(t)} rows={u.recentActivity} rowKey={(a) => a.id}
          rowActions={entry => <Button asChild variant="link" size="sm"><Link href={activityHistoryHref("user", u.id, entry.id)}>{t("user.viewEntry")}<Icon icon={ArrowRightIcon} /></Link></Button>}
          empty={{ icon: ActivityIcon, title: t("user.noActivity"), description: t("user.noActivityText") }} /> : undefined}
      </Panel>
      )}

      {typeof dialog === "object" && dialog && (
        <ConfirmActionDialog open onOpenChange={(o) => { if (!o) setDialog(null); }} auditFields={false} reasons={[]} destructive title={t("user.endTitle")} description={`${dialog.end.device} · ${dialog.end.ip}`}
          impact={[t("user.endImpact")]} actionLabel={t("user.endSession")} onCloseAutoFocus={focusHeadingIfLost(t("user.sessions"))}
          onConfirm={async () => { await api(`/api/users/${id}/sessions/${encodeURIComponent(dialog.end.id)}`, { method: "DELETE" }); toast(t("user.ended", { device: dialog.end.device })); await refresh(); }} />
      )}
      {temp && (
        <SecretOnceDialog title={t("user.tempTitle")} secret={temp} label={t("user.tempTitle")} onClose={() => setTemp(null)}
          notes={[t("user.tempShare", { name: u.name }), t("user.tempOnce"), t("user.tempChange")]} />
      )}
    </div>
  );
}
