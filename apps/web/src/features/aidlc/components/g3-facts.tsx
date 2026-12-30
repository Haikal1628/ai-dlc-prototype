"use client";

import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, ExternalLinkIcon, WarningIcon } from "@starterkit/ui/ui/icons";
import type { ReactNode } from "react";
import { useT } from "../i18n/lang";
import type { DecisionReady, DecisionRelease } from "./decision-card";
import { Row } from "./decision-row";

/** The release decision's (G3) own parts, loaded on demand by the Decision card. */
/** A line of the "Ready to release" block: a check or a warning, the label, its state. */
function ReadyRow({ label, ok, children }: { label: string; ok: boolean; children: ReactNode }) {
  return (
    <Row label={label}>
      <span className="inline-flex items-start gap-2">
        <Icon icon={ok ? CheckIcon : WarningIcon} size={16} className={cn("mt-0.5 shrink-0", ok ? "text-healthy-ink" : "text-degraded-ink")} />
        <span>{children}</span>
      </span>
    </Row>
  );
}

export function ReadyBlock({ ready }: { ready: DecisionReady }) {
  const t = useT();
  const s = ready.server, origin = s ? new URL(s.url).origin + "/" : null;
  return (
    <section data-slot="g3-ready" aria-label={t("g3.ready")} className="grid gap-3 rounded-lg bg-tray p-4">
      <p className="m-0 text-body font-medium text-fg">{t("g3.ready")}</p>
      <dl className="m-0 grid gap-3">
        <ReadyRow label={t("g3.settings")} ok={ready.settings}>{t(ready.settings ? "g3.settingsOk" : "g3.settingsBad")}</ReadyRow>
        <ReadyRow label={t("g3.keys")} ok={ready.keys.set === ready.keys.total}>
          {ready.keys.total === 0 ? t("g3.keysNone") : <span className="tabular">{t("g3.keysOf", { set: ready.keys.set, total: ready.keys.total })}</span>}
        </ReadyRow>
        <ReadyRow label={t("g3.server")} ok={s?.ok ?? false}>
          <span className="grid gap-1">
            <span className="tabular">{!s ? t("g3.notChecked") : s.ok ? t("g3.healthy", { status: s.status ?? "", ms: s.ms, checks: s.checks }) : t("g3.unhealthy")}</span>
            {origin && (
              <a href={origin} target="_blank" rel="noopener noreferrer" title={t("g3.opens", { url: origin })}
                className="inline-flex w-fit max-w-full flex-wrap items-center gap-1.5 rounded-xs font-medium text-primary underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-solid">
                {t("g3.open")}<span className="font-mono text-body-sm text-fg-3 no-underline">{origin.replace(/\/$/, "")}</span><Icon icon={ExternalLinkIcon} size={14} />
              </a>
            )}
          </span>
        </ReadyRow>
      </dl>
    </section>
  );
}

/** What users will get, who gave the final approval, and what goes back if the release fails (PRD 8.6). */
export function ReleaseFacts({ release }: { release: DecisionRelease }) {
  const t = useT();
  const { approval, before } = release;
  return (
    <dl data-slot="g3-facts" className="m-0 grid gap-3 rounded-lg bg-tray p-4">
      <Row label={t("g3.users")}>{release.users}</Row>
      {approval && (
        <Row label={t("g3.approval")}>
          <span className="grid gap-1">
            <span>{approval.name ? t("g3.approvedBy", { name: approval.name, ago: approval.ago }) : t("g3.approved", { ago: approval.ago })}</span>
            {approval.reason && <span className="text-body-sm text-fg-2">{approval.reason}</span>}
          </span>
        </Row>
      )}
      {before !== undefined && (
        <Row label={t("g3.ifFails")}>
          {before === null ? t("g3.ifFailsFirst") : (
            <>{t("g3.ifFailsBack", { run: before.run })}{before.sha && <> <span className="font-mono text-body-sm text-fg-3">{before.sha.slice(0, 12)}</span></>}</>
          )}
        </Row>
      )}
    </dl>
  );
}
