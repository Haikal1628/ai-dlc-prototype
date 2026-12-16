"use client";
import { Notice } from "@starterkit/ui/ds";
import { DESKTOP_MIN_WIDTH } from "@/lib/shared/desktop-only";
import { useT } from "../i18n/lang";

/** The project's kill switch is on: who, why, and that no agent works until it is off. */
export function KillSwitchBanner({ by, reason }: { by: string; reason: string }) {
  const t = useT();
  return (
    <div data-slot="kill-switch-banner">
      <Notice tone="error"><strong className="font-medium">{t("kill.title")}.</strong> {t("kill.body", { name: by })} {reason}</Notice>
    </div>
  );
}

/**
 * Below the desktop width (DEC-066) a banner in the page flow says the area is built for 1280 px and up; it is hidden
 * from `xl` (1280) in CSS and is never fixed or an overlay, so it covers no content (WCAG 1.4.10).
 */
export function NarrowBanner() {
  const t = useT();
  return (
    <div data-slot="narrow-banner" data-min-width={DESKTOP_MIN_WIDTH} className="xl:hidden">
      <Notice tone="info">{t("narrow.body")}</Notice>
    </div>
  );
}
