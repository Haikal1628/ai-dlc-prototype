"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { type ReactNode, useMemo, useState } from "react";
import {
  BlockedButton, ErrorSummary, Failure, Field, FormFooter, FormSection, Notice, Panel, PasswordChecks, RadioGroup, RequiredNote, useForm,
} from "@starterkit/ui/ds";
import { copyText } from "@starterkit/ui/lib/clipboard";
import { rules, type Schema } from "@starterkit/ui/lib/validate";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { Input } from "@starterkit/ui/ui/input";
import { PasswordInput } from "@starterkit/ui/ui/password-input";
import { Reveal, useDelayedFlag } from "@starterkit/ui/motion";
import { Skeleton } from "@starterkit/ui/ui/skeleton";
import { Switch } from "@starterkit/ui/ui/switch";
import { toast } from "@starterkit/ui/ui/toast";
import { DetailNotFound } from "@/components/detail-not-found";
import { LoadingShape } from "@/components/route-skeleton";
import { PageHeader } from "@/components/shell/page-header";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText, isNotFound } from "@/lib/client/api";
import { useAuth } from "@/lib/client/auth-context";
import type { UserDetailDto, UserDto } from "@starterkit/shared/contracts/users";
import { BRAND } from "@starterkit/shared/brand";
import { rankBlock, USERS_KEY, useRoleNames, useUserDetail } from "./use-users";
import { useAfterMembershipChange } from "@/lib/client/use-after-membership-change";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { useDebounced } from "@/lib/client/use-debounced";
import { useLeaveGuard } from "@/lib/client/use-leave-guard";
import { generatePassword, PASSWORD_MIN, passwordChecks } from "@/lib/shared/password";
import { ADMIN_ROLE, mayGiveAdmin, withAdmin } from "./admin-role";
import { type ProjectJoin, ProjectPick } from "./project-pick";
import { EDIT_USER_SHAPE } from "./shapes";
import { useScreenT, type ScreenT } from "@/components/screen-words";
import { USER_FORM_WORDS } from "@/lib/shared/words/user-words";
import { signInMethod, signInText } from "@/lib/shared/user-status";

const CHECK = "size-4 cursor-pointer accent-primary";

/** The starter kit's Edit user (English only); the product's gives no roles but Admin (PRD decision 31), in its language. */
const EDIT_STARTER = { title: "Edit user", description: "Change name, sign-in names, roles or status." };


/** /users/new: the page header and an empty form. */
export function CreateUser() {
  const t = useScreenT(USER_FORM_WORDS);
  return <div className="grid gap-section"><PageHeader title={t("form.newTitle")} description={t("form.newText")} /><UserForm /></div>;
}

/** A Superadmin is shown in the product's form, never given or taken there (PRD decision 31). */
const SUPERADMIN = "Superadmin";

type Method = "" | "password" | "invite" | "directory";
type Values = { name: string; username: string; email: string; method: Method; password: string };
const schemaOf = (t: ScreenT<keyof typeof USER_FORM_WORDS>): Schema<Values> => ({
  name: [rules.required(t("form.nameRequired")), rules.maxLength(100, t("form.tooLong", { n: 100 }))],
  username: [rules.required(t("form.usernameRequired")), rules.pattern(/^[a-zA-Z0-9._-]{3,32}$/, t("form.usernamePattern"))],
  email: [rules.required(t("form.emailRequired")), rules.email(t("form.emailInvalid")), rules.maxLength(254, t("form.tooLong", { n: 254 }))],
  // Only a new user signing in with a password has one here ("" on edit).
  password: [(v, x) => (x.method !== "password" ? null : !v ? t("form.passwordRequired") : String(v).length < PASSWORD_MIN ? t("form.passwordShort", { n: PASSWORD_MIN }) : null)],
});

/**
 * Create (no `user`) or edit one user, in sections (FormSection): profile, access, and for a new user the first
 * sign-in. LDAP users have no password or invite; the LDAP choice is fixed after creation.
 */
function UserForm({ user, projectRoles }: { user?: UserDetailDto; projectRoles?: ReactNode }) {
  const router = useRouter();
  const qc = useQueryClient();
  const { user: me, grantablePermissions, starter } = useAuth();
  const t = useScreenT(USER_FORM_WORDS);
  const schema = useMemo(() => schemaOf(t), [t]);
  const labels = { name: t("form.name"), username: t("form.username"), email: t("form.email"), password: t("form.password") };
  const [roleText, setRoleText] = useState("");
  const roleTerm = useDebounced(roleText.trim());
  // The product lists no roles: Access is the Admin switch alone (its other roles go back unchanged).
  const roleNames = useRoleNames(roleTerm, 1, starter);
  const f = useForm<Values>({
    initial: { name: user?.name ?? "", username: user?.username ?? "", email: user?.email ?? "", method: user ? "" : "password", password: "" },
    schema, idPrefix: "u",
  });
  // A new person starts with Viewer in the starter kit; in the product with no role (Admin off).
  const firstRoles = user?.roles ?? (starter ? ["Viewer"] : []);
  const [roles, setRoles] = useState<string[]>(firstRoles);
  const [isActive, setActive] = useState(user?.isActive ?? true);
  // The product's new person may join a project at once; an Admin needs none, they have every project.
  const [picked, setJoin] = useState<ProjectJoin | null>(null);
  const join = roles.includes(ADMIN_ROLE) ? null : picked;
  const memberChanged = useAfterMembershipChange();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const self = !!user && user.id === me.id;
  const { method } = f.values;
  // Same rank rule as the list and detail: fields stay readable, nothing can be changed or saved.
  const blocked = user ? rankBlock(user, grantablePermissions, t) : null;
  // More roles than one page: type to search; the roles already picked stay listed first.
  const searchable = roleNames.more || roleTerm !== "";
  const shownRoles = searchable ? [...new Set([...roles, ...roleNames.names])] : roleNames.names;
  const toggleRole = (r: string) => setRoles((cur) => (cur.includes(r) ? cur.filter((x) => x !== r) : [...cur, r]));
  // Typed but not saved: a link click asks first (while saving, the form navigates away itself).
  const startRoles = firstRoles;
  const dirty = f.values.name !== (user?.name ?? "") || f.values.username !== (user?.username ?? "") || f.values.email !== (user?.email ?? "")
    || f.values.password !== "" || isActive !== (user?.isActive ?? true) || method !== (user ? "" : "password")
    || !!join || roles.length !== startRoles.length || roles.some((r) => !startRoles.includes(r));
  const guard = useLeaveGuard(dirty && !busy);

  const save = f.submit(async (v) => {
    if (blocked) return;
    setBusy(true);
    setError(null);
    const profile = { name: v.name.trim(), username: v.username.trim(), email: v.email.trim() };
    try {
      let id = user?.id;
      if (user) {
        await api(`/api/users/${user.id}`, { method: "PATCH", body: JSON.stringify({ ...profile, ...(self ? {} : { roles, isActive }) }) });
        toast(t("form.saved", { name: profile.name }));
      } else {
        const isLdap = v.method === "directory";
        const body = { ...profile, roles, isActive, isLdap, ...(isLdap ? {} : v.method === "invite" ? { invite: true } : { password: v.password }) };
        const created = await api<UserDto>("/api/users", { method: "POST", body: JSON.stringify(body) });
        id = created.id;
        // The account stands whatever the project answers: a refusal says where to add them, it never sends the form again.
        const refused = join && await api(`/api/spaces/${encodeURIComponent(join.space)}/members/${encodeURIComponent(id)}`, { method: "PUT", body: JSON.stringify({ roles: [join.role] }) })
          .then(() => null, (e: unknown) => errorText(e));
        const names = { name: created.name, project: join?.name ?? "" };
        if (refused) toast.error(t("form.addFailed", names), { description: refused });
        else toast(t(join ? "form.createdIn" : "form.created", names), { description: v.method === "invite" ? t("form.inviteNote") : undefined });
        if (join && !refused) await Promise.all([memberChanged(), qc.invalidateQueries({ queryKey: AIDLC_KEY })]);
      }
      await qc.invalidateQueries({ queryKey: USERS_KEY });
      router.push(`/users/${id}`);
      // Your own name and email also show in the account menu, which the server layout renders.
      if (self) router.refresh();
    } catch (err) {
      setError(errorText(err));
      setBusy(false);
    }
  });

  return (
    <Panel bodyClassName="md:p-6">
      {blocked && <div className="mb-4"><Notice>{blocked}</Notice></div>}
      <form noValidate onSubmit={save} aria-label={user ? t("user.edit") : t("form.newTitle")}>
        <fieldset disabled={!!blocked} className="contents">
          {f.submitted && <div className="mb-6"><ErrorSummary errors={f.shown} idPrefix="u" labels={labels} /></div>}
          <RequiredNote className="mb-6" />
          <FormSection title={t("form.profile")} description={t("form.profileText")}>
            <Field id={f.id("name")} label={labels.name} required error={f.error("name")}><Input {...f.text("name")} autoComplete="off" /></Field>
            <Field id={f.id("username")} label={labels.username} required note={t("form.usernameNote")} error={f.error("username")}>
              <Input {...f.text("username")} autoComplete="off" spellCheck={false} autoCapitalize="none" className="font-mono" />
            </Field>
            <Field id={f.id("email")} label={labels.email} required error={f.error("email")}>
              <Input {...f.text("email")} type="email" autoComplete="off" spellCheck={false} autoCapitalize="none" />
            </Field>
          </FormSection>
          {starter ? <FormSection title="Access" description="Roles decide what the user can open and change. An inactive user can't sign in.">
            <fieldset className="grid gap-2">
              <legend className="mb-1.5 text-label text-fg">Roles</legend>
              {searchable && !self && (
                <Input aria-label="Search roles" type="search" value={roleText} onChange={(e) => setRoleText(e.target.value)} placeholder="Search role name" autoComplete="off" className="w-full max-w-64" />
              )}
              <Reveal loading={roleNames.query.isPending} skeleton={<Skeleton className="h-5 w-40" />}>
                {roleNames.query.error && !roleNames.query.data ? <Failure title="Couldn't load roles" error={roleNames.query.error} source={BRAND.name} onRetry={() => void roleNames.query.refetch()} /> : (
                  <div className="grid gap-2">
                    {shownRoles.map((r) => (
                      <label key={r} className="flex min-h-8 items-center gap-2 text-body text-fg pointer-coarse:min-h-11">
                        <input type="checkbox" className={CHECK} checked={roles.includes(r)} disabled={self} onChange={() => toggleRole(r)} />{r}
                      </label>
                    ))}
                  </div>
                )}
              </Reveal>
              {self && <span className="text-caption text-fg-3">You can&apos;t change your own roles. Ask another administrator.</span>}
            </fieldset>
            <ActiveField self={self} isActive={isActive} onChange={(on) => { setActive(on); if (!on && method === "invite") f.set("method", "password"); }} />
          </FormSection> : <FormSection title={t("form.access")} description={t("form.accessText")}>
            <ProductAccess roles={roles} self={self} mayGive={mayGiveAdmin(me.roles)} onAdmin={(on) => setRoles((cur) => withAdmin(cur, on))} />
            {user ? projectRoles : !roles.includes(ADMIN_ROLE) && <ProjectPick value={picked} onChange={setJoin} />}
            <ActiveField self={self} isActive={isActive} onChange={(on) => { setActive(on); if (!on && method === "invite") f.set("method", "password"); }} />
          </FormSection>}

          {!user && (
            <FormSection title={t("form.firstSignIn")} description={t("form.firstSignInText")}>
              <RadioGroup name="u-method" legend={signInMethod(t)} required value={method} onChange={(m) => f.set("method", m)} options={[
                { value: "password", label: t("form.setPassword"), description: t("form.setPasswordText") },
                { value: "invite", label: t("form.invite"), disabled: !isActive,
                  description: isActive ? t("form.inviteText") : t("form.inviteInactive") },
                { value: "directory", label: signInText(true, t), description: t("form.directoryText") },
              ]} />
              {method === "password" && (
                <div className="grid gap-2">
                  <Field id={f.id("password")} label={labels.password} required error={f.error("password")}>
                    <PasswordInput {...f.text("password")} maxLength={128} autoComplete="new-password" aria-describedby="u-password-checks" showLabel={t("form.showPassword")} capsNote={t("form.caps")} />
                  </Field>
                  <PasswordChecks id="u-password-checks" checks={passwordChecks(f.values.password, undefined, { atLeast: t("form.atLeast"), more: t("form.more") })} />
                  {/* hand the password over: make one and copy it, without showing it on screen */}
                  <span className="flex flex-wrap gap-2">
                    <Button type="button" variant="secondary" size="sm" onClick={() => f.set("password", generatePassword())}>{t("form.generate")}</Button>
                    <BlockedButton type="button" variant="secondary" size="sm" reason={f.values.password ? null : t("form.copyFirst")}
                      onClick={async () => { if (await copyText(f.values.password)) toast(t("form.copied")); else toast.error(t("form.copyFailed")); }}>{t("form.copy")}</BlockedButton>
                  </span>
                </div>
              )}
            </FormSection>
          )}
        </fieldset>
        {error && <p role="alert" className="mb-4 text-body-sm text-down-ink">{error}</p>}
        <FormFooter className="md:-mx-6 md:-mb-6 md:px-6"
          primary={<BlockedButton type="submit" reason={blocked} pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{user ? t("form.save") : t("form.create")}</BlockedButton>}
          cancel={<Button type="button" variant="ghost" onClick={() => router.back()} disabled={busy}>{t("form.cancel")}</Button>} />
      </form>
      {guard.leaving && (
        <LazyConfirmActionDialog open onOpenChange={(o) => { if (!o) guard.stay(); }} auditFields={false} reasons={[]} destructive title={t("form.leaveTitle")}
          description={user ? t("form.leaveEdit", { name: user.name }) : t("form.leaveNew")}
          impact={[t("form.leaveImpact")]} actionLabel={t("form.leave")} onConfirm={async () => guard.leave()} />
      )}
    </Panel>
  );
}

/** Active: an inactive user can't sign in; never on yourself. */
function ActiveField({ self, isActive, onChange }: { self: boolean; isActive: boolean; onChange: (on: boolean) => void }) {
  const t = useScreenT(USER_FORM_WORDS);
  return (
    <label className="flex min-h-8 items-center gap-2 text-body text-fg pointer-coarse:min-h-11">
      <input type="checkbox" className={CHECK} checked={isActive} disabled={self} onChange={(e) => onChange(e.target.checked)} />{t("form.active")}
      {self && <span className="text-caption text-fg-3">{t("form.selfActive")}</span>}
    </label>
  );
}

/**
 * The product's Access (PRD decision 31): an "Admin" switch, saved with the form; a Superadmin reads as such, since this
 * form neither gives nor takes that role. The person's other roles are sent back as they are.
 */
function ProductAccess({ roles, self, mayGive, onAdmin }: { roles: readonly string[]; self: boolean; mayGive: boolean; onAdmin: (on: boolean) => void }) {
  const t = useScreenT(USER_FORM_WORDS);
  if (roles.includes(SUPERADMIN)) {
    return (
      <div className="grid gap-1">
        <span className="text-label text-fg">{t("user.appRole")}</span>
        <span className="text-body text-fg">{SUPERADMIN}</span>
        <span className="text-caption text-fg-3">{t("form.superText")}</span>
      </div>
    );
  }
  return (
    <div className="grid gap-1">
      <div className="flex items-start justify-between gap-4">
        <span className="grid gap-0.5">
          <span className="text-label text-fg">Admin</span>
          <span id="u-admin-text" className="text-caption text-fg-3">{t("form.adminText")}</span>
        </span>
        <Switch checked={roles.includes(ADMIN_ROLE)} label="Admin" describedBy={self || !mayGive ? "u-admin-text u-admin-why" : "u-admin-text"} disabled={self || !mayGive} onChange={onAdmin} />
      </div>
      {self ? <span id="u-admin-why" className="text-caption text-fg-3">{t("form.selfRoles")}</span>
        : !mayGive && <span id="u-admin-why" className="text-caption text-fg-3">{t("form.onlyAdmin")}</span>}
    </div>
  );
}

/** /users/[id]/edit: loads the user, then shows the form (keyed so it starts from the loaded values). */
export function EditUser({ id, projectRoles }: { id: string; projectRoles?: ReactNode }) {
  const q = useUserDetail(id);
  const t = useScreenT(USER_FORM_WORDS);
  const head = useAuth().starter ? EDIT_STARTER : { title: t("user.edit"), description: t("form.editText") };
  // No flash: the loading shape appears after 150 ms and then stays at least 300 ms (it holds its place hidden before).
  const skeleton = useDelayedFlag(!q.data && !q.error);
  if (isNotFound(q.error)) return <DetailNotFound title={head.title} noun={t("user.noun")} list={{ href: "/users", label: t("user.list") }} />;
  if (q.error && !q.data) return <div className="grid gap-section"><PageHeader {...head} /><Panel><Failure title={t("user.loadFailed")} error={q.error} source={BRAND.name} onRetry={() => void q.refetch()} /></Panel></div>;
  if (!q.data || skeleton) return <LoadingShape sections={EDIT_USER_SHAPE} shown={skeleton} />;
  return <div className="grid gap-section"><PageHeader {...head} trail={[{ label: q.data.name, href: `/users/${q.data.id}` }]} /><UserForm key={q.data.id} user={q.data} projectRoles={projectRoles} /></div>;
}
