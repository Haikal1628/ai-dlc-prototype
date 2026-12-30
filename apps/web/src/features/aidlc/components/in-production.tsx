"use client";
import Link from "next/link";
import { useId, useState } from "react";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { BlockedButton, Field, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExternalLinkIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { errorText } from "@/lib/client/api";
import { useT } from "../i18n/lang";
import { type LiveOffSeen, type LiveSeen, liveWords } from "../live-words";
import { productionHealth, releaseSha } from "../run-page";
import { useNow } from "../store";
import { LiveOffDialog } from "./live-off-dialog";
import { agoText } from "./status-line";

/**
 * A live run's release (kontrak G3 section 3, PRD 8.6 step 3): the version in production, when it last answered healthy
 * and its address, and Roll back, which an Owner or an Admin asks with a reason in a confirm dialog (the previous version
 * goes back, then its health is checked). Only the latest release may roll back: the API says which run is live instead.
 * `check`: how that version is doing now, as the worker last saw it; without one, the release's own check is all there is.
 * `off`: who turned it off. `onSwitch`: the viewer may turn it off, with a reason, or on again; the worker does it.
 * While the rollback runs, the panel says so and nothing can be pressed.
 */
export function InProduction({ run, check = null, off = null, onSwitch, keysHref, blocked, busy, problem, replacedBy = null, released = null, onRollback }: {
  run: RunState; check?: LiveSeen | null; off?: LiveOffSeen | null; onSwitch?: (on: boolean, reason: string) => Promise<unknown>; /** Where the project's deploy keys are. */ keysHref?: string; blocked: string | null; busy: boolean; problem: string | null;
  /** A newer release is in production now: this run's version is no longer live, and nothing here acts on production. */
  replacedBy?: number | null;
  /** The release command and the version it replaced (PRD 8.6), once the events are read. */
  released?: { command: string; before: string | null } | null;
  onRollback: (reason: string) => Promise<unknown>;
}) {
  const t = useT();
  const now = useNow();
  const id = useId();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const health = productionHealth(run), sha = releaseSha(run);
  const origin = health ? new URL(health.url).origin + "/" : null;
  const rolling = run.applying?.kind === "rollback";
  // A first release has no earlier version: the engine stops production instead (PRD 8.6).
  const first = released !== null && released.before === null;
  const seen = !rolling && replacedBy == null ? liveWords(t, check, now || (check?.at ?? off?.at ?? 0), off) : null;
  const [asking, setAsking] = useState(false);
  const [starting, setStarting] = useState(false);
  const [failed, setFailed] = useState<string | null>(null);
  async function turnOn() {
    setStarting(true);
    setFailed(null);
    try { await onSwitch!(true, ""); }
    catch (e) { setFailed(errorText(e)); }
    finally { setStarting(false); }
  }
  return (
    <Panel title={t("rollback.title")}>
      <div data-slot="in-production" className="grid justify-items-start gap-3">
        <p role="status" className={cn("m-0 text-body", seen?.bad ? "text-down-ink" : "text-fg")}>
          {seen ? seen.text : replacedBy != null ? t("rollback.replaced", { run: replacedBy }) : rolling ? t(first ? "rollback.rollingFirst" : "rollback.rolling") : health ? t("rollback.live", { ago: agoText(t, Math.max(0, (now || health.at) - health.at)) }) : t("rollback.liveUnknown")}
        </p>
        {seen?.reason && <p data-slot="live-reason" className="m-0 text-body-sm break-words text-fg">{t("liveNow.reason", { reason: seen.reason })}</p>}
        {seen?.help && <p data-slot="live-help" className="m-0 text-body-sm text-fg-2">{seen.help}</p>}
        {seen?.bad && check?.why === "key" && onSwitch && keysHref && <Link href={keysHref} className="text-body-sm font-medium text-fg underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">{t("deployKeys.open")}</Link>}
        {seen?.detail && <p data-slot="live-detail" className="m-0 font-mono text-body-sm break-words text-fg-3">{seen.detail}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-sm text-fg-2">
          {sha && <span className="font-mono text-fg-3">{sha.slice(0, 12)}</span>}
          {origin && replacedBy == null && !off && (
            <a href={origin} target="_blank" rel="noopener noreferrer"
              className="inline-flex items-center gap-1.5 rounded-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">
              {t("rollback.open")}<span className="font-mono text-fg-3 no-underline">{origin.replace(/\/$/, "")}</span><Icon icon={ExternalLinkIcon} size={14} />
            </a>
          )}
        </div>
        {released && (
          <dl data-slot="released-with" className="m-0 grid gap-1 text-body-sm">
            {released.before && <div className="flex flex-wrap gap-x-2"><dt className="text-fg-3">{t("rollback.previous")}</dt><dd className="m-0 font-mono text-fg-2">{released.before.slice(0, 12)}</dd></div>}
            <div className="flex flex-wrap gap-x-2"><dt className="text-fg-3">{t("rollback.command")}</dt><dd className="m-0 font-mono break-all text-fg-2">{released.command}</dd></div>
          </dl>
        )}
        {(problem ?? failed) && <p role="alert" className="m-0 text-body-sm text-down-ink">{problem ?? failed}</p>}
        {!rolling && replacedBy == null && (
          <div className="flex flex-wrap items-center gap-2">
            <BlockedButton variant="caution" reason={blocked} pending={busy ? true : undefined} onClick={() => setOpen(true)}>
              {t("rollback.button")}
            </BlockedButton>
            {/* One button in one place: after the dialog, focus is back on it, and it now does the opposite. */}
            {onSwitch && <Button type="button" variant={off ? "secondary" : "caution"} pending={starting} onClick={() => (off ? void turnOn() : setAsking(true))}>{t(off ? "liveSwitch.on" : "liveSwitch.off")}</Button>}
          </div>
        )}
      </div>
      {asking && <LiveOffDialog onClose={() => setAsking(false)} onConfirm={(why) => onSwitch!(false, why)} />}
      {open && (
        <LazyConfirmActionDialog open onOpenChange={(o) => { if (!o) { setOpen(false); setReason(""); } }} auditFields={false} reasons={[]} destructive
          title={t("rollback.dialogTitle")} description={t(first ? "rollback.dialogBodyFirst" : "rollback.dialogBody")} impact={[t(first ? "rollback.impactFirst" : "rollback.impact")]} actionLabel={t("rollback.button")}
          extra={(
            <Field id={`${id}-reason`} label={t("rollback.reason")} note={t("rollback.reasonNote")} required>
              <Textarea id={`${id}-reason`} value={reason} rows={3} autoFocus placeholder={t("rollback.placeholder")}
                onChange={(e) => setReason(e.target.value)} />
            </Field>
          )}
          onConfirm={async () => {
            // The dialog keeps a refused confirm inside it, once, beside its button (AGENTS §7): no reason, no rollback.
            if (!reason.trim()) throw new Error(t("rollback.needReason"));
            await onRollback(reason.trim());
            setReason("");
          }} />
      )}
    </Panel>
  );
}
