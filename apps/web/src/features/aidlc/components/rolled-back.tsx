"use client";
import type { ReactNode } from "react";
import { Panel } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";
import type { RollbackCause } from "../run-page";

/** Why a release was rolled back, in one sentence; `name` is the person who asked, when the account is still there. */
export function causeWords(t: ReturnType<typeof useT>, cause: RollbackCause, name: string | null): string {
  if (cause.code === "person") return name ? t("back.byPerson", { name, reason: cause.reason }) : t("back.asked", { reason: cause.reason });
  return cause.code === "unhealthy" ? t("back.unhealthy", { checks: cause.checks }) : t("back.failed");
}

/**
 * A rolled back run (PRD 8.6 "Sesudah rollback"): why, the version this rollback put back (a later release may have replaced it), that the change is still in main, and
 * the way on, a fix request the person writes and sends (`fix`); nothing is sent on its own.
 */
export function RolledBack({ why, sha, stopped, fix }: { why: string; sha: string | null; stopped: boolean; fix: ReactNode }) {
  const t = useT();
  const rows = [
    ["back.why", why],
    ["back.now", stopped ? t("back.stopped") : <>{t("back.version")}{sha && <> <span className="font-mono text-body-sm text-fg-3">{sha.slice(0, 12)}</span></>}</>],
    ["back.code", t("back.inMain")],
  ] as const;
  return (
    <Panel title={t("back.title")}>
      <div data-slot="rolled-back" className="grid justify-items-start gap-4">
        <dl className="m-0 grid gap-3">
          {rows.map(([k, v]) => (
            <div key={k} className="grid gap-x-4 gap-y-1 sm:grid-cols-[11rem_1fr]">
              <dt className="text-body-sm text-fg-3">{t(k)}</dt>
              <dd className="m-0 min-w-0 text-body break-words text-fg">{v}</dd>
            </div>
          ))}
        </dl>
        {fix}
      </div>
    </Panel>
  );
}
