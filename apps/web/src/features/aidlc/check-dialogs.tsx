"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { useId, useRef, useState } from "react";
import { CHECK_MAX, FINDING_KINDS, type FindingKind } from "@starterkit/shared/aidlc/security-check";
import type { FixFindingsDto, SecurityCheckDto, SecurityFindingDto } from "@starterkit/shared/contracts/aidlc-security";
import { Checkbox, Field } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Input } from "@starterkit/ui/ui/input";
import { toast } from "@starterkit/ui/ui/toast";
import { api, errorText } from "@/lib/client/api";
import { withFrom } from "@/lib/shared/back-list";
import { AIDLC_KEY } from "@/lib/shared/queries";
import { checkHref } from "./checks-list";
import { targetOf } from "./checks-model";
import { LEVEL_DOT } from "./components/check-level";
import { useT } from "./i18n/lang";
import { useGiveBack } from "./use-give-back";

const FRAME = "max-h-[calc(100dvh-2rem)] grid-rows-[minmax(0,1fr)] sm:max-w-140";

/**
 * Check security (PRD 19.9): one field takes a project, a GitHub address or a folder, and three ticks say what to look for.
 * `from`: the same thing again, whose field is then fixed. The server reads the address again and refuses in words.
 */
export function CheckStartDialog({ projects = [], initial = null, from, onClose }: { projects?: readonly { id: string; name: string }[]; initial?: string | null; from?: SecurityCheckDto; onClose: () => void }) {
  const t = useT(), id = useId(), router = useRouter(), qc = useQueryClient(), giveBack = useGiveBack();
  const [what, setWhat] = useState(() => (from ? (from.target.kind === "project" ? from.name : from.target.location) : projects.find((p) => p.id === initial)?.name ?? ""));
  const [kinds, setKinds] = useState<readonly FindingKind[]>(from?.kinds ?? FINDING_KINDS);
  const [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null);
  const target = targetOf(what, projects), bad = from ? null : !what.trim() ? t("checks.new.needWhat") : target ? null : t("checks.new.unknown");
  const toggle = (k: FindingKind) => setKinds(FINDING_KINDS.filter((x) => (x === k ? !kinds.includes(k) : kinds.includes(x))));

  async function send() {
    if (busy) return;
    setTried(true);
    if (bad) return field.current?.focus();
    if (!kinds.length) return;
    setBusy(true); setError(null);
    try {
      const made = await api<SecurityCheckDto>(from ? `/api/aidlc/security-checks/${encodeURIComponent(from.id)}/again` : "/api/aidlc/security-checks", {
        method: "POST", body: JSON.stringify({ ...(from ? {} : target), kinds, language: t.lang }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      onClose();
      router.push(checkHref(made.id));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className={FRAME} onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t(from ? "checks.again" : "checks.start")}</DialogTitle>
            <DialogDescription>{t("checks.new.lead")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-5">
            <Field id={`${id}-what`} label={t("checks.new.what")} required={!from} error={tried ? bad : null}>
              <Input ref={field} id={`${id}-what`} list={from ? undefined : `${id}-list`} value={what} readOnly={!!from || busy} maxLength={500} autoComplete="off" placeholder={t("checks.new.example")}
                onChange={(e) => { setWhat(e.target.value); setError(null); }} />
            </Field>
            {!from && <datalist id={`${id}-list`}>{projects.map((p) => <option key={p.id} value={p.name} />)}</datalist>}
            <fieldset className="m-0 grid gap-2.5 border-0 p-0">
              <legend className="mb-2.5 p-0 text-label text-fg">{t("checks.new.kinds")}</legend>
              {FINDING_KINDS.map((k) => (
                <span key={k} className="flex items-start gap-2 text-body-sm text-fg">
                  <Checkbox checked={kinds.includes(k)} onToggle={() => { if (!busy) toggle(k); }} label={`${t(`checks.kind.${k}`)}: ${t(`checks.kindHint.${k}`)}`} />
                  <span aria-hidden="true" className="grid cursor-pointer gap-0.5 pt-1" onClick={() => { if (!busy) toggle(k); }}>
                    {t(`checks.kind.${k}`)}
                    <span className="text-caption text-fg-3">{t(`checks.kindHint.${k}`)}</span>
                  </span>
                </span>
              ))}
              {!kinds.length && <p role="alert" className="m-0 text-body-sm text-down-ink">{t("checks.new.needKind")}</p>}
            </fieldset>
            {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t("dialog.cancel")}</Button>
            <Button type="submit" variant="create-solid" pending={busy}>{t("checks.new.go")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

/** Fix selected (K-4): the ticked findings become one request, which waits for its plan's approval like any other. */
export function CheckFixDialog({ check, chosen, onClose }: { check: SecurityCheckDto; chosen: readonly SecurityFindingDto[]; onClose: () => void }) {
  const t = useT(), id = useId(), router = useRouter(), qc = useQueryClient(), giveBack = useGiveBack();
  const own = check.target.kind === "project";
  const [name, setName] = useState(own ? "" : check.name), [tried, setTried] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState<string | null>(null);
  const field = useRef<HTMLInputElement>(null), bad = !own && !name.trim() ? t("checks.ask.needName") : null;

  async function send() {
    if (busy) return;
    setTried(true);
    if (bad) return field.current?.focus();
    setBusy(true); setError(null);
    try {
      const made = await api<FixFindingsDto>(`/api/aidlc/security-checks/${encodeURIComponent(check.id)}/fix`, {
        method: "POST", body: JSON.stringify({ findings: chosen.map((f) => f.id), ...(own ? {} : { projectName: name.trim() }) }),
      });
      await qc.invalidateQueries({ queryKey: AIDLC_KEY });
      toast.success(t("checks.ask.sent", { n: made.number }));
      onClose();
      router.push(withFrom(`/aidlc/requests/${encodeURIComponent(made.runId)}`, "security"));
    } catch (e) {
      setError(errorText(e));
      setBusy(false);
    }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} className={FRAME} onCloseAutoFocus={giveBack}>
        <form noValidate className="flex min-h-0 flex-col" onSubmit={(e) => { e.preventDefault(); void send(); }}>
          <DialogHeader className="shrink-0">
            <DialogTitle>{t("checks.ask.title", { n: chosen.length })}</DialogTitle>
            <DialogDescription>{t("checks.ask.lead")}</DialogDescription>
          </DialogHeader>
          <DialogBody className="grid gap-5">
            <ul className="m-0 grid list-none gap-2 p-0">
              {chosen.map((f) => <li key={f.id} className="flex items-start gap-2 text-body-sm text-fg"><span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", LEVEL_DOT[f.level])} />{f.title}</li>)}
            </ul>
            {!own && (
              <Field id={`${id}-name`} label={t("checks.ask.name")} required note={t("checks.ask.nameNote")} error={tried ? bad : null}>
                <Input ref={field} id={`${id}-name`} value={name} readOnly={busy} maxLength={CHECK_MAX.name} onChange={(e) => { setName(e.target.value); setError(null); }} />
              </Field>
            )}
            {error && <p role="alert" className="m-0 text-body-sm text-down-ink">{error}</p>}
          </DialogBody>
          <DialogFooter className="shrink-0">
            <Button type="button" variant="ghost" disabled={busy} onClick={onClose}>{t("dialog.cancel")}</Button>
            <Button type="submit" pending={busy}>{t("checks.ask.go")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
