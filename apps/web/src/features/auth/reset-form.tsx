"use client";

import Link from "next/link";
import { type FormEvent, useState } from "react";
import { Notice, PasswordChecks } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { PasswordInput } from "@starterkit/ui/ui/password-input";
import { api } from "@/lib/client/api";
import { PASSWORD_MIN as MIN, passwordChecks } from "@/lib/shared/password";
import { AuthCard, FormError } from "./auth-card";
import { authErrorText, useAuthT } from "./auth-text";

/** Set a new password from a reset link (`token` from the URL). */
export function ResetForm({ token }: { token: string | null }) {
  const t = useAuthT();
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [field, setField] = useState<{ id: "password" | "confirm"; message: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    const invalid = password.length < MIN ? { id: "password" as const, message: t("reset.short", { min: MIN }) }
      : confirm !== password ? { id: "confirm" as const, message: t("reset.mismatch") } : null;
    if (invalid) {
      setField(invalid);
      document.getElementById(invalid.id)?.focus(); // the message under it is role=alert and is announced too
      return;
    }
    setField(null);
    setBusy(true);
    try {
      await api("/api/auth/reset", { method: "POST", body: JSON.stringify({ token, password }) });
      setDone(true);
    } catch (err) {
      setError(authErrorText(t, err, "error.link"));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <AuthCard title={t("reset.title")}>
        <FormError id="reset-error" message={t("reset.incomplete")} />
        <Link href="/forgot-password" className="text-label text-primary-ink underline underline-offset-4 hover:decoration-2">{t("reset.newLink")}</Link>
      </AuthCard>
    );
  }
  if (done) {
    return (
      <AuthCard title={t("reset.doneTitle")}>
        <Notice tone="success" live toneLabel={t("notice.success")}>{t("reset.done")}</Notice>
        <Link href="/login" className="text-label text-primary-ink underline underline-offset-4 hover:decoration-2">{t("signIn")}</Link>
      </AuthCard>
    );
  }
  const left = MIN - password.length;
  const checks = passwordChecks(password, confirm).map((c, i) => ({
    met: c.met, label: i ? t("reset.checkMatch") : left > 0 && password ? t("reset.checkLeft", { min: MIN, left }) : t("reset.checkLength", { min: MIN }),
  }));
  const fieldError = (id: "password" | "confirm") =>
    field?.id === id ? <span id={`${id}-error`} role="alert" className="text-caption text-down-ink">{field.message}</span> : null;
  return (
    <AuthCard title={t("reset.title")} description={t("reset.intro")}>
      <form onSubmit={submit} noValidate className="grid gap-4">
        <div className="grid gap-1.5">
          <label htmlFor="password" className="text-label text-fg">{t("reset.new")}</label>
          <PasswordInput id="password" showLabel={t("password.show")} capsNote={t("password.caps")} className="h-10" autoComplete="new-password" autoFocus required value={password}
            onChange={(e) => setPassword(e.target.value)} aria-invalid={field?.id === "password" ? true : undefined}
            aria-describedby={field?.id === "password" ? "password-error reset-checks" : "reset-checks"} />
          {fieldError("password")}
          <PasswordChecks id="reset-checks" checks={checks} doneLabel={t("reset.checkDone")} openLabel={t("reset.checkOpen")} />
        </div>
        <div className="grid gap-1.5">
          <label htmlFor="confirm" className="text-label text-fg">{t("reset.confirm")}</label>
          <PasswordInput id="confirm" showLabel={t("password.show")} capsNote={t("password.caps")} className="h-10" autoComplete="new-password" required value={confirm}
            onChange={(e) => setConfirm(e.target.value)} aria-invalid={field?.id === "confirm" ? true : undefined}
            aria-describedby={field?.id === "confirm" ? "confirm-error reset-checks" : "reset-checks"} />
          {fieldError("confirm")}
        </div>
        {error && <FormError id="reset-error" message={error} />}
        <Button type="submit" size="lg" className="h-10 w-full" disabled={busy}>
          {busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("reset.submit")}
        </Button>
      </form>
      {error && <Link href="/forgot-password" className="text-label text-primary-ink underline underline-offset-4 hover:decoration-2">{t("reset.newLink")}</Link>}
    </AuthCard>
  );
}
