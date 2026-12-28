"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { type ClipboardEvent, type FormEvent, useEffect, useId, useRef, useState } from "react";
import { DEPLOY_KEY_MAX, DEPLOY_KEY_MIN } from "@starterkit/shared/aidlc/deploy";
import type { AidlcProjectDto, DeployKeysDto } from "@starterkit/shared/contracts/aidlc";
import { ActionMenu, ErrorState, Field, Notice, Panel, StatusChip } from "@starterkit/ui/ds";
import { useKitT } from "@starterkit/ui/ds/kit-words";
import { Button } from "@starterkit/ui/ui/button";
import { Dialog, DialogBody, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@starterkit/ui/ui/dialog";
import { Icon } from "@starterkit/ui/ui/icon";
import { SpinnerIcon } from "@starterkit/ui/ui/icons";
import { PasswordInput } from "@starterkit/ui/ui/password-input";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { toast } from "@starterkit/ui/ui/toast";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { api, errorText } from "@/lib/client/api";
import { statusTone } from "@/lib/shared/categories";
import { AIDLC_KEY, aidlcDeployKeys } from "@/lib/shared/queries";
import { LazyShape } from "./components/lazy-shape";
import { agoText } from "./components/status-line";
import { dialogWords } from "./dialog-words";
import { useT } from "./i18n/lang";
import { useNow } from "./store";
import { useGiveBack } from "./use-give-back";

type Key = DeployKeysDto["keys"][number];

/**
 * The keys a release needs (kontrak G3 section 6), on the project's Settings: the deploy settings name them, an Admin
 * fills them in, and no page ever shows a value again. Saved at once, so they sit outside the rules' Save bar.
 */
export function DeployKeys({ space, project }: { space: string; project: AidlcProjectDto }) {
  const t = useT();
  const now = useNow();
  const qc = useQueryClient();
  const { key, url } = aidlcDeployKeys(space);
  const q = useQuery({ queryKey: key, queryFn: () => api<DeployKeysDto>(url) });
  const [filling, setFilling] = useState<Key | null>(null);
  const [removing, setRemoving] = useState<Key | null>(null);
  const d = q.data, loaded = !!d;
  // A link from a request that stopped (`#deploy-keys`) lands here once the panel, loaded on demand, has its content.
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => { if (loaded && location.hash === "#deploy-keys") box.current?.scrollIntoView({ block: "start" }); }, [loaded]);
  async function send(name: string, value: string | null) {
    qc.setQueryData(key, await api<DeployKeysDto>(url, { method: "PUT", body: JSON.stringify({ name, value }) }));
    toast.success(t(value === null ? "deployKeys.removed" : "deployKeys.saved", { name }));
    void qc.invalidateQueries({ queryKey: AIDLC_KEY });
  }
  const missing = d?.keys.some((k) => k.needed && !k.from) ?? false;
  const why = !d ? null : d.settings !== "ok" ? `deployKeys.settings.${d.settings}` as const : d.keys.some((k) => k.needed) ? null : "deployKeys.noneNeeded";
  const ours = project.liveApp?.ours ?? false;
  return (
    <div ref={box} id="deploy-keys" className="scroll-mt-24">
    <Panel size="roomy" title={t("deployKeys.title")} description={t("deployKeys.text")}>
      {!d ? q.error ? <ErrorState title={t("deployKeys.loadFailed")} cause={errorText(q.error)} onRetry={() => void q.refetch()} /> : <LazyShape h={96} /> : (
        <div className="grid gap-4">
          {d.waiting.length > 0 && (
            <Notice tone={missing || d.settings !== "ok" ? "warn" : "info"} live>
              {t(d.settings !== "ok" ? "deployKeys.waitingSettings" : missing ? "deployKeys.waitingMissing" : "deployKeys.waitingReady")}
              {d.waiting.map((x) => <span key={x.id}>{" "}<Link href={`/aidlc/requests/${x.id}`} className="font-medium underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("liveNow.request", { n: x.number })}</Link></span>)}
            </Notice>
          )}
          {why && <p className="m-0 max-w-prose text-body-sm text-fg-2">{t(why)}</p>}
          {d.keys.length > 0 && (
            <ul className="m-0 grid list-none divide-y divide-line p-0">
              {d.keys.map((k) => (
                <li key={k.name} data-key={k.name} className="flex items-center justify-between gap-6 py-3 first:pt-0 last:pb-0">
                  <div className="grid min-w-0 gap-0.5">
                    <span className="font-mono text-body-sm wrap-anywhere text-fg">{k.name}</span>
                    {k.from && <span className="text-body-sm text-fg-2">{k.from === "file" ? t("deployKeys.file") : t(k.byName ? "deployKeys.by" : "deployKeys.byNobody", { name: k.byName ?? "", ago: agoText(t, Math.max(0, (now || Date.parse(k.at!)) - Date.parse(k.at!))) })}</span>}
                    {!k.needed && <span className="text-body-sm text-fg-2">{t("deployKeys.old")}</span>}
                  </div>
                  <span className="flex shrink-0 items-center gap-3">
                    <StatusChip health={statusTone(k.from ? "set" : k.needed ? "warning" : "nothing")} label={t(k.from ? "deployKeys.set" : "deployKeys.notSet")} />
                    {d.mayEdit && <Button type="button" variant={k.from ? "edit" : "secondary"} size="sm" aria-label={t(k.from ? "deployKeys.replaceName" : "deployKeys.fillName", { name: k.name })} onClick={() => setFilling(k)}>{t(k.from ? "deployKeys.replace" : "deployKeys.fill")}</Button>}
                    {d.mayEdit && k.from === "app" && <ActionMenu label={t("deployKeys.actions", { name: k.name })} actions={[{ id: "remove", label: t("deployKeys.remove"), destructive: true, onSelect: () => setRemoving(k) }]} />}
                  </span>
                </li>
              ))}
            </ul>
          )}
          {!d.mayEdit && d.keys.length > 0 && !project.archived && <p className="m-0 text-body-sm text-fg-2">{t("deployKeys.adminOnly")}</p>}
        </div>
      )}
      {filling && <FillDialog k={filling} running={ours && !project.liveApp?.off} onClose={() => setFilling(null)} onSave={(v) => send(filling.name, v)} />}
      {removing && (
        <LazyConfirmActionDialog {...dialogWords(t)} open onOpenChange={(o) => { if (!o) setRemoving(null); }} auditFields={false} reasons={[]} destructive
          title={t("deployKeys.removeTitle", { name: removing.name })} description={t("deployKeys.removeText")}
          impact={[t(removing.needed ? "deployKeys.removeNeeded" : "deployKeys.removeOld"), ...(removing.needed && ours ? [t("deployKeys.removeLive")] : [])]}
          actionLabel={t("deployKeys.remove")} onConfirm={() => send(removing.name, null)} />
      )}
    </Panel>
    </div>
  );
}

/**
 * One value, hidden while it is typed. A password field drops the line breaks of what is pasted into it, which would break
 * a private key without a word, so a value with several lines moves to a field that keeps them.
 */
function FillDialog({ k, running, onClose, onSave }: { k: Key; running: boolean; onClose: () => void; onSave: (value: string) => Promise<void> }) {
  const t = useT();
  const kit = useKitT();
  const id = `${useId()}-value`;
  const giveBack = useGiveBack();
  const [value, setValue] = useState("");
  const [lines, setLines] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const refuse = (text: string) => { setError(text); document.getElementById(id)?.focus(); };
  const change = (v: string) => { setValue(v); setError(null); };
  function paste(e: ClipboardEvent<HTMLInputElement>) {
    const text = e.clipboardData.getData("text").replace(/\r\n?/g, "\n").trim();
    if (!text.includes("\n")) return;
    e.preventDefault();
    change(text);
    setLines(true);
  }
  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    const v = value.trim();
    if (v.length < DEPLOY_KEY_MIN) { refuse(t(v ? "deployKeys.short" : "deployKeys.empty", { min: DEPLOY_KEY_MIN })); return; }
    if (v.length > DEPLOY_KEY_MAX) { refuse(t("deployKeys.long", { max: DEPLOY_KEY_MAX })); return; }
    setBusy(true);
    setError(null);
    try { await onSave(v); onClose(); } catch (x) { setBusy(false); refuse(errorText(x)); }
  }
  return (
    <Dialog open onOpenChange={(o) => { if (!o && !busy) onClose(); }}>
      <DialogContent closeLabel={t("dialog.close")} onCloseAutoFocus={giveBack}>
        <form noValidate onSubmit={(e) => void submit(e)}>
          <DialogHeader>
            <DialogTitle>{t(k.from ? "deployKeys.replaceTitle" : "deployKeys.fillTitle", { name: k.name })}</DialogTitle>
            <DialogDescription>{t("deployKeys.fillText")}{k.from && running ? ` ${t("deployKeys.running")}` : ""}</DialogDescription>
          </DialogHeader>
          <DialogBody>
            <Field id={id} label={t("deployKeys.value")} required error={error ?? undefined} note={t(lines ? "deployKeys.linesNote" : "deployKeys.valueNote")}>
              {lines
                ? <Textarea id={id} rows={8} value={value} limit={DEPLOY_KEY_MAX} kit={kit} autoFocus readOnly={busy} autoComplete="off" spellCheck={false} className="font-mono" onChange={(e) => change(e.target.value)} />
                // "new-password": a browser fills its own saved password into a field that says "off".
                : <PasswordInput id={id} value={value} autoFocus readOnly={busy} autoComplete="new-password" showLabel={t("deployKeys.show")} capsNote={t("deployKeys.caps")} onPaste={paste} onChange={(e) => change(e.target.value)} />}
            </Field>
          </DialogBody>
          <DialogFooter>
            <Button type="button" variant="outline" onClick={onClose} disabled={busy}>{t("parts.cancel")}</Button>
            <Button type="submit" pending={busy}>{busy && <Icon icon={SpinnerIcon} className="motion-safe:animate-spin" />}{t("deployKeys.save")}</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
