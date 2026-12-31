"use client";
import { useId } from "react";
import type { Untried } from "@starterkit/shared/aidlc/untried";
import { Checkbox } from "@starterkit/ui/ds";
import { Button } from "@starterkit/ui/ui/button";
import { Icon } from "@starterkit/ui/ui/icon";
import { WarningIcon, RefreshIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";

/**
 * Nobody has built or tried this app: what is not on this computer, by name, and the way to have it checked once it is. `tick`: on the
 * final approval, where the person says that they know it before Approve works.
 */
export function UntriedNotice({ untried, onTryAgain, tick }: { untried: Untried; onTryAgain?: () => void; tick?: { on: boolean; set: (on: boolean) => void } }) {
  const t = useT();
  const id = useId();
  return (
    <section data-slot="untried" aria-label={t("untried.title")} className="grid gap-3 rounded-lg bg-tray p-4">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="flex min-w-0 items-start gap-2.5">
          <Icon icon={WarningIcon} size={20} className="mt-0.5 shrink-0 text-degraded-ink" />
          <div className="grid min-w-0 gap-1">
            <p className="m-0 text-body font-medium text-fg">{t("untried.title")}</p>
            <p className="m-0 text-body-sm text-fg-2">{t("untried.what")}</p>
            <p data-slot="untried-missing" className="m-0 text-body-sm break-words text-fg-2">{t("untried.missing")} <span className="font-medium text-fg">{untried.missing.join(", ")}</span></p>
          </div>
        </div>
        {onTryAgain && <Button variant="secondary" onClick={onTryAgain}><Icon icon={RefreshIcon} />{t("untried.again")}</Button>}
      </div>
      {tick && (
        <div className="flex items-center gap-2 border-t border-line pt-3">
          <Checkbox id={id} checked={tick.on} onToggle={() => tick.set(!tick.on)} label={t("untried.tick")} />
          <label htmlFor={id} className="cursor-pointer text-body-sm font-medium text-fg">{t("untried.tick")}</label>
        </div>
      )}
    </section>
  );
}
