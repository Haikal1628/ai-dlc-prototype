"use client";
import Link from "next/link";
import { Notice } from "@starterkit/ui/ds";
import { useT } from "../i18n/lang";

/**
 * The project's "no Product Owner" warning (PRD 1140, less text): once, in the project's head above the tabs, one
 * sentence, and a link to the Members tab for whoever may add one (`href`; null: the sentence alone).
 */
export function NoOwnerNotice({ href }: { href: string | null }) {
  const t = useT();
  return (
    <Notice tone="warn">
      {t("ui.list.noOwner")}
      {href && <> <Link href={href} className="font-medium underline underline-offset-2">{t("ui.list.noOwnerAdd")}</Link></>}
    </Notice>
  );
}
