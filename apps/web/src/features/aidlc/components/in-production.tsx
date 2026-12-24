"use client";
import { useId, useState } from "react";
import type { RunState } from "@starterkit/shared/aidlc/run";
import { BlockedButton, Field, Panel } from "@starterkit/ui/ds";
import { Icon } from "@starterkit/ui/ui/icon";
import { ExternalLinkIcon } from "@starterkit/ui/ui/icons";
import { Textarea } from "@starterkit/ui/ui/textarea";
import { LazyConfirmActionDialog } from "@/components/lazy-confirm";
import { useT } from "../i18n/lang";
import { productionHealth, releaseSha } from "../run-page";
import { useNow } from "../store";
import { agoText } from "./status-line";

/**
 * A live run's release (kontrak G3 section 3, PRD 8.6 step 3): the version in production, when it last answered healthy
 * and its address, and Roll back, which an Owner or an Admin asks with a reason in a confirm dialog (the previous version
 * goes back, then its health is checked). Only the latest release may roll back: the API says which run is live instead.
 * While the rollback runs, the panel says so and nothing can be pressed.
 */
export function InProduction({ run, blocked, busy, problem, replacedBy = null, released = null, onRollback }: {
  run: RunState; blocked: string | null; busy: boolean; problem: string | null;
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
  return (
    <Panel title={t("rollback.title")}>
      <div data-slot="in-production" className="grid justify-items-start gap-3">
        <p role="status" className="m-0 text-body text-fg">
          {replacedBy != null ? t("rollback.replaced", { run: replacedBy }) : rolling ? t(first ? "rollback.rollingFirst" : "rollback.rolling") : health ? t("rollback.live", { ago: agoText(t, Math.max(0, (now || health.at) - health.at)) }) : t("rollback.liveUnknown")}
        </p>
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
