"use client";

import { Icon } from "@starterkit/ui/ui/icon";
import { CheckIcon, PersonIcon } from "@starterkit/ui/ui/icons";
import { useT } from "../i18n/lang";
import type { PersonNext } from "../run-page";

/** One line under the numbers: when a person is needed next, or that nothing is left to do (run-page.ts `personNext`). `sent`: where the change went, before it says that it is done. */
export function PersonNextLine({ next, source, sent, plan }: { next: PersonNext; source?: string | null; sent?: string | null; /** A product's plan with requests to send. */ plan?: boolean }) {
  const t = useT();
  return (
    <p data-slot="person-next" data-next={next} className="m-0 flex items-start gap-2 text-body text-fg">
      <Icon icon={next === "done" ? CheckIcon : PersonIcon} size={16} aria-hidden="true" className={next === "done" ? "mt-0.5 shrink-0 text-healthy-ink" : "mt-0.5 shrink-0 text-fg-3"} />
      <span className="min-w-0 wrap-anywhere">{next === "done" && sent ? `${sent} ` : ""}{t(plan && next === "done" ? "personNext.donePlan" : `personNext.${next}`, { source: source ?? "" })}</span>
    </p>
  );
}
