"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useEffect, useState } from "react";
import { ActionMenu, Avatar, CategoryChip, InputAffix } from "@starterkit/ui/ds";
import { Button, buttonVariants } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SecureIcon, SpinnerIcon } from "@starterkit/ui/ui/icons";
import { PasswordInput } from "@starterkit/ui/ui/password-input";
import { api } from "@/lib/client/api";
import { loginIdentifierBadge } from "@starterkit/shared/login-identifier";
import type { LoginResult, TrustedAccountDto } from "@starterkit/shared/contracts/auth";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import type { ConnectionProvider } from "@starterkit/shared/contracts/me";
import { AuthCard, FormError } from "./auth-card";
import { authErrorText, useAuthT } from "./auth-text";
import { EnteringScreen, useEnter } from "./entering";
import { shownProviders } from "./login-providers";


/** `POST /api/auth/device`: a challenge for a trusted account (`next`), or the password is needed. */
type DeviceAnswer = { next: string; password?: undefined } | { password: true; next?: undefined };

/**
 * On a browser that trusts accounts (docs/standards/sign-in-trusted-device.md) the first screen lists them: one press
 * continues to the one-time code, "Use another account" opens the form. Typing a remembered login in the form makes the
 * password optional.
 *
 * Sign in with email or username + password (or LDAP directory password), or a connected Google / Apple account
 * (`providers`: only the ones the server has set up are shown, PRD 0.67; with none, no "or" either). `error`: a
 * message to show first (a provider sign-in that came back failed); its `?error=` is then dropped from the URL.
 */
export function LoginForm({ next, providers, accounts: initialAccounts = [], error: initialError = null }: {
  next: string; providers: Record<ConnectionProvider, boolean>; accounts?: TrustedAccountDto[]; error?: string | null;
}) {
  const t = useAuthT();
  const router = useRouter();
  const { entering, enter } = useEnter();
  const [accounts, setAccounts] = useState(initialAccounts);
  const [another, setAnother] = useState(false);
  const [forgetting, setForgetting] = useState<TrustedAccountDto | null>(null);
  const [login, setLogin] = useState("");
  const remembered = accounts.some((a) => a.login.toLowerCase() === login.trim().toLowerCase());
  const badge = loginIdentifierBadge(login);
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(initialError);
  const [busy, setBusy] = useState(false);
  const back = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  // Shown once: the `?error=` goes from the URL (no new history entry), so a reload doesn't repeat it.
  useEffect(() => {
    if (initialError) router.replace(`/login${back}`, { scroll: false });
  }, [initialError, back, router]);

  /** The short flow: this browser's trust instead of the password; false when the password is needed after all. */
  async function viaDevice(who: string): Promise<boolean> {
    const r = await api<DeviceAnswer>("/api/auth/device", { method: "POST", body: JSON.stringify({ login: who, next }) });
    if (r.password) return false;
    enter(r.next);
    return true;
  }

  async function pick(a: TrustedAccountDto) {
    setBusy(true);
    setError(null);
    try {
      if (await viaDevice(a.login)) return;
      // the trust ended meanwhile: the full flow for this account
      setAccounts(accounts.filter((x) => x.slot !== a.slot));
      setAnother(true);
      setLogin(a.login);
      setError(t("login.untrusted"));
    } catch (err) {
      setError(authErrorText(t, err));
    }
    setBusy(false);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      if (remembered && !password) {
        if (await viaDevice(login)) return;
        setError(t("login.untrusted"));
        setBusy(false);
        return;
      }
      const r = await api<LoginResult>("/api/auth/login", { method: "POST", body: JSON.stringify({ method: "auto", login, password, next }) });
      enter(r.next);
    } catch (err) {
      setError(authErrorText(t, err));
      setBusy(false);
    }
  }

  const errId = "login-error";
  const described = error ? { "aria-describedby": errId } : {};
  if (accounts.length && !another) {
    return (
      <AuthCard title={t("signIn")} description={t("login.trustedIntro")}>
        <EnteringScreen on={entering} />
        <ul className="grid gap-2" aria-label={t("login.trustedList")}>
          {accounts.map((a) => (
            <li key={a.slot} className="flex items-center gap-1 rounded-md border border-line bg-card pr-1">
              <button type="button" disabled={busy} aria-busy={busy || undefined} onClick={() => void pick(a)}
                className="press-feedback flex min-w-0 flex-1 items-center gap-3 rounded-md px-3 py-2.5 text-left outline-none hover:bg-tray focus-visible:outline-2 focus-visible:outline-solid focus-visible:outline-offset-1 focus-visible:outline-primary disabled:opacity-60">
                <Avatar name={a.name} seed={a.login} size={32} />
                <span className="grid min-w-0">
                  <span className="truncate text-body text-fg">{a.name}</span>
                  <span className="truncate font-mono text-mono text-fg-3">{a.login}</span>
                </span>
              </button>
              <ActionMenu lang={t.lang} label={t("login.actionsFor", { name: a.name })} actions={[{ id: "forget", label: t("login.forget"), destructive: true, onSelect: () => setForgetting(a) }]} />
            </li>
          ))}
        </ul>
        {error && <FormError id={errId} message={error} />}
        <Button type="button" variant="secondary" size="lg" className="h-10 w-full" onClick={() => { setAnother(true); setError(null); }}>{t("login.another")}</Button>
        <p className="flex items-center gap-1.5 border-t border-line pt-4 text-caption text-fg-3">
          <Icon icon={SecureIcon} className="size-3.5 shrink-0" />{t("logged")}
        </p>
        {forgetting && <LazyConfirmActionDialog lang={t.lang} open onOpenChange={(o) => { if (!o) setForgetting(null); }} auditFields={false} reasons={[]}
          impactLabel={t("dialog.impact")} cancelLabel={t("dialog.cancel")} closeLabel={t("dialog.close")} title={t("login.forgetTitle")} description={`${forgetting.name} · ${forgetting.login}`}
          impact={[t("login.forgetImpact")]} actionLabel={t("login.forgetAction")} destructive
          onConfirm={async () => {
            try { await api("/api/auth/device/forget", { method: "POST", body: JSON.stringify({ slot: forgetting!.slot, login: forgetting!.login }) }); }
            catch (err) { throw new Error(authErrorText(t, err), { cause: err }); }
            setAccounts(accounts.filter((x) => x.slot !== forgetting!.slot));
          }} />}
      </AuthCard>
    );
  }
  return (
    <AuthCard title={t("signIn")} description={t("login.intro")}>
      <EnteringScreen on={entering} />
      <form onSubmit={submit} className="grid gap-4">
        <div className="grid gap-1.5">
          <label htmlFor="login" className="text-label text-fg">{t("login.identifier")}</label>
          <InputAffix id="login" name="login" className="h-10" autoComplete="username" autoCapitalize="none" spellCheck={false} autoFocus required maxLength={254} value={login} onChange={(e) => { setLogin(e.target.value); setError(null); }} suffix={badge ? <CategoryChip key={badge} label={badge} slot="neutral" className="animate-swap" /> : undefined} {...described} />
        </div>
        <div className="grid gap-1.5">
          <div className="flex items-baseline">
            <label htmlFor="password" className="text-label text-fg">{t("login.password")}</label>
            <Link href="/forgot-password" className="ml-auto text-label text-primary-ink underline underline-offset-4 hover:decoration-2">{t("login.forgot")}</Link>
          </div>
          {remembered && <span className="text-caption text-fg-3">{t("login.remembered")}</span>}
          <PasswordInput id="password" showLabel={t("password.show")} capsNote={t("password.caps")} className="h-10 pointer-coarse:h-12" autoComplete="current-password" required={!remembered} value={password} onChange={(e) => setPassword(e.target.value)} {...described} />
        </div>
        {error && <FormError id={errId} message={error} />}
        <Button type="submit" size="lg" className="h-10 w-full" disabled={busy} aria-busy={busy || undefined}>
          {busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{remembered && !password ? t("login.continue") : t("signIn")}
        </Button>
      </form>
      {accounts.length > 0 && (
        <Button type="button" variant="link" className="justify-self-start px-0" onClick={() => { setAnother(false); setError(null); }}>{t("login.chooseTrusted")}</Button>
      )}
      {shownProviders(providers).length > 0 && (
        <div className="grid gap-2">
          <p className="flex items-center gap-3 text-caption text-fg-3 before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line">{t("login.or")}</p>
          {shownProviders(providers).map((p) => (
            <a key={p.id} href={`/api/auth/oauth/${p.id}${back}`} className={buttonVariants({ variant: "secondary", size: "lg", className: "h-10 w-full" })}>
              {t("login.with", { provider: p.label })}
            </a>
          ))}
        </div>
      )}
      <p className="flex items-center gap-1.5 border-t border-line pt-4 text-caption text-fg-3">
        <Icon icon={SecureIcon} className="size-3.5 shrink-0" />{t("logged")}
      </p>
    </AuthCard>
  );
}
