"use client";
import Link from "next/link";
import type { SecurityFixes } from "@starterkit/shared/aidlc/security-check";
import { Panel } from "@starterkit/ui/ds";
import { cn } from "@starterkit/ui/lib/cn";
import { Icon } from "@starterkit/ui/ui/icon";
import { WarningIcon } from "@starterkit/ui/ui/icons";
import { checkHref } from "../checks-list";
import { useT } from "../i18n/lang";
import { LEVEL_DOT } from "./check-level";

/** On a request made from a security report (K-4): what it fixes, what a person still has to do for it, and the way back to the check. */
export default function FixedFindings({ fixes, open = true }: { fixes: SecurityFixes; /** The viewer may read that check. */ open?: boolean }) {
  const t = useT();
  return (
    <Panel title={t("fixed.title")} count={fixes.findings.length} size="roomy" actions={open && <Link href={checkHref(fixes.check)} className="text-body-sm font-medium text-primary underline-offset-2 hover:underline">{t("fixed.toCheck")}</Link>}>
      <ul className="m-0 grid list-none gap-3 p-0">
        {fixes.findings.map((f) => (
          <li key={f.id} className="flex items-start gap-2.5 text-body-sm">
            <span aria-hidden="true" className={cn("mt-1.5 size-1.5 shrink-0 rounded-full", f.gone ? "bg-stopped-mark" : LEVEL_DOT[f.level])} />
            <span className="grid min-w-0 gap-0.5">
              <span className={f.gone ? "text-fg-3" : "text-fg"}><span className="sr-only">{t(`work.sec.level.${f.level}`)}: </span>{f.title}{f.gone && `, ${t("fixed.gone")}`}</span>
              {f.places[0] && <span className="font-mono wrap-anywhere text-fg-3">{f.places[0].file}{f.places[0].line ? `:${f.places[0].line}` : ""}</span>}
              {f.byHand && !f.gone && <span className="flex items-start gap-1.5 text-degraded-ink"><Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0" />{t("checks.need.byHand")}</span>}
              {f.needs && !f.gone && <span className="flex items-start gap-1.5 text-degraded-ink"><Icon icon={WarningIcon} size={16} className="mt-0.5 shrink-0" />{t(`checks.need.${f.needs}`)}</span>}
            </span>
          </li>
        ))}
      </ul>
    </Panel>
  );
}
