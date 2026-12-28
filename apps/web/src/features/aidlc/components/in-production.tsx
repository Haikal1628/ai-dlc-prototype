"use client";
import { useId, useState } from "react";
import { type LiveCheck, liveStale } from "@starterkit/shared/aidlc/live-check";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { BlockedButton, Field, Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExternalLinkIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import type { T } from "../i18n";
import { useT } from "../i18n/lang";
import { productionHealth, releaseSha } from "../run-page";
import { useNow } from "../store";
import { agoText } from "./status-line";

/**
 * A live run's release (kontrak G3 section 3, PRD 8.6 step 3): the version in production, when it last answered healthy
 * and its address, and Roll back, which an Owner or an Admin asks with a reason in a confirm dialog (the previous version
 * goes back, then its health is checked). Only the latest release may roll back: the API says which run is live instead.
 * `check`: how that version is doing now, as the worker last saw it; without one, the release's own check is all there is.
 * While the rollback runs, the panel says so and nothing can be pressed.
 */
type Check = Pick<LiveCheck, "ok" | "at" | "since" | "why" | "detail" | "restartedAt">;
/** What the last look says: the sentence, what to do about it, and the bare facts behind it. */
export function liveWords(t: T, c: Check, now: number): { text: string; help: string | null; detail: string | null; bad: boolean } {
  const ago = (at: number) => agoText(t, Math.max(0, now - at));
  if (liveStale(c, now)) return { text: t("liveNow.stale", { ago: ago(c.at) }), help: t("liveNow.staleHelp"), detail: null, bad: true };
  if (c.ok) return { text: t("rollback.live", { ago: ago(c.at) }), help: c.restartedAt === null ? null : t("liveNow.restarted", { ago: ago(c.restartedAt) }), detail: null, bad: false };
  const why = c.why ?? "unhealthy";
  return {
    text: t(`liveNow.${why}`, { ago: ago(c.since), names: c.detail ?? "" }), help: t(`liveNow.${why}Help`), bad: true,
    detail: why === "failed" ? c.detail : why === "unhealthy" && c.detail ? t("liveNow.status", { status: c.detail }) : null,
  };
}

export function InProduction({ run, check = null, blocked, busy, problem, replacedBy = null, released = null, onRollback }: {
  run: RunState; check?: Check | null; blocked: string | null; busy: boolean; problem: string | null;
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
  const seen = check && !rolling && replacedBy == null ? liveWords(t, check, now || check.at) : null;
  return (
    <Panel title={t("rollback.title")}>
      <div data-slot="in-production" className="grid justify-items-start gap-3">
        <p role="status" className={cn("m-0 text-body", seen?.bad ? "text-down-ink" : "text-fg")}>
          {seen ? seen.text : replacedBy != null ? t("rollback.replaced", { run: replacedBy }) : rolling ? t(first ? "rollback.rollingFirst" : "rollback.rolling") : health ? t("rollback.live", { ago: agoText(t, Math.max(0, (now || health.at) - health.at)) }) : t("rollback.liveUnknown")}
        </p>
        {seen?.help && <p data-slot="live-help" className="m-0 text-body-sm text-fg-2">{seen.help}</p>}
        {seen?.detail && <p data-slot="live-detail" className="m-0 font-mono text-body-sm break-words text-fg-3">{seen.detail}</p>}
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-body-sm text-fg-2">
          {sha && <span className="font-mono text-fg-3">{sha.slice(0, 12)}</span>}
          {origin && replacedBy == null && (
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
        {problem && <p role="alert" className="m-0 text-body-sm text-down-ink">{problem}</p>}
        {!rolling && replacedBy == null && (
          <BlockedButton variant="caution" reason={blocked} pending={busy ? true : undefined} onClick={() => setOpen(true)}>
            {t("rollback.button")}
          </BlockedButton>
        )}
      </div>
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
