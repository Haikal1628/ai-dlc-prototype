"use client";
import { useQueryClient } from "@tanstack/react-query";
import { dialogWords } from "./dialog-words";
import { type FormEvent, type ReactNode, useCallback, useState } from "react";
import type { ProjectRole } from "@starterkit/shared/aidlc/members";
import { projectRoleKey, withProjectRole, type AidlcSpaceRole } from "@starterkit/shared/aidlc/space-roles";
import type { Page } from "@starterkit/shared/contracts/common";
import type { AidlcMemberPermissionsDto } from "@starterkit/shared/contracts/aidlc";
import type { SpaceCandidateDto, SpaceMemberDto } from "@starterkit/shared/contracts/spaces";
import { type ComboOption, Combobox, ConfirmActionDialog, Field, RadioGroup } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { Switch } from "@starterkit/ui/ui/switch";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { useAfterMembershipChange } from "@/lib/client/use-after-membership-change";
import { AIDLC_KEY, spaceCandidates, spaceMemberSearch } from "@/lib/shared/queries";
import { useT } from "./i18n/lang";
import { awayBody, permissionsBody } from "./project-page";
import { useAidlcAwayActions, useSetMemberPermissions } from "./use-aidlc";

/**
 * The Members tab's dialogs (PRD 4.3, 4.4), loaded on first use: add a member, change their roles, remove them, change a
 * Member's two permissions, and mark oneself away. Membership goes through the space's member API, so the space's delegation rules decide (an AI-DLC project
 * Admin grants and removes AI-DLC roles only); the API's refusal stays in the dialog.
 */
type Project = { space: string; name: string };
const ERROR = "text-body-sm text-down-ink";
const memberUrl = (space: string, userId: string) => `/api/spaces/${encodeURIComponent(space)}/members/${encodeURIComponent(userId)}`;

function useAfterChange() {
  const qc = useQueryClient();
  const changed = useAfterMembershipChange();
  return async () => { await Promise.all([changed(), qc.invalidateQueries({ queryKey: AIDLC_KEY })]); };
}

function useRun(onDone: () => void) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); onDone(); } catch (e) { setError(errorText(e)); setBusy(false); }
  };
  return { busy, error, run };
}

function FormDialog({ title, description, busy, error, submit, create = false, phone, onClose, onSubmit, returnFocus, children }: {
  title: string; description: string; busy: boolean; error: string | null; submit: string; create?: boolean; phone?: "top";
  onClose: () => void; onSubmit: () => void; returnFocus: () => void; children: ReactNode;
}) {
  const t = useT();
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} phone={phone} className="max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)]" onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus(); }}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e: FormEvent) => { e.preventDefault(); if (!busy) onSubmit(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{title}</DialogTitle>
            <DialogDescription>{description}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <fieldset disabled={busy} className="grid min-w-0 gap-4">
              {children}
              {error && <p role="alert" className={ERROR}>{error}</p>}
            </fieldset>
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" onClick={onClose} disabled={busy}>{t("members.cancel")}</Button>
            <Button type="submit" variant={create ? "create-solid" : undefined} pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{submit}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** A project has two roles (PRD 4.3): the space's other roles belong to other modules and are never offered here. */
function RolePick({ project, value, onChange, error }: { project: Project; value: AidlcSpaceRole | null; onChange: (r: AidlcSpaceRole) => void; error?: string }) {
  const t = useT();
  return (
    <RadioGroup<AidlcSpaceRole> name="aidlc-member-role" legend={t("members.rolesLegend", { project: project.name })} value={value ?? ""} onChange={onChange} error={error} required
      options={[
        { value: "aidlc_member", label: t("projectRole.Member"), description: t("members.roleMemberHelp") },
        { value: "aidlc_owner", label: t("projectRole.Owner"), description: t("members.roleOwnerHelp") },
      ]} />
  );
}

/** `hidden`: the app's Admin, who can't give themselves a role here (`managesMembers`) and needs none, is not offered. */
export function AddMemberDialog({ project, hidden, onClose, returnFocus }: { project: Project; hidden: string | null; onClose: () => void; returnFocus: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const after = useAfterChange();
  const [person, setPerson] = useState<ComboOption | null>(null);
  const [role, setRole] = useState<AidlcSpaceRole | null>(null);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useRun(onClose);
  const loadOptions = useCallback(async (q: string, signal: AbortSignal) => {
    const { key, url } = spaceCandidates(project.space, q);
    const page = await qc.fetchQuery({ queryKey: key, queryFn: () => api<Page<SpaceCandidateDto>>(url, { signal }) });
    return page.items.filter((c) => c.userId !== hidden).map((c) => ({ value: c.userId, label: c.name, description: c.member ? t("members.alreadyMember", { username: c.username }) : c.username, disabled: c.member }));
  }, [qc, project.space, hidden, t]);
  return (
    <FormDialog title={t("members.addTitle", { project: project.name })} description={t("members.addText")} busy={busy} error={error}
      submit={t("members.add")} create phone="top" onClose={onClose} returnFocus={returnFocus}
      onSubmit={() => {
        if (!person || !role) { setTried(true); if (!person) document.getElementById("aidlc-add-person")?.focus(); return; }
        void run(async () => {
          await api(memberUrl(project.space, person.value), { method: "PUT", body: JSON.stringify({ roles: [role] }) });
          toast(t("members.added", { name: person.label }));
          await after();
        });
      }}>
      <Field id="aidlc-add-person" label={t("members.person")} required error={tried && !person ? t("members.pickPerson") : undefined}>
        <Combobox id="aidlc-add-person" label={t("members.person")} placeholder={t("members.searchPlaceholder")} value={person} onChange={setPerson}
          loadOptions={loadOptions} emptyText={t("members.noPerson")} />
      </Field>
      <RolePick project={project} value={role} onChange={setRole} error={tried && !role ? t("members.pickRole") : undefined} />
    </FormDialog>
  );
}

export function ChangeRolesDialog({ project, member, onClose, returnFocus }: { project: Project; member: SpaceMemberDto; onClose: () => void; returnFocus: () => void }) {
  const t = useT();
  const after = useAfterChange();
  const held = projectRoleKey(member.roles);
  const [role, setRole] = useState(held);
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useRun(onClose);
  return (
    <FormDialog title={t("members.rolesTitle", { name: member.name })} description={t("members.rolesText")} busy={busy} error={error}
      submit={t("members.saveRoles")} onClose={onClose} returnFocus={returnFocus}
      onSubmit={() => {
        if (!role) { setTried(true); return; }
        if (role === held) { onClose(); return; }
        void run(async () => {
          await api(memberUrl(project.space, member.userId), { method: "PUT", body: JSON.stringify({ roles: withProjectRole(member.roles, role) }) });
          toast(t("members.rolesSaved", { name: member.name }));
          await after();
        });
      }}>
      <RolePick project={project} value={role} onChange={setRole} error={tried && !role ? t("members.pickRole") : undefined} />
    </FormDialog>
  );
}

export function RemoveMemberDialog({ project, member, onClose, returnFocus }: { project: Project; member: SpaceMemberDto; onClose: () => void; returnFocus: () => void }) {
  const t = useT();
  const after = useAfterChange();
  async function remove() {
    try {
      await api(memberUrl(project.space, member.userId), { method: "DELETE" });
    } catch (e) { throw new Error(errorText(e)); }
    toast(t("members.removed", { name: member.name }));
    await after();
  }
  return (
    <ConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) onClose(); }} auditFields={false} reasons={[]} destructive impact={[]}
      title={t("members.removeTitle", { name: member.name })} description={t("members.removeText", { name: member.name })}
      actionLabel={t("members.remove")} onConfirm={remove} onCloseAutoFocus={(e) => { e.preventDefault(); returnFocus(); }} />
  );
}

/**
 * A Member's two permissions (PRD 4.3, 1.18), changed by a Product Owner or the app Admin: each a switch with its one-line
 * meaning. Saving sends only what changed (nothing changed closes); the API's refusal stays in the dialog.
 */
export function PermissionsDialog({ project, member, current, onClose, returnFocus }: {
  project: Project; member: SpaceMemberDto; current: AidlcMemberPermissionsDto; onClose: () => void; returnFocus: () => void;
}) {
  const t = useT();
  const save = useSetMemberPermissions(project.space);
  const [canRequest, setCanRequest] = useState(current.canRequest);
  const [canApproveOwn, setCanApproveOwn] = useState(current.canApproveOwn);
  const { busy, error, run } = useRun(onClose);
  const rows = [
    { key: "canRequest", on: canRequest, set: setCanRequest },
    { key: "canApproveOwn", on: canApproveOwn, set: setCanApproveOwn },
  ] as const;
  return (
    <FormDialog title={t("members.permsTitle", { name: member.name })} description={t("members.permsText")} busy={busy} error={error}
      submit={t("members.savePerms")} onClose={onClose} returnFocus={returnFocus}
      onSubmit={() => {
        const body = permissionsBody(current, { canRequest, canApproveOwn });
        if (!body) { onClose(); return; }
        void run(async () => {
          await save(member.userId, body);
          toast(t("members.permsSaved", { name: member.name }));
        });
      }}>
      <ul className="m-0 grid list-none gap-3 p-0">
        {rows.map((r) => (
          <li key={r.key} className="flex items-start justify-between gap-4">
            <span className="grid gap-0.5">
              <span className="text-body-sm font-medium text-fg">{t(`members.col.${r.key}`)}</span>
              <span id={`aidlc-perm-${r.key}`} className="text-body-sm text-fg-2">{t(`members.${r.key}Help`)}</span>
            </span>
            <Switch checked={r.on} onChange={r.set} label={t(`members.col.${r.key}`)} describedBy={`aidlc-perm-${r.key}`} />
          </li>
        ))}
      </ul>
    </FormDialog>
  );
}

/** Mark me away: the period in the viewer's own time, and for each of their AI-DLC roles who takes it (or nobody). */
export function AwayDialog({ project, me, roles, onClose, returnFocus }: { project: Project; me: string; roles: readonly ProjectRole[]; onClose: () => void; returnFocus: () => void }) {
  const t = useT();
  const qc = useQueryClient();
  const actions = useAidlcAwayActions(project.space);
  const [start, setStart] = useState("");
  const [end, setEnd] = useState("");
  const [lends, setLends] = useState<Partial<Record<ProjectRole, ComboOption | null>>>({});
  const [tried, setTried] = useState(false);
  const { busy, error, run } = useRun(onClose);
  const body = awayBody(start, end, Object.fromEntries(Object.entries(lends).map(([r, o]) => [r, o?.value ?? ""])));
  const loadOptions = useCallback(async (q: string, signal: AbortSignal) => {
    const { key, url } = spaceMemberSearch(project.space, q);
    const page = await qc.fetchQuery({ queryKey: key, queryFn: () => api<Page<SpaceMemberDto>>(url, { signal }) });
    return page.items.filter((m) => m.userId !== me && m.active).map((m) => ({ value: m.userId, label: m.name, description: m.username }));
  }, [qc, project.space, me]);
  return (
    <FormDialog title={t("away.dialogTitle")} description={t("away.dialogText")} busy={busy} error={error} submit={t("away.mark")}
      onClose={onClose} returnFocus={returnFocus}
      onSubmit={() => {
        if ("problem" in body) { setTried(true); return; }
        void run(async () => { await actions.mark(body); toast(t("away.saved")); });
      }}>
      <div className="grid gap-3 sm:grid-cols-2">
        <Field id="aidlc-away-start" label={t("away.from")} required>
          <Input id="aidlc-away-start" type="datetime-local" value={start} onChange={(e) => setStart(e.target.value)} aria-invalid={tried && "problem" in body ? true : undefined} />
        </Field>
        <Field id="aidlc-away-end" label={t("away.until")} required>
          <Input id="aidlc-away-end" type="datetime-local" value={end} onChange={(e) => setEnd(e.target.value)} aria-invalid={tried && "problem" in body ? true : undefined} />
        </Field>
      </div>
      {tried && "problem" in body && <p role="alert" className={ERROR}>{t("away.periodProblem")}</p>}
      {roles.length === 0 ? <p className="m-0 text-body-sm text-fg-2">{t("away.noRoles")}</p> : roles.map((r) => (
        <Field key={r} id={`aidlc-away-${r}`} label={t("away.lendTo", { role: t(`projectRole.${r}`) })}>
          <Combobox id={`aidlc-away-${r}`} label={t("away.lendTo", { role: t(`projectRole.${r}`) })} placeholder={t("away.keep")}
            value={lends[r] ?? null} onChange={(o) => setLends((x) => ({ ...x, [r]: o }))} loadOptions={loadOptions} emptyText={t("members.noPerson")} />
        </Field>
      ))}
    </FormDialog>
  );
}
